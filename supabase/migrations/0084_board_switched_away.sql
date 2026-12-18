-- 0084: someone who switches to another program isn't doing the group's any more
-- (user request, 2026-12-17: "if someone switches out for another program, make
-- sure it updates and shows they aren't included in the list of people doing
-- it").
--
-- Someone came off a program on a group's board by saying they weren't doing it,
-- or by deleting their copy. Making another program active, or theirs inactive,
-- left them among the ones doing it. Their phone says so now
-- (switch_group_program), and says when they're back on it: their join is kept
-- and marked as stopped, so nobody who never joined is ever put on one. A
-- program the group has been through keeps whoever did it, as deleting a copy
-- does (leave_group_program).
--
-- Someone who has switched away isn't asked about a program the group stopped
-- either: they aren't still doing it (board_undecided).
--
-- Apply after 0083. Idempotent and non-destructive: one new column, nobody's
-- join changed. Until it's applied a switch isn't said, as before.

-- When they stopped doing it without leaving it: null while they're doing it.
alter table public.group_post_joins add column if not exists stopped_at timestamptz;

-- 0082's, for someone who hasn't stopped.
create or replace function public.board_undecided(p_post public.group_posts, p_join public.group_post_joins)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_post.cancelled_at is not null
     and p_join.kept_at is null
     and p_join.stopped_at is null
     and coalesce(
       current_date < public.board_program_ends(p_post.program, coalesce(p_post.starts_on, p_post.cancelled_at::date)),
       false
     );
$$;
revoke all on function public.board_undecided(public.group_posts, public.group_post_joins) from public, anon, authenticated;

-- 0082's, without whoever has stopped among the ones doing a program.
create or replace function public.board_post(p_post uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', g.id,
    'kind', g.kind,
    'body', g.body,
    'pinned', g.pinned_at is not null,
    'createdAt', g.created_at,
    'editedAt', g.edited_at,
    'author', (
      select jsonb_build_object('id', a.id, 'name', a.name, 'photo', a.avatar_url)
        from public.profiles a where a.id = g.author_id
    ),
    'program', case when g.program is not null then public.board_program(g.program, g.program_id) || jsonb_build_object(
      'startsOn', g.starts_on,
      'joined', coalesce((
        select jsonb_agg(j.user_id order by j.joined_at, j.user_id)
          from public.group_post_joins j
          join public.group_members m
            on m.group_id = g.group_id and m.user_id = j.user_id and m.accepted_at is not null
         where j.post_id = g.id
           and j.stopped_at is null
           and not public.has_blocked(j.user_id, auth.uid())
           and not public.has_blocked(auth.uid(), j.user_id)
      ), '[]'::jsonb),
      'cancelledAt', g.cancelled_at,
      -- The program the group stopped that the caller is still on, by name:
      -- asked on the one that took its place, which is the one pinned or put
      -- up since, until they've joined it or said they're keeping going.
      'stillOn', (
        select left(c.program->>'name', 200)
          from public.group_posts c
          join public.group_post_joins j on j.post_id = c.id and j.user_id = auth.uid()
         where g.cancelled_at is null
           and c.group_id = g.group_id
           and c.created_at < g.created_at
           and (g.pinned_at is not null or g.created_at > c.cancelled_at)
           and public.board_undecided(c, j)
           and not public.has_blocked(auth.uid(), c.author_id)
           and not exists (select 1 from public.group_post_joins x where x.post_id = g.id and x.user_id = auth.uid())
         order by c.cancelled_at desc, c.id
         limit 1
      )
    ) end,
    'poll', case when g.kind = 'poll' then jsonb_build_object(
      'options', to_jsonb(g.options),
      -- The answers that are programs, null in the place of one that was typed.
      'programs', (
        select jsonb_agg((
                 select public.board_program(p.program, p.program_id)
                   from public.group_poll_programs p where p.post_id = g.id and p.choice = o.n
               ) order by o.n)
          from generate_series(0, cardinality(g.options) - 1) as o(n)
      ),
      'votes', (
        select jsonb_agg((
                 select count(*) from public.group_poll_votes v where v.post_id = g.id and v.choice = o.n
               ) order by o.n)
          from generate_series(0, cardinality(g.options) - 1) as o(n)
      ),
      -- Who picked each, the first to first, still in the group and on neither
      -- side of a block with the caller: fewer than its count when some aren't.
      'voters', (
        select jsonb_agg((
                 select coalesce(jsonb_agg(v.user_id order by v.voted_at, v.user_id), '[]'::jsonb)
                   from public.group_poll_votes v
                   join public.group_members m
                     on m.group_id = g.group_id and m.user_id = v.user_id and m.accepted_at is not null
                  where v.post_id = g.id and v.choice = o.n
                    and not public.has_blocked(v.user_id, auth.uid())
                    and not public.has_blocked(auth.uid(), v.user_id)
               ) order by o.n)
          from generate_series(0, cardinality(g.options) - 1) as o(n)
      ),
      'mine', (select v.choice from public.group_poll_votes v where v.post_id = g.id and v.user_id = auth.uid()),
      'closesAt', g.closes_at,
      'closedAt', g.closed_at,
      'open', g.closed_at is null and (g.closes_at is null or g.closes_at > now())
    ) end
  )
  from public.group_posts g
 where g.id = p_post;
$$;
revoke all on function public.board_post(uuid) from public, anon, authenticated;

-- 0082's: joining again, after stopping, is doing it again.
create or replace function public.join_group_post(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts := public.held_board_post(p_post);
begin
  if v_post.program is null then
    raise exception 'join_group_post: no program';
  end if;
  if v_post.cancelled_at is not null then
    raise exception 'program_cancelled';
  end if;
  insert into public.group_post_joins (post_id, user_id) values (p_post, auth.uid())
  on conflict (post_id, user_id) do update set stopped_at = null;
  delete from public.group_post_joins j
   using public.group_posts g
   where g.id = j.post_id
     and g.group_id = v_post.group_id
     and g.cancelled_at is not null
     and j.user_id = auth.uid();
  return jsonb_build_object('post', public.board_post(p_post), 'program', v_post.program);
end;
$$;
revoke all on function public.join_group_post(uuid) from public, anon;
grant execute on function public.join_group_post(uuid) to authenticated, service_role;

-- The caller made their copy of a program active (`p_doing`), or took it out of
-- that place: on every board they joined it on, they're doing it again, or
-- they've stopped. Nothing for one they never joined.
create or replace function public.switch_group_program(p_author uuid, p_program_id text, p_doing boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.group_post_joins j
     set stopped_at = case when p_doing then null else now() end
    from public.group_posts g
   where g.id = j.post_id
     and j.user_id = auth.uid()
     and g.author_id = p_author
     and g.program_id = p_program_id
     and (j.stopped_at is null) is distinct from p_doing
     and case
       when g.starts_on is null or jsonb_typeof(g.program->'totalWeeks') is distinct from 'number' then true
       else current_date < public.board_program_ends(g.program, g.starts_on)
     end;
$$;
revoke all on function public.switch_group_program(uuid, text, boolean) from public, anon;
grant execute on function public.switch_group_program(uuid, text, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';
