-- 0085: Decline on a program on a group's board, and who may pin there (user
-- request and picks, 2026-12-24).
--
-- Decline: anyone in the group but whoever put a program up can say they're
-- not doing it ("add a decline button to the program on a board within a
-- group ... unless you created it"). Whoever put it up, the group's owner and
-- its trainers see who has, in its list of who's doing it (the user's pick);
-- everyone else sees only their own, and nobody sees it across a block.
-- Joining it afterwards takes the decline back ("we might choose to join
-- later": Join stays on the card), and so does saying so by hand. Nobody's
-- phone rings for one, as for a join.
--   group_post_declines   who has declined a post's program
--
-- Pinning: the group's owner pins and unpins any post, and pins over whatever
-- is pinned; anyone else who posts there (a trainer of the group) pins and
-- unpins their own alone, and never over someone else's pinned post ("only the
-- owner can choose to remove their stuff as well as the trainer who made it.
-- No other trainer can remove it"). It was any trainer, on any post. Deleting,
-- editing, cancelling a program and running a poll were already its author's
-- and the owner's (0081, 0082).
--
-- Apply after 0084. Idempotent and non-destructive: one new table, nothing in
-- the others touched, nothing that's pinned now unpinned. An older build never
-- reads who declined; one of its trainers pinning someone else's post is
-- refused, which it says ("Couldn't pin it").

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) Who has declined
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.group_post_declines (
  post_id     uuid not null references public.group_posts(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  declined_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists group_post_declines_user on public.group_post_declines (user_id);

comment on table public.group_post_declines is
  'Who in a group has declined the program a post carries (decline_group_post): seen by whoever put it up and the group''s owner and trainers, and by each the one of their own.';

-- As the board's other tables: row level security on and no policy, so the
-- functions are the only way in.
alter table public.group_post_declines enable row level security;
grant select, insert, update, delete on public.group_post_declines to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) A post as the caller sees it
-- ─────────────────────────────────────────────────────────────────────────────

-- 0084's, with who has declined its program.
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
      -- Who has declined it, the first to first: all of them to whoever put
      -- it up and the group's owner and trainers, the caller's own alone to
      -- anyone else, and nobody on either side of a block with the caller.
      'declined', coalesce((
        select jsonb_agg(d.user_id order by d.declined_at, d.user_id)
          from public.group_post_declines d
          join public.group_members m
            on m.group_id = g.group_id and m.user_id = d.user_id and m.accepted_at is not null
         where d.post_id = g.id
           and (d.user_id = auth.uid() or g.author_id = auth.uid() or public.coaches_group(auth.uid(), g.group_id))
           and not public.has_blocked(d.user_id, auth.uid())
           and not public.has_blocked(auth.uid(), d.user_id)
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

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Declining, and changing your mind
-- ─────────────────────────────────────────────────────────────────────────────

-- The caller isn't doing a post's program (`p_declined`), or takes that back.
-- Never on their own post, nor one they're doing (they leave it first), nor
-- once the group has stopped it. One they joined once and stopped doing (they
-- made another program active, 0084) is left behind for good: making their
-- copy active again doesn't put them back on what they declined.
create or replace function public.decline_group_post(p_post uuid, p_declined boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts := public.held_board_post(p_post);
begin
  if v_post.program is null then
    raise exception 'decline_group_post: no program';
  end if;
  if v_post.author_id = auth.uid() then
    raise exception 'own_program' using hint = 'It''s yours, so there''s nothing to decline.';
  end if;
  if coalesce(p_declined, false) then
    if v_post.cancelled_at is not null then
      raise exception 'program_stopped' using hint = 'The group has stopped it: there''s nothing to decline.';
    end if;
    if exists (
      select 1 from public.group_post_joins j
       where j.post_id = p_post and j.user_id = auth.uid() and j.stopped_at is null
    ) then
      raise exception 'program_joined' using hint = 'You''re doing it: leave it first.';
    end if;
    delete from public.group_post_joins where post_id = p_post and user_id = auth.uid();
    insert into public.group_post_declines (post_id, user_id) values (p_post, auth.uid())
    on conflict (post_id, user_id) do nothing;
  else
    delete from public.group_post_declines where post_id = p_post and user_id = auth.uid();
  end if;
  return public.board_post(p_post);
end;
$$;
revoke all on function public.decline_group_post(uuid, boolean) from public, anon;
grant execute on function public.decline_group_post(uuid, boolean) to authenticated, service_role;

-- 0084's: joining, after declining, takes the decline back.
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
  delete from public.group_post_declines where post_id = p_post and user_id = auth.uid();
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

-- 0081's: leaving the group takes your declines with it, as it does your joins.
create or replace function public.leave_group_board()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.group_post_joins j
   using public.group_posts g
   where g.id = j.post_id and g.group_id = old.group_id and j.user_id = old.user_id;
  delete from public.group_post_declines d
   using public.group_posts g
   where g.id = d.post_id and g.group_id = old.group_id and d.user_id = old.user_id;
  delete from public.group_poll_votes v
   using public.group_posts g
   where g.id = v.post_id and g.group_id = old.group_id and v.user_id = old.user_id
     and g.closed_at is null and (g.closes_at is null or g.closes_at > now());
  if public.has_blocked(public.group_owner(old.group_id), old.user_id) then
    delete from public.group_posts g where g.group_id = old.group_id and g.author_id = old.user_id;
  end if;
  return old;
end;
$$;
revoke all on function public.leave_group_board() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) Pinning
-- ─────────────────────────────────────────────────────────────────────────────

-- Refuses the caller a pin over someone else's pinned post (any but `p_post`),
-- unless they own the group. Called with the group's board held.
create or replace function public.board_pin_free(p_group uuid, p_post uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.group_owner(p_group) is distinct from auth.uid() and exists (
    select 1 from public.group_posts g
     where g.group_id = p_group
       and g.pinned_at is not null
       and g.id is distinct from p_post
       and g.author_id <> auth.uid()
  ) then
    raise exception 'pin_taken' using hint = 'Only the group''s owner can pin over someone else''s post.';
  end if;
end;
$$;
revoke all on function public.board_pin_free(uuid, uuid) from public, anon, authenticated;

-- 0081's: a post is pinned and unpinned by whoever put it up, while they coach
-- the group, or by its owner; and only the owner pins over someone else's.
create or replace function public.pin_group_post(p_post uuid, p_pinned boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid;
  v_post  public.group_posts;
begin
  -- The board before the post: two pins at once each wait their turn.
  select g.group_id into v_group from public.group_posts g where g.id = p_post;
  if v_group is not null then
    perform pg_advisory_xact_lock(hashtextextended('group_board:' || v_group::text, 0));
  end if;
  v_post := public.held_board_post(p_post);
  if not public.coaches_group(auth.uid(), v_post.group_id) then
    raise exception 'not_group_trainer'
      using hint = 'Only a group''s owner and its trainers can pin a post.';
  end if;
  if not public.runs_group_poll(v_post.author_id, v_post.group_id) then
    raise exception 'not_your_post'
      using hint = 'Only the group''s owner and whoever put it up can pin or unpin it.';
  end if;
  if v_post.kind <> 'post' then
    raise exception 'pin_group_post: a poll stands under what is pinned';
  end if;
  if coalesce(p_pinned, false) then
    perform public.board_pin_free(v_post.group_id, p_post);
    update public.group_posts set pinned_at = null
     where group_id = v_post.group_id and pinned_at is not null and id <> p_post;
    update public.group_posts set pinned_at = coalesce(pinned_at, now()) where id = p_post;
  else
    update public.group_posts set pinned_at = null where id = p_post;
  end if;
  return public.board_post(p_post);
end;
$$;
revoke all on function public.pin_group_post(uuid, boolean) from public, anon;
grant execute on function public.pin_group_post(uuid, boolean) to authenticated, service_role;

-- 0081's: a new post pinned as it goes up goes over someone else's only from
-- the group's owner.
create or replace function public.create_group_post(
  p_group      uuid,
  p_body       text,
  p_program    jsonb,
  p_program_id text,
  p_starts_on  date,
  p_pin        boolean,
  p_notify     boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := public.board_writer(p_group);
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n');
  -- A JSON null is no program, as no argument is.
  v_program jsonb := case when jsonb_typeof(p_program) <> 'null' then p_program end;
  v_id   uuid;
begin
  if v_program is null and v_body = '' then
    raise exception 'create_group_post: nothing to post';
  end if;
  if v_program is not null
     and (jsonb_typeof(v_program) <> 'object'
          or coalesce(btrim(v_program->>'name'), '') = ''
          or coalesce(p_program_id, '') = '') then
    raise exception 'create_group_post: not a program';
  end if;

  if coalesce(p_pin, false) then
    perform public.board_pin_free(p_group, null);
    update public.group_posts set pinned_at = null where group_id = p_group and pinned_at is not null;
  end if;
  insert into public.group_posts (group_id, author_id, kind, body, program, program_id, starts_on, pinned_at)
  values (
    p_group, v_uid, 'post', v_body, v_program,
    case when v_program is not null then p_program_id end,
    case when v_program is not null then p_starts_on end,
    case when coalesce(p_pin, false) then now() end
  )
  returning id into v_id;

  if coalesce(p_notify, false) then
    perform public.notify_group_board(v_id);
  end if;
  return public.board_post(v_id);
end;
$$;
revoke all on function public.create_group_post(uuid, text, jsonb, text, date, boolean, boolean) from public, anon;
grant execute on function public.create_group_post(uuid, text, jsonb, text, date, boolean, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';
