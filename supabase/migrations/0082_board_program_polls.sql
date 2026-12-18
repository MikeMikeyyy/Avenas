-- 0082: programs to vote on, and stopping the group's program (user requests,
-- 2026-12-16: "select two or more programs ... where clients can view it and
-- choose to vote for one for the next program", and "cancel the current program
-- on the pinned board, members can then decide to continue the other or use the
-- new one on the board").
--
-- A poll's answer can be a program. It's a copy taken as the poll goes up, as a
-- post's is, kept beside the poll (group_poll_programs) with its name among the
-- poll's answers, so it's voted for, counted and shown as any other answer is.
-- The board says its name, weeks and days; the program itself comes when
-- someone opens it (get_group_poll_program), as a post's does. Nothing is
-- posted by the poll ending: whoever runs the group puts the winner up.
--
-- Cancelling a program on a post (cancel_group_program: whoever posted it while
-- they still coach the group, or its owner). It stops being what the group is
-- doing and nobody's copy changes: they keep going with it, or join the next
-- one. On the board it's marked as stopped, with who's still doing it, for a
-- week, then it goes by itself; or it's taken off at any time before
-- (delete_group_post), so it's only in the way for as long as it's wanted
-- (user request: "only show the cancelled one for a certain amount of time, or
-- also have the ability to take it off the board completely").
--
-- Whoever was doing it is asked on the next program the group puts up
-- (board_post's stillOn): switch, which is joining it (join_group_post takes
-- them off the ones that were stopped), or keep going (keep_group_program),
-- which isn't asked again. That outlives its post going from the board: one
-- somebody hasn't decided about is kept, off the board (off_at) and down to its
-- name and length, until they have or its weeks are up.
--
-- Nobody's phone rings for a program being cancelled, as for an edit or a pin:
-- the next one is a post, which does if it's asked to.
--
-- Apply after 0081. Idempotent and non-destructive: three new columns, one new
-- table, nothing in a post or a poll already up changed. Until it's applied this
-- build's board works as it did, and a poll of programs or a cancel says it
-- couldn't be done.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) What's kept
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.group_posts
  -- When its program was stopped for the group.
  add column if not exists cancelled_at timestamptz,
  -- When one that was stopped went from the board, kept only to ask with.
  add column if not exists off_at timestamptz;

alter table public.group_posts drop constraint if exists group_posts_cancelled;
alter table public.group_posts add constraint group_posts_cancelled
  check ((cancelled_at is null or program is not null) and (off_at is null or cancelled_at is not null));

-- When someone said they're keeping going with a program that was stopped.
alter table public.group_post_joins add column if not exists kept_at timestamptz;

create table if not exists public.group_poll_programs (
  post_id    uuid not null references public.group_posts(id) on delete cascade,
  -- Which answer, counted from 0.
  choice     smallint not null check (choice between 0 and 5),
  -- The program as it was when the poll went up, and its author's id for it.
  program    jsonb not null,
  program_id text not null,
  primary key (post_id, choice),
  constraint group_poll_programs_size check (octet_length(program::text) <= 1500000 and char_length(program_id) <= 200)
);

comment on table public.group_poll_programs is
  'The answers of a group''s poll that are programs (create_group_poll), each in full for someone to look through before voting (get_group_poll_program).';

-- As 0081's three: on, with no policy, so the functions are the only way in.
alter table public.group_poll_programs enable row level security;
grant select, insert, update, delete on public.group_poll_programs to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) A post as the caller sees it (0081's, with what's new)
-- ─────────────────────────────────────────────────────────────────────────────

-- A program as a board says it: what the author's phone sent is never cast,
-- only looked at, so one that isn't a program can't fail a whole board.
create or replace function public.board_program(p_program jsonb, p_id text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_id,
    'name', left(p_program->>'name', 200),
    'weeks', case when jsonb_typeof(p_program->'totalWeeks') = 'number' then p_program->'totalWeeks' end,
    'days', case when jsonb_typeof(p_program->'trainingDays') = 'number' then p_program->'trainingDays' end,
    'cycleDays', case when jsonb_typeof(p_program->'cycleDays') = 'number' then p_program->'cycleDays' end
  );
$$;
revoke all on function public.board_program(jsonb, text) from public, anon, authenticated;

