-- 0070: Recent Wins on a group's page (user request and canvas pick,
-- 2026-11-26, "Group Wins Feed" canvas, option A): each member's PRs, rep PRs,
-- workout and streak milestones and finished programs, to the group's other
-- joined members, the last 30 days. A feed, never a notification.
--
-- Until now a member's achievements never left their phone (constants/
-- achievements.ts: Home's cards). This shares them, and only them:
--
--   shared_wins          one row per achievement a phone earned, by the
--                        achievement's own id: its kind, what it was
--                        (payload, as the phone's card has it: weights in
--                        canonical kg, read in each viewer's unit), the
--                        session it came from (its win goes when that session
--                        is deleted), and when. Written by the phone that
--                        earned it (utils/winsStore.ts), as it's earned and
--                        each time the app opens and is left; readable and
--                        writable by its owner alone. Gone with the account.
--   profiles.share_wins  Privacy & Security's Share My Wins, ON by default
--                        (user decision). Off, get_group_wins returns none of
--                        theirs, those already shared too; on again, they're
--                        back.
--   get_group_wins       a group's wins: only to a joined member of it, only
--                        joined members' (the caller's own included), never
--                        across a block either way, the last 30 days, newest
--                        first, at most 200.
--
-- SECURITY DEFINER for the read (another member's rows aren't selectable
-- under RLS), so it's taken back from anon and PUBLIC. Apply with
-- `supabase db push` or paste into the SQL editor. Idempotent. Until it's
-- applied the app shares nothing and the group page shows no Recent Wins
-- (both fail soft, lib/groupWins.ts).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) Share My Wins
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists share_wins boolean not null default true;

comment on column public.profiles.share_wins is
  'Whether this account''s wins (shared_wins) show in its groups'' Recent Wins (Privacy & Security''s Share My Wins). Off hides them all, already shared ones too.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) The wins
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.shared_wins (
  user_id    uuid not null references auth.users(id) on delete cascade,
  id         text not null,
  kind       text not null,
  payload    jsonb not null default '{}'::jsonb,
  workout_id text,
  earned_at  timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint shared_wins_kind_check check (kind in ('pr', 'reps', 'workouts', 'program', 'streak')),
  -- An achievement's id and its session's are the phone's own short ids; a
  -- card's payload is a few names and numbers. Bounds, so the table can't be
  -- used to store anything else.
  constraint shared_wins_id_size check (char_length(id) <= 200 and (workout_id is null or char_length(workout_id) <= 200)),
  constraint shared_wins_payload_size check (pg_column_size(payload) <= 8192)
);

create index if not exists shared_wins_user_earned_idx on public.shared_wins (user_id, earned_at desc);

comment on table public.shared_wins is
  'Achievements a phone earned (constants/achievements.ts), shared to the groups its account is in: kind, payload (the card''s, weights in kg), the session it came from, when. Owner-only under RLS; groups read them through get_group_wins.';

alter table public.shared_wins enable row level security;

drop policy if exists "shared_wins: read own" on public.shared_wins;
create policy "shared_wins: read own" on public.shared_wins
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "shared_wins: add own" on public.shared_wins;
create policy "shared_wins: add own" on public.shared_wins
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "shared_wins: change own" on public.shared_wins;
create policy "shared_wins: change own" on public.shared_wins
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "shared_wins: remove own" on public.shared_wins;
create policy "shared_wins: remove own" on public.shared_wins
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.shared_wins to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) A group's wins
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
     and (w.user_id = auth.uid() or p.share_wins)
     and not public.has_blocked(w.user_id, auth.uid())
     and not public.has_blocked(auth.uid(), w.user_id)
     and w.earned_at > now() - interval '30 days'
   order by w.earned_at desc
   limit 200;
$$;

revoke all on function public.get_group_wins(uuid) from public, anon;
grant execute on function public.get_group_wins(uuid) to authenticated, service_role;
