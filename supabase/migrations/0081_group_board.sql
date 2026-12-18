-- 0081: a group's board (user request and picks, 2026-12-13, "Group Board"
-- canvas, layout A): what a group's owner and trainers put up for everyone in
-- it, on the group's page above Group Activity. A message, a program most of
-- the group is doing (or both), one of them pinned to the top; and polls, shown
-- under whatever is pinned.
--
--   group_posts            what's on the boards. A `post` is words, a program,
--                          or both: the program is a copy taken as it's posted
--                          (as a send's snapshot is), so someone who joins the
--                          group weeks later can still take it, and the day the
--                          group starts it (starts_on), if one was set. A
--                          `poll` is a question and two to six answers, with
--                          the moment it ends (closes_at: null stays open till
--                          it's closed by hand) and when it was closed by hand
--                          (closed_at). One post a group is pinned.
--   group_post_joins       who's doing a post's program.
--   group_poll_votes       each person's one answer.
--
-- Who may do what, decided here and nowhere else (the app only hides what
-- won't work):
--
--   post, start a poll,    the group's owner and its trainers, by their ROLE
--   pin                    in that group (coaches_group), as sending to it is
--   edit a post            whoever wrote it, while they still coach the group
--   change or end a poll   whoever started it, or the group's owner
--   delete                 whoever wrote it, or the group's owner
--   join, vote, read       anyone who has joined the group
--
-- Nobody reads or writes the three tables through the API (row level security
-- with no policy): everything goes through the functions below, which answer
-- what each caller may see. A poll's answers come with who picked them, as a
-- program's post comes with who's doing it (user request, 2026-12-13).
--
-- A block is kept as the rest of a group keeps it: what someone I've blocked
-- puts on a board doesn't reach me (0040: one way, and silent), and neither
-- who's doing a program nor who picked an answer shows either of us the other
-- (as get_group_activity). A poll's counts are everyone's all the same: a
-- result has to read the same for the whole group.
--
-- Leaving a group (or being taken out of it) takes you off its programs and
-- out of its open polls. A poll that has ended keeps its result. Someone the
-- group's owner blocks is taken out of it (0040), and their posts with them.
--
-- One notification a post, and only when whoever wrote it asks for it: to the
-- people in the group, never across a block or a mute. Its category is new,
-- groupBoard, with a switch of its own (Settings, Notifications), and it goes
-- only to phones that have said what they want of it: a build from before the
-- board has nothing to open it on. Nobody's phone rings for a vote, a join, an
-- edit, a pin or a poll ending.
--
-- Reports: `reports.kind` takes 'post', for a post someone reports.
--
-- Apply after 0080. Idempotent and non-destructive: three new tables, nothing
-- in the old ones touched. Until it's applied this build draws no board, and
-- builds from before it never ask for one.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) The tables
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.group_posts (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups(id) on delete cascade,
  author_id  uuid not null references auth.users(id) on delete cascade,
  kind       text not null,
  -- A post's words; a poll's question.
  body       text not null default '',
  -- The program as it was when posted, and its author's id for it: with the
  -- author's account, whose program a copy of it is (SavedProgram.shareOrigin).
  program    jsonb,
  program_id text,
  -- The day the group starts it together.
  starts_on  date,
  -- A poll's answers, and how it ends.
  options    text[],
  closes_at  timestamptz,
  closed_at  timestamptz,
  pinned_at  timestamptz,
  edited_at  timestamptz,
  created_at timestamptz not null default now(),
  constraint group_posts_kind check (kind in ('post', 'poll')),
  constraint group_posts_body_size check (char_length(body) <= 2000),
  constraint group_posts_program_whole check ((program is null) = (program_id is null)),
  constraint group_posts_program_size check (
    program is null or (octet_length(program::text) <= 1500000 and char_length(program_id) <= 200)
  ),
  constraint group_posts_start check (starts_on is null or program is not null),
  -- A post says something, and has nothing of a poll's.
  constraint group_posts_post check (
    kind <> 'post'
    or ((body <> '' or program is not null) and options is null and closes_at is null and closed_at is null)
  ),
  -- A poll asks something, and is never pinned: it stands under what is.
  constraint group_posts_poll check (
    kind <> 'poll'
    or (body <> '' and program is null and pinned_at is null and options is not null and cardinality(options) between 2 and 6)
  )
);

comment on table public.group_posts is
  'A group''s board: messages, programs the group is doing, and polls. Read and written only through functions (get_group_board, create_group_post, create_group_poll and the rest).';

create index if not exists group_posts_group_created on public.group_posts (group_id, created_at desc);
create index if not exists group_posts_author on public.group_posts (author_id, created_at desc);
create unique index if not exists group_posts_one_pinned on public.group_posts (group_id) where pinned_at is not null;

create table if not exists public.group_post_joins (
  post_id   uuid not null references public.group_posts(id) on delete cascade,
  user_id   uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists group_post_joins_user on public.group_post_joins (user_id);

comment on table public.group_post_joins is
  'Who in a group is doing the program a post carries (join_group_post, leave_group_post).';

create table if not exists public.group_poll_votes (
  post_id  uuid not null references public.group_posts(id) on delete cascade,
  user_id  uuid not null references auth.users(id) on delete cascade,
  -- Which answer, counted from 0.
  choice   smallint not null check (choice between 0 and 5),
  voted_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists group_poll_votes_user on public.group_poll_votes (user_id);

comment on table public.group_poll_votes is
  'One answer a person on a group''s poll (vote_group_poll), shown to the group as theirs.';

-- Row level security on and no policy on any of them: the API reaches the
-- tables (0049's rule for every table) and finds nothing in them. The
-- functions below are the only way in.
alter table public.group_posts enable row level security;
alter table public.group_post_joins enable row level security;
alter table public.group_poll_votes enable row level security;
grant select, insert, update, delete on public.group_posts to authenticated, service_role;
grant select, insert, update, delete on public.group_post_joins to authenticated, service_role;
grant select, insert, update, delete on public.group_poll_votes to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) A post as the caller sees it
--
--    The one shape every function here answers with. The program's own copy
--    stays out of it (a board would send every program on it to every phone
--    that opened the group): its name, weeks and days, and get_group_post for
--    the rest. What the author's phone sent is never cast, only looked at, so
--    one that isn't a program can't fail the whole group's board; the app
--    checks it again (utils/groupBoard.ts).
-- ─────────────────────────────────────────────────────────────────────────────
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
    'program', case when g.program is not null then jsonb_build_object(
      'id', g.program_id,
      'name', left(g.program->>'name', 200),
      'weeks', case when jsonb_typeof(g.program->'totalWeeks') = 'number' then g.program->'totalWeeks' end,
      'days', case when jsonb_typeof(g.program->'trainingDays') = 'number' then g.program->'trainingDays' end,
      'cycleDays', case when jsonb_typeof(g.program->'cycleDays') = 'number' then g.program->'cycleDays' end,
      'startsOn', g.starts_on,
      'joined', coalesce((
        select jsonb_agg(j.user_id order by j.joined_at, j.user_id)
          from public.group_post_joins j
          join public.group_members m
            on m.group_id = g.group_id and m.user_id = j.user_id and m.accepted_at is not null
         where j.post_id = g.id
           and not public.has_blocked(j.user_id, auth.uid())
           and not public.has_blocked(auth.uid(), j.user_id)
      ), '[]'::jsonb)
    ) end,
    'poll', case when g.kind = 'poll' then jsonb_build_object(
      'options', to_jsonb(g.options),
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
-- The functions' below alone: it asks nobody whether they may read it.
revoke all on function public.board_post(uuid) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Reading it
--
--    { posts, next }: the newest 30, and with the first of them whatever is
--    pinned and every poll still open, however old. `next` is what to ask
--    with for the 30 before them, null when that's all of them. Nothing at all
--    for anyone who isn't in the group.
-- ─────────────────────────────────────────────────────────────────────────────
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

-- One post with its program in full, to look through before joining. Null once
-- it's gone, or for anyone who can't see it.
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
     and public.is_group_member(g.group_id, auth.uid())
     and not public.has_blocked(auth.uid(), g.author_id);
$$;
revoke all on function public.get_group_post(uuid) from public, anon;
grant execute on function public.get_group_post(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) Telling the group
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.notify_group_board(p_post uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group   uuid;
  v_author  uuid;
  v_kind    text;
  v_body    text;
  v_program text;
  v_who     text;
  v_title   text;
  v_member  uuid;
begin
  select g.group_id, g.author_id, g.kind, g.body, left(btrim(g.program->>'name'), 80)
    into v_group, v_author, v_kind, v_body, v_program
    from public.group_posts g where g.id = p_post;
  if v_group is null then
    return;
  end if;
  select coalesce(nullif(btrim(p.name), ''), 'Someone') into v_who from public.profiles p where p.id = v_author;
  select coalesce(nullif(btrim(g.name), ''), 'Group') into v_title from public.groups g where g.id = v_group;

  v_body := v_who || case
    when v_kind = 'poll' then ' started a poll: ' || left(v_body, 120)
    when v_program is null then ': ' || left(v_body, 120)
    when v_body = '' then ' posted a program: "' || v_program || '"'
    else ' posted "' || v_program || '": ' || left(v_body, 100)
  end;

  for v_member in
    select m.user_id from public.group_members m
     where m.group_id = v_group
       and m.user_id <> v_author
       and m.accepted_at is not null
       and not public.has_blocked(m.user_id, v_author)
       and not public.is_muted(m.user_id, v_author, v_group)
  loop
    perform public.send_expo_push(
      v_member, 'groupBoard', v_title, v_body,
      jsonb_build_object('url', '/trainer/group/' || v_group)
    );
  end loop;
end;
$$;
revoke all on function public.notify_group_board(uuid) from public, anon, authenticated;

-- 0068's, with the board's category. Split out of the group's chat
-- (groupMessages), so someone who had that off starts with this off
-- (SPLIT_FROM, constants/notifications.ts). Unlike the two before it, it's
-- sent only to a phone that has said what it wants of it, and told by its own
-- name: a build from before the board would be rung about something it can't
-- show.
create or replace function public.send_expo_push(
  p_user     uuid,
  p_category text,
  p_title    text,
  p_body     text,
  p_data     jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_messages jsonb;
  -- The switch a category was split out of (0068): what a phone that has
  -- never sent the new one is asked, and the name every phone is told, which
  -- older builds already know what to do with.
  v_parent text := case p_category
                     when 'groupMessages' then 'coachMessages'
                     when 'groupPrograms' then 'programShared'
                     when 'groupBoard' then 'groupMessages'
                     else p_category
                   end;
  -- A category only builds that know it are sent, under its own name.
  v_known_only boolean := p_category = 'groupBoard';
begin
  -- A category a phone has never sent is asked of the one it came out of, and
  -- with neither it's on; an explicit false (the switch off, or the master
  -- switch off) silences the device server-side.
  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', p_title,
           'body', p_body,
           'sound', 'default',
           'channelId', 'default',
           'data', coalesce(p_data, '{}'::jsonb)
             || jsonb_build_object('category', case when v_known_only then p_category else v_parent end)
         ))
    into v_messages
    from public.push_tokens t
   where t.user_id = p_user
     and (not v_known_only or t.categories ? p_category)
     and coalesce((t.categories->>p_category)::boolean, (t.categories->>v_parent)::boolean, true);

  if v_messages is null then
    return;
  end if;

  perform net.http_post(
    url     := 'https://exp.host/--/api/v2/push/send',
    body    := v_messages,
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
exception when others then
  -- Push is best-effort; never let it break the triggering write.
  raise warning 'send_expo_push failed for %: %', p_user, sqlerrm;
end;
$$;
-- Still the triggers' and the functions' here alone (0064).
revoke all on function public.send_expo_push(uuid, text, text, text, jsonb) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) Putting something on it
-- ─────────────────────────────────────────────────────────────────────────────

-- The caller, once they may put something on this group's board: its owner or
-- one of its trainers, 30 posts and polls a day at the most. Holds the board
-- till the caller's write is in, so two pins at once can't both land.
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
  return v_uid;
end;
$$;
revoke all on function public.board_writer(uuid) from public, anon, authenticated;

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

create or replace function public.create_group_poll(
  p_group     uuid,
  p_question  text,
  p_options   text[],
  p_closes_at timestamptz,
  p_notify    boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := public.board_writer(p_group);
  v_question text := btrim(coalesce(p_question, ''), E' \t\r\n');
  v_options  text[];
  v_id       uuid;
begin
  if v_question = '' or char_length(v_question) > 200 then
    raise exception 'create_group_poll: not a question';
  end if;
  select array_agg(o.said order by o.n) into v_options
    from (select btrim(x.said, E' \t\r\n') as said, x.n
            from unnest(p_options) with ordinality as x(said, n)) o
   where o.said <> '';
  if cardinality(v_options) is null or cardinality(v_options) not between 2 and 6 then
    raise exception 'create_group_poll: two to six answers';
  end if;
  if exists (select 1 from unnest(v_options) as o(said) where char_length(o.said) > 80)
     or (select count(distinct lower(o.said)) from unnest(v_options) as o(said)) < cardinality(v_options) then
    raise exception 'create_group_poll: not answers to pick between';
  end if;
  if p_closes_at is not null and (p_closes_at <= now() or p_closes_at > now() + interval '1 year') then
    raise exception 'create_group_poll: not a time it can end';
  end if;

  insert into public.group_posts (group_id, author_id, kind, body, options, closes_at)
  values (p_group, v_uid, 'poll', v_question, v_options, p_closes_at)
  returning id into v_id;

  if coalesce(p_notify, false) then
    perform public.notify_group_board(v_id);
  end if;
  return public.board_post(v_id);
end;
$$;
revoke all on function public.create_group_poll(uuid, text, text[], timestamptz, boolean) from public, anon;
grant execute on function public.create_group_poll(uuid, text, text[], timestamptz, boolean) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6) Changing what's on it
--
--    Every one answers with the post as it now is for the caller. `post_gone`
--    when it isn't there (deleted, or the caller isn't in the group any more),
--    `not_your_post` when it isn't theirs to change.
-- ─────────────────────────────────────────────────────────────────────────────

-- The post the caller is acting on, held till they're done, so a vote and the
-- poll ending can't pass each other.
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
     or not public.is_group_member(v_post.group_id, auth.uid())
     or public.has_blocked(auth.uid(), v_post.author_id) then
    raise exception 'post_gone' using hint = 'It may have been deleted.';
  end if;
  return v_post;
end;
$$;
revoke all on function public.held_board_post(uuid) from public, anon, authenticated;

-- A post's words and the day the group starts its program. Never the program
-- itself: people have joined the one that's there.
create or replace function public.edit_group_post(p_post uuid, p_body text, p_starts_on date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts := public.held_board_post(p_post);
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n');
begin
  if v_post.kind <> 'post' or v_post.author_id <> auth.uid()
     or not public.coaches_group(auth.uid(), v_post.group_id) then
    raise exception 'not_your_post';
  end if;
  if v_body = '' and v_post.program is null then
    raise exception 'edit_group_post: nothing to post';
  end if;
  update public.group_posts
     set body = v_body,
         starts_on = case when program is not null then p_starts_on end,
         edited_at = now()
   where id = p_post;
  return public.board_post(p_post);
end;
$$;
revoke all on function public.edit_group_post(uuid, text, date) from public, anon;
grant execute on function public.edit_group_post(uuid, text, date) to authenticated, service_role;

-- To the top, in place of whatever was there, or back among the rest.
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
  if v_post.kind <> 'post' then
    raise exception 'pin_group_post: a poll stands under what is pinned';
  end if;
  if coalesce(p_pinned, false) then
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

-- Whether the caller runs this poll: whoever started it, while they still
-- coach the group, or the group's owner.
create or replace function public.runs_group_poll(p_author uuid, p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.group_owner(p_group) = auth.uid()
      or (p_author = auth.uid() and public.coaches_group(auth.uid(), p_group));
$$;
revoke all on function public.runs_group_poll(uuid, uuid) from public, anon, authenticated;

-- When an open poll ends: another time, or null to stay open till it's closed.
create or replace function public.set_group_poll_end(p_post uuid, p_closes_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts := public.held_board_post(p_post);
begin
  if v_post.kind <> 'poll' or not public.runs_group_poll(v_post.author_id, v_post.group_id) then
    raise exception 'not_your_post';
  end if;
  if v_post.closed_at is not null or v_post.closes_at <= now() then
    raise exception 'poll_closed';
  end if;
  if p_closes_at is not null and (p_closes_at <= now() or p_closes_at > now() + interval '1 year') then
    raise exception 'set_group_poll_end: not a time it can end';
  end if;
  update public.group_posts set closes_at = p_closes_at where id = p_post;
  return public.board_post(p_post);
end;
$$;
revoke all on function public.set_group_poll_end(uuid, timestamptz) from public, anon;
grant execute on function public.set_group_poll_end(uuid, timestamptz) to authenticated, service_role;

-- Now. One that has ended stays as it ended.
create or replace function public.close_group_poll(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts := public.held_board_post(p_post);
begin
  if v_post.kind <> 'poll' or not public.runs_group_poll(v_post.author_id, v_post.group_id) then
    raise exception 'not_your_post';
  end if;
  update public.group_posts set closed_at = now()
   where id = p_post and closed_at is null and (closes_at is null or closes_at > now());
  return public.board_post(p_post);
end;
$$;
revoke all on function public.close_group_poll(uuid) from public, anon;
grant execute on function public.close_group_poll(uuid) to authenticated, service_role;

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
  delete from public.group_posts where id = p_post;
end;
$$;
revoke all on function public.delete_group_post(uuid) from public, anon;
grant execute on function public.delete_group_post(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7) Voting
--
--    One answer each, changed as often as they like until it ends; null takes
--    it back. `poll_closed` once it has.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.vote_group_poll(p_post uuid, p_choice integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts := public.held_board_post(p_post);
begin
  if v_post.kind <> 'poll' then
    raise exception 'vote_group_poll: not a poll';
  end if;
  if v_post.closed_at is not null or v_post.closes_at <= now() then
    raise exception 'poll_closed';
  end if;
  if p_choice is null then
    delete from public.group_poll_votes where post_id = p_post and user_id = auth.uid();
  elsif p_choice not between 0 and cardinality(v_post.options) - 1 then
    raise exception 'vote_group_poll: not one of its answers';
  else
    insert into public.group_poll_votes as v (post_id, user_id, choice)
    values (p_post, auth.uid(), p_choice)
    on conflict (post_id, user_id) do update set choice = excluded.choice, voted_at = now();
  end if;
  return public.board_post(p_post);
end;
$$;
revoke all on function public.vote_group_poll(uuid, integer) from public, anon;
grant execute on function public.vote_group_poll(uuid, integer) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 8) Doing a post's program
--
--    Joining answers with the program in full, so the phone has it and the
--    group sees the join, or neither. Joining twice is harmless.
-- ─────────────────────────────────────────────────────────────────────────────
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
  insert into public.group_post_joins (post_id, user_id) values (p_post, auth.uid())
  on conflict (post_id, user_id) do nothing;
  return jsonb_build_object('post', public.board_post(p_post), 'program', v_post.program);
end;
$$;
revoke all on function public.join_group_post(uuid) from public, anon;
grant execute on function public.join_group_post(uuid) to authenticated, service_role;

create or replace function public.leave_group_post(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts := public.held_board_post(p_post);
begin
  delete from public.group_post_joins where post_id = v_post.id and user_id = auth.uid();
  return public.board_post(p_post);
end;
$$;
revoke all on function public.leave_group_post(uuid) from public, anon;
grant execute on function public.leave_group_post(uuid) to authenticated, service_role;

-- The caller deleted their copy of a program (or, its author, the program
-- itself): they aren't doing it any more, in any group it was posted to. One a
-- group has already been through keeps them: they did it, and clearing it out
-- of My Programs afterwards doesn't change that.
create or replace function public.leave_group_program(p_author uuid, p_program_id text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.group_post_joins j
   using public.group_posts g
   where g.id = j.post_id
     and j.user_id = auth.uid()
     and g.author_id = p_author
     and g.program_id = p_program_id
     and case
       when g.starts_on is null or jsonb_typeof(g.program->'totalWeeks') is distinct from 'number' then true
       else current_date < g.starts_on + (least(greatest((g.program->>'totalWeeks')::numeric, 1), 520) * 7)::integer
     end;
$$;
revoke all on function public.leave_group_program(uuid, text) from public, anon;
grant execute on function public.leave_group_program(uuid, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 9) Leaving the group
--
--    However someone goes (they leave, the owner takes them out, a block, their
--    account or the group deleted), they're off its programs and their say in a
--    poll still open goes with them. A poll that has ended keeps its result.
--    What they posted stays, as what they said in the chat does, unless the
--    owner has blocked them: a block hides their posts from the owner, who
--    would be left running a board with something on it they can't see.
-- ─────────────────────────────────────────────────────────────────────────────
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

drop trigger if exists group_members_leave_board on public.group_members;
create trigger group_members_leave_board
  after delete on public.group_members
  for each row execute function public.leave_group_board();

-- ─────────────────────────────────────────────────────────────────────────────
-- 10) Reporting a post
--
--     As a message is reported (0014): who wrote it, why, and what it said, so
--     the words outlive a delete.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.reports drop constraint if exists reports_kind_check;
alter table public.reports add constraint reports_kind_check
  check (kind in ('user', 'message', 'profile', 'post'));

notify pgrst, 'reload schema';