-- The day after a program's last, begun on `p_from`: null for one whose length
-- can't be read.
create or replace function public.board_program_ends(p_program jsonb, p_from date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p_program->'totalWeeks') = 'number'
    then p_from + (least(greatest((p_program->>'totalWeeks')::numeric, 1), 520) * 7)::integer
  end;
$$;
revoke all on function public.board_program_ends(jsonb, date) from public, anon, authenticated;

-- Whether someone still has to say what they're doing about a program that was
-- stopped: they're on it, they haven't said they're keeping going, and its
-- weeks aren't up.
create or replace function public.board_undecided(p_post public.group_posts, p_join public.group_post_joins)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_post.cancelled_at is not null
     and p_join.kept_at is null
     and coalesce(
       current_date < public.board_program_ends(p_post.program, coalesce(p_post.starts_on, p_post.cancelled_at::date)),
       false
     );
$$;
revoke all on function public.board_undecided(public.group_posts, public.group_post_joins) from public, anon, authenticated;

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

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Reading it
-- ─────────────────────────────────────────────────────────────────────────────

-- 0081's, without a program that was stopped once it's off the board or its
-- week on it is up.
create or replace function public.get_group_board(p_group uuid, p_before timestamptz default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with seen as (
    select g.id, g.created_at,
           (g.pinned_at is not null
             or (g.kind = 'poll' and g.closed_at is null and (g.closes_at is null or g.closes_at > now()))) as standing
      from public.group_posts g
     where g.group_id = p_group
       and g.off_at is null
       and (g.cancelled_at is null or g.cancelled_at > now() - interval '7 days')
       and not public.has_blocked(auth.uid(), g.author_id)
  ),
  recent as (
    select s.id, s.created_at, row_number() over (order by s.created_at desc, s.id) as n
      from seen s
     where p_before is null or s.created_at < p_before
     order by s.created_at desc, s.id
     limit 31
  ),
  page as (
    select s.id, s.created_at
      from seen s
     where s.id in (select r.id from recent r where r.n <= 30)
        or (p_before is null and s.standing)
  )
  select jsonb_build_object(
    'posts', coalesce((select jsonb_agg(public.board_post(p.id) order by p.created_at desc, p.id) from page p), '[]'::jsonb),
    'next', (select r.created_at from recent r where r.n = 30 and exists (select 1 from recent x where x.n = 31))
  )
  where public.is_group_member(p_group, auth.uid());
$$;
revoke all on function public.get_group_board(uuid, timestamptz) from public, anon;
grant execute on function public.get_group_board(uuid, timestamptz) to authenticated, service_role;

create or replace function public.get_group_post(p_post uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('post', public.board_post(g.id), 'program', g.program)
    from public.group_posts g
   where g.id = p_post
     and g.off_at is null
     and public.is_group_member(g.group_id, auth.uid())
     and not public.has_blocked(auth.uid(), g.author_id);
$$;
revoke all on function public.get_group_post(uuid) from public, anon;
grant execute on function public.get_group_post(uuid) to authenticated, service_role;

-- One of a poll's programs in full, with its poll, to look through before
-- voting or after. Null for an answer that was typed, once the poll's gone, or
-- for anyone who can't see it.
create or replace function public.get_group_poll_program(p_post uuid, p_choice integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('post', public.board_post(g.id), 'program', p.program)
    from public.group_posts g
    join public.group_poll_programs p on p.post_id = g.id and p.choice = p_choice
   where g.id = p_post
     and public.is_group_member(g.group_id, auth.uid())
     and not public.has_blocked(auth.uid(), g.author_id);
$$;
revoke all on function public.get_group_poll_program(uuid, integer) from public, anon;
grant execute on function public.get_group_poll_program(uuid, integer) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) Changing it
-- ─────────────────────────────────────────────────────────────────────────────

-- 0081's: one that's off the board is gone.
create or replace function public.held_board_post(p_post uuid)
returns public.group_posts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts;
begin
  if auth.uid() is null then
    raise exception 'board: not authenticated';
  end if;
  select g.* into v_post from public.group_posts g where g.id = p_post for update;
  if v_post.id is null
     or v_post.off_at is not null
     or not public.is_group_member(v_post.group_id, auth.uid())
     or public.has_blocked(auth.uid(), v_post.author_id) then
    raise exception 'post_gone' using hint = 'It may have been deleted.';
  end if;
  return v_post;
end;
$$;
revoke all on function public.held_board_post(uuid) from public, anon, authenticated;

-- The programs that were stopped in a group, as they should be kept by now: off
-- the board once their week on it is up, then gone once nobody has to be asked
-- about them. One that's off has nothing left of it but what that asks with.
-- Called with the group's board held (board_writer, delete_group_post).
create or replace function public.tidy_group_board(p_group uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.group_posts g
     set off_at = coalesce(g.off_at, now()),
         pinned_at = null,
         body = '',
         program = jsonb_build_object('name', g.program->'name', 'totalWeeks', g.program->'totalWeeks')
   where g.group_id = p_group
     and g.off_at is null
     and g.cancelled_at <= now() - interval '7 days';
  delete from public.group_posts g
   where g.group_id = p_group
     and g.off_at is not null
     and not exists (
       select 1 from public.group_post_joins j where j.post_id = g.id and public.board_undecided(g, j)
     );
$$;
revoke all on function public.tidy_group_board(uuid) from public, anon, authenticated;

-- 0081's, tidying the board it's about to write on.
create or replace function public.board_writer(p_group uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'board: not authenticated';
  end if;
  -- The same refusal for a group that doesn't exist, so a call can't find out
  -- which ids are groups.
  if not public.coaches_group(v_uid, p_group) then
    raise exception 'not_group_trainer'
      using hint = 'Only a group''s owner and its trainers can post on its board.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('group_board:' || p_group::text, 0));
  if (select count(*) from public.group_posts g
       where g.author_id = v_uid and g.created_at > now() - interval '1 day') >= 30 then
    raise exception 'board_limit' using hint = '30 posts a day.';
  end if;
  perform public.tidy_group_board(p_group);
  return v_uid;
end;
$$;
revoke all on function public.board_writer(uuid) from public, anon, authenticated;

-- 0081's, with `p_programs`: an array as long as `p_options`, holding at each
-- answer that's a program {id, program} and null at each that's typed. A
-- program's answer is its name, cut to an answer's length; what's shown is the
-- program's own. The old one goes: two of the same name would leave the API
-- unable to tell which a call without programs meant.
drop function if exists public.create_group_poll(uuid, text, text[], timestamptz, boolean);
create or replace function public.create_group_poll(
  p_group     uuid,
  p_question  text,
  p_options   text[],
  p_closes_at timestamptz,
  p_notify    boolean,
  p_programs  jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := public.board_writer(p_group);
  v_question text := btrim(coalesce(p_question, ''), E' \t\r\n');
  v_options  text[] := '{}';
  v_typed    text[] := '{}';
  v_picks    jsonb[] := '{}';
  v_picked   jsonb;
  v_said     text;
  v_id       uuid;
begin
  if v_question = '' or char_length(v_question) > 200 then
    raise exception 'create_group_poll: not a question';
  end if;
  if jsonb_typeof(p_programs) not in ('array', 'null') then
    raise exception 'create_group_poll: not programs';
  end if;

  for i in 1 .. coalesce(cardinality(p_options), 0) loop
    v_picked := p_programs->(i - 1);
    if jsonb_typeof(v_picked) = 'object' then
      v_said := btrim(v_picked->'program'->>'name', E' \t\r\n');
      if jsonb_typeof(v_picked->'program') is distinct from 'object'
         or coalesce(v_said, '') = ''
         or coalesce(v_picked->>'id', '') = '' then
        raise exception 'create_group_poll: not a program';
      end if;
      -- Two may share a name; the same one twice is nothing to pick between.
      if exists (select 1 from unnest(v_picks) as p(pick) where p.pick->>'id' = v_picked->>'id') then
        raise exception 'create_group_poll: not answers to pick between';
      end if;
      v_options := v_options || left(v_said, 80);
      v_picks := array_append(v_picks, v_picked);
    else
      v_said := btrim(coalesce(p_options[i], ''), E' \t\r\n');
      continue when v_said = '';
      if char_length(v_said) > 80 or lower(v_said) = any(v_typed) then
        raise exception 'create_group_poll: not answers to pick between';
      end if;
      v_typed := v_typed || lower(v_said);
      v_options := v_options || v_said;
      v_picks := array_append(v_picks, null::jsonb);
    end if;
    exit when cardinality(v_options) > 6;
  end loop;
  if cardinality(v_options) not between 2 and 6 then
    raise exception 'create_group_poll: two to six answers';
  end if;
  if p_closes_at is not null and (p_closes_at <= now() or p_closes_at > now() + interval '1 year') then
    raise exception 'create_group_poll: not a time it can end';
  end if;

  insert into public.group_posts (group_id, author_id, kind, body, options, closes_at)
  values (p_group, v_uid, 'poll', v_question, v_options, p_closes_at)
  returning id into v_id;
  insert into public.group_poll_programs (post_id, choice, program, program_id)
  select v_id, (p.n - 1)::smallint, p.pick->'program', p.pick->>'id'
    from unnest(v_picks) with ordinality as p(pick, n)
   where p.pick is not null;

  if coalesce(p_notify, false) then
    perform public.notify_group_board(v_id);
  end if;
  return public.board_post(v_id);
end;
$$;
revoke all on function public.create_group_poll(uuid, text, text[], timestamptz, boolean, jsonb) from public, anon;
grant execute on function public.create_group_poll(uuid, text, text[], timestamptz, boolean, jsonb) to authenticated, service_role;

-- Stops a post's program for the group: whoever posted it, while they still
-- coach it, or its owner. Stopped already, it stays as it was. It keeps its pin
-- till something else is pinned, so a group isn't left with nothing up there
-- and no word of why.
create or replace function public.cancel_group_program(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts := public.held_board_post(p_post);
begin
  if v_post.program is null then
    raise exception 'cancel_group_program: no program';
  end if;
  if not public.runs_group_poll(v_post.author_id, v_post.group_id) then
    raise exception 'not_your_post';
  end if;
  update public.group_posts set cancelled_at = now() where id = p_post and cancelled_at is null;
  return public.board_post(p_post);
end;
$$;
revoke all on function public.cancel_group_program(uuid) from public, anon;
grant execute on function public.cancel_group_program(uuid) to authenticated, service_role;

-- 0081's. A program that was stopped, with anyone on it still to decide, goes
-- from the board and is kept to ask them with (tidy_group_board).
create or replace function public.delete_group_post(p_post uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid;
  v_group  uuid;
begin
  if auth.uid() is null then
    raise exception 'board: not authenticated';
  end if;
  select g.author_id, g.group_id into v_author, v_group from public.group_posts g where g.id = p_post;
  if v_group is null then
    return; -- already gone
  end if;
  if v_author <> auth.uid() and public.group_owner(v_group) is distinct from auth.uid() then
    raise exception 'not_your_post';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('group_board:' || v_group::text, 0));
  delete from public.group_posts where id = p_post and cancelled_at is null;
  update public.group_posts
     set off_at = now(),
         pinned_at = null,
         body = '',
         program = jsonb_build_object('name', program->'name', 'totalWeeks', program->'totalWeeks')
   where id = p_post and off_at is null;
  perform public.tidy_group_board(v_group);
end;
$$;
revoke all on function public.delete_group_post(uuid) from public, anon;
grant execute on function public.delete_group_post(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) Switching, or keeping going
-- ─────────────────────────────────────────────────────────────────────────────

-- 0081's. `program_cancelled` for one that was stopped. Joining one the group
-- is doing takes the caller off those it stopped: they've switched.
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
  on conflict (post_id, user_id) do nothing;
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

-- Keep Going, on the program `p_post` puts up in the place of one that was
-- stopped: the caller stays on the one they're doing, and isn't asked again.
create or replace function public.keep_group_program(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts := public.held_board_post(p_post);
begin
  update public.group_post_joins j
     set kept_at = now()
    from public.group_posts g
   where g.id = j.post_id
     and g.group_id = v_post.group_id
     and g.cancelled_at is not null
     and j.user_id = auth.uid()
     and j.kept_at is null;
  return public.board_post(p_post);
end;
$$;
revoke all on function public.keep_group_program(uuid) from public, anon;
grant execute on function public.keep_group_program(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
