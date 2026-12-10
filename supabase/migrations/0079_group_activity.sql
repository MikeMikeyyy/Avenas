-- 0079: Group Activity (user request and canvas picks, 2026-12-10, "Workout
-- Complete Redesign" canvas): a finished workout shared to a group, its whole
-- story, and Recent Wins renamed Group Activity in the app.
--
-- Until now shared_wins held only a phone's achievement cards (0070), each
-- shown to every group its account is in. A workout is different: it's shared
-- on purpose, from its summary's Share to Group, to the groups picked there,
-- and only to those. So:
--
--   shared_wins.group_id   the group a shared workout is for. Null for every
--                          achievement card, as before (each group its
--                          account is in); set for a workout, and only for
--                          one (shared_wins_group_check). Gone with its group.
--   kind 'session'         a shared workout: its payload is the story its
--                          summary showed (utils/workoutStory.ts: the
--                          workout's name, time, volume, sets, PRs, exercises
--                          and muscles; never notes or photos), its id
--                          "session:<workout id>:<group id>", its workout_id
--                          the session's, so deleting the session in the
--                          Journal takes it back as it does the session's PRs
--                          (utils/winsStore.ts).
--   insert and update      a row for a group only from a joined member of it.
--   get_group_activity     what this build reads: a group's cards, as
--                          get_group_wins gave them, and the workouts shared
--                          to that group. A workout shows whatever Share My
--                          Wins says (user decision: that switch is for what's
--                          shared without asking, the PRs, milestones and
--                          finished programs; a workout is shared by hand).
--                          With the session each row came from (workout_id),
--                          so a shared workout's PRs and milestone show in its
--                          row and never again as rows of their own
--                          (utils/groupWins.ts foldedWins).
--   get_group_wins         what builds before this one read: the cards
--                          alone, as before. A shared workout is a kind they
--                          don't know, and one shared to another group must
--                          never reach this one. Its columns stay as 0070 made
--                          them (a new function rather than this one changed,
--                          as a function's columns can't change in place).
--
-- Apply after 0078. Idempotent and non-destructive: one nullable column, a
-- wider kind check, a new read, and the old read limited to what it always
-- returned. Until it's applied this build's Group Activity can't be read (the
-- card isn't drawn, as before 0070) and Share to Group says it couldn't share.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) The group a shared workout is for
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.shared_wins
  add column if not exists group_id uuid references public.groups(id) on delete cascade;

comment on column public.shared_wins.group_id is
  'The group a shared workout (kind session) is for; null for an achievement card, which every group its account is in reads.';

alter table public.shared_wins drop constraint if exists shared_wins_kind_check;
alter table public.shared_wins add constraint shared_wins_kind_check
  check (kind in ('pr', 'reps', 'workouts', 'program', 'streak', 'session'));

alter table public.shared_wins drop constraint if exists shared_wins_group_check;
alter table public.shared_wins add constraint shared_wins_group_check
  check ((kind = 'session') = (group_id is not null));

create index if not exists shared_wins_group_earned_idx
  on public.shared_wins (group_id, earned_at desc) where group_id is not null;

comment on column public.profiles.share_wins is
  'Whether this account''s wins (shared_wins cards: PRs, milestones, finished programs) show in its groups'' Group Activity (Privacy & Security''s Share My Wins). Off hides them all, already shared ones too. A workout shared to a group by hand (kind session) shows either way.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) A workout only to a group its sharer is in
-- ─────────────────────────────────────────────────────────────────────────────
drop policy if exists "shared_wins: add own" on public.shared_wins;
create policy "shared_wins: add own" on public.shared_wins
  for insert to authenticated with check (
    user_id = auth.uid()
    and (group_id is null or public.is_group_member(group_id, auth.uid()))
  );

drop policy if exists "shared_wins: change own" on public.shared_wins;
create policy "shared_wins: change own" on public.shared_wins
  for update to authenticated using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (group_id is null or public.is_group_member(group_id, auth.uid()))
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) A group's activity
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.get_group_activity(p_group uuid)
returns table (
  user_id    uuid,
  id         text,
  kind       text,
  payload    jsonb,
  earned_at  timestamptz,
  workout_id text
)
language sql
security definer
stable
set search_path = ''
as $$
  select w.user_id, w.id, w.kind, w.payload, w.earned_at, w.workout_id
    from public.shared_wins w
    join public.group_members m
      on m.group_id = p_group and m.user_id = w.user_id and m.accepted_at is not null
    join public.profiles p on p.id = w.user_id
   where public.is_group_member(p_group, auth.uid())
     and (w.group_id is null or w.group_id = p_group)
     and (w.user_id = auth.uid() or p.share_wins or w.kind = 'session')
     and not public.has_blocked(w.user_id, auth.uid())
     and not public.has_blocked(auth.uid(), w.user_id)
     and w.earned_at > now() - interval '30 days'
   order by w.earned_at desc
   limit 200;
$$;

revoke all on function public.get_group_activity(uuid) from public, anon;
grant execute on function public.get_group_activity(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) Builds before this one: the cards alone, as they always had
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.get_group_wins(p_group uuid)
returns table (
  user_id   uuid,
  id        text,
  kind      text,
  payload   jsonb,
  earned_at timestamptz
)
language sql
security definer
stable
set search_path = ''
as $$
  select w.user_id, w.id, w.kind, w.payload, w.earned_at
    from public.shared_wins w
    join public.group_members m
      on m.group_id = p_group and m.user_id = w.user_id and m.accepted_at is not null
    join public.profiles p on p.id = w.user_id
   where public.is_group_member(p_group, auth.uid())
     and w.group_id is null
     and (w.user_id = auth.uid() or p.share_wins)
     and not public.has_blocked(w.user_id, auth.uid())
     and not public.has_blocked(auth.uid(), w.user_id)
     and w.earned_at > now() - interval '30 days'
   order by w.earned_at desc
   limit 200;
$$;

revoke all on function public.get_group_wins(uuid) from public, anon;
grant execute on function public.get_group_wins(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
