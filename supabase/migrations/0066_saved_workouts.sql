-- Saved workouts: custom workouts kept to do again, or to build a program from
-- (user request, 2026-11-21; utils/savedWorkouts.ts). Up to five on a phone;
-- the account's other phone merges in through the backup like everything else.
--
--   saved_workouts      one row per saved workout: its own id (local_id, the
--                       SavedWorkout's, which the merge knows it by), name,
--                       exercises (a program day's, set rows with no numbers)
--                       and when it was saved and last changed. Written only by
--                       replace_user_data; the owner reads their own. Gone with
--                       the account.
--   replace_user_data   takes p_saved, the account's saved workouts, replaced as
--                       the other lists are. Left out (null), they're left as
--                       they are: an app from before this sends none, and its
--                       backup must never empty them.
--   get_my_backup       hands them back as `saved`.
--
-- Both functions are taken back from anon (and PUBLIC), which Supabase grants
-- every function: only a signed-in phone backs up or restores.
--
-- Apply with `supabase db push` or paste into the SQL editor. Idempotent.
-- Requires 0058 (whose replace_user_data this recreates, with one argument
-- more). Until it's applied, the app backs up everything else as before (it
-- falls back to the call without p_saved, lib/cloud.ts sendBackup), its saved
-- workouts staying on the phone.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) The saved workouts
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.saved_workouts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  local_id   text not null,
  name       text not null,
  exercises  jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists saved_workouts_user_id_idx on public.saved_workouts (user_id);

comment on table public.saved_workouts is
  'Custom workouts kept to do again or to build a program from (SavedWorkout, utils/savedWorkouts.ts): local_id is the phone''s own id, exercises a program day''s (set rows by kind, holds, supersets, rest; no numbers). Written only by replace_user_data.';

alter table public.saved_workouts enable row level security;

drop policy if exists "saved_workouts: read own" on public.saved_workouts;
create policy "saved_workouts: read own" on public.saved_workouts
  for select to authenticated using (user_id = auth.uid());

-- No write policies: through the API a row can only be read, by its owner.
grant select, insert, update, delete on public.saved_workouts to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) The backup, with the saved workouts (otherwise as 0058)
--
--    The eight-argument function is dropped: a second one beside it, the same
--    but for p_saved, would leave the API unable to tell which a call meant.
--    A call from an app before this names only those eight, and finds this
--    one: p_saved has a default.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.replace_user_data(jsonb, jsonb, jsonb, jsonb, bigint, text, jsonb, timestamptz);

create or replace function public.replace_user_data(
  p_programs     jsonb default '[]'::jsonb,
  p_workouts     jsonb default '[]'::jsonb,
  p_journal      jsonb default '[]'::jsonb,
  p_custom       jsonb default '[]'::jsonb,
  p_base_version bigint default null,
  p_device       text default null,
  p_deleted      jsonb default null,
  p_changed_at   timestamptz default null,
  p_saved        jsonb default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_version bigint;
begin
  if v_uid is null then
    raise exception 'replace_user_data: not authenticated';
  end if;

  -- One backup at a time per account: a second waits here for the first to
  -- commit, then sees the version it moved on.
  insert into public.backup_state (user_id) values (v_uid) on conflict (user_id) do nothing;
  select version into v_version from public.backup_state where user_id = v_uid for update;

  if p_base_version is not null and p_base_version <> v_version then
    raise exception 'replace_user_data: stale backup (at %, sent from %)', v_version, p_base_version
      using errcode = 'PT409';
  end if;

  delete from public.workouts        where user_id = v_uid;
  delete from public.programs        where user_id = v_uid;
  delete from public.journal_entries where user_id = v_uid;
  delete from public.custom_exercises where user_id = v_uid;

  with prog_input as materialized (
    select
      ord,
      gen_random_uuid() as new_id,
      elem
    from jsonb_array_elements(p_programs) with ordinality as t(elem, ord)
  ),
  ins_prog as (
    insert into public.programs (
      id, user_id, local_id, share_origin, name, total_weeks, current_week, status,
      start_date, completed_date, cycle_offset, paused_at, archived_at, training_days, cycle_days,
      cycle_pattern, day_ids, skipped_dates, pushed_dates, pulled_dates, holds, runs,
      workouts, extra_workouts, created_at
    )
    select
      pi.new_id,
      v_uid,
      nullif(pi.elem->>'local_id', ''),
      nullif(pi.elem->>'share_origin', ''),
      pi.elem->>'name',
      (pi.elem->>'total_weeks')::integer,
      coalesce((pi.elem->>'current_week')::integer, 0),
      pi.elem->>'status',
      nullif(pi.elem->>'start_date', '')::date,
      nullif(pi.elem->>'completed_date', '')::date,
      nullif(pi.elem->>'cycle_offset', '')::integer,
      nullif(pi.elem->>'paused_at', ''),
      nullif(pi.elem->>'archived_at', '')::date,
      (pi.elem->>'training_days')::integer,
      (pi.elem->>'cycle_days')::integer,
      coalesce((select array_agg(x) from jsonb_array_elements_text(pi.elem->'cycle_pattern') as x), '{}'),
      coalesce((select array_agg(x) from jsonb_array_elements_text(pi.elem->'day_ids') as x), '{}'),
      coalesce((select array_agg(x) from jsonb_array_elements_text(pi.elem->'skipped_dates') as x), '{}'),
      coalesce((select array_agg(x) from jsonb_array_elements_text(pi.elem->'pushed_dates') as x), '{}'),
      coalesce((select array_agg(x) from jsonb_array_elements_text(pi.elem->'pulled_dates') as x), '{}'),
      case when jsonb_typeof(pi.elem->'holds') = 'array' and jsonb_array_length(pi.elem->'holds') > 0
        then pi.elem->'holds' end,
      -- A list, or nothing: absent from an older app's backup, and a JSON null
      -- means none.
      case when jsonb_typeof(pi.elem->'runs') = 'array' and jsonb_array_length(pi.elem->'runs') > 0
        then pi.elem->'runs' end,
      coalesce(pi.elem->'workouts', '{}'::jsonb),
      coalesce((select array_agg(x) from jsonb_array_elements_text(pi.elem->'extra_workouts') as x), '{}'),
      -- In the phone's order, so a restore reads them back in it.
      now() + pi.ord * interval '1 microsecond'
    from prog_input pi
    returning id
  )
  insert into public.workouts (
    id, user_id, local_id, program_id, program_unknown, date, completed_at, workout_name, day_id,
    duration_seconds, exercises, session_notes, plan, program_name
  )
  select
    gen_random_uuid(),
    v_uid,
    nullif(w.elem->>'local_id', ''),
    (select pi.new_id from prog_input pi
       where pi.ord = (w.elem->>'program_index')::integer + 1),
    coalesce((w.elem->>'program_unknown')::boolean, false),
    (w.elem->>'date')::date,
    (w.elem->>'completed_at')::timestamptz,
    w.elem->>'workout_name',
    w.elem->>'day_id',
    coalesce((w.elem->>'duration_seconds')::integer, 0),
    coalesce(w.elem->'exercises', '[]'::jsonb),
    w.elem->>'session_notes',
    case when jsonb_typeof(w.elem->'plan') = 'array' then w.elem->'plan' end,
    nullif(w.elem->>'program_name', '')
  from jsonb_array_elements(p_workouts) as w(elem);

  insert into public.journal_entries (id, user_id, local_id, title, body, created_at)
  select
    gen_random_uuid(),
    v_uid,
    nullif(j.elem->>'local_id', ''),
    coalesce(j.elem->>'title', ''),
    coalesce(j.elem->>'body', ''),
    (j.elem->>'created_at')::timestamptz
  from jsonb_array_elements(p_journal) as j(elem);

  insert into public.custom_exercises (
    id, user_id, local_id, name, muscles, image_uri, video_uri, description, steps, muted, assisted, deleted_at, created_at
  )
  select
    gen_random_uuid(),
    v_uid,
    nullif(c.elem->>'local_id', ''),
    c.elem->>'name',
    coalesce((select array_agg(x) from jsonb_array_elements_text(c.elem->'muscles') as x), '{}'),
    c.elem->>'image_uri',
    c.elem->>'video_uri',
    c.elem->>'description',
    (select array_agg(x) from jsonb_array_elements_text(
      case when jsonb_typeof(c.elem->'steps') = 'array' then c.elem->'steps' end
    ) as x),
    coalesce((c.elem->>'muted')::boolean, false),
    -- Absent from an older app's backup: not assisted.
    coalesce((c.elem->>'assisted')::boolean, false),
    nullif(c.elem->>'deleted_at', '')::date,
    now() + c.ord * interval '1 microsecond'
  from jsonb_array_elements(p_custom) with ordinality as c(elem, ord);

  -- The saved workouts, when the phone sends them: an app from before 0066
  -- sends none, and they stay as they are.
  if jsonb_typeof(p_saved) = 'array' then
    delete from public.saved_workouts where user_id = v_uid;
    insert into public.saved_workouts (user_id, local_id, name, exercises, created_at, updated_at)
    select
      v_uid,
      s.elem->>'local_id',
      coalesce(s.elem->>'name', ''),
      case when jsonb_typeof(s.elem->'exercises') = 'array' then s.elem->'exercises' else '[]'::jsonb end,
      coalesce(nullif(s.elem->>'created_at', '')::timestamptz, now()),
      coalesce(nullif(s.elem->>'updated_at', '')::timestamptz, now())
    from jsonb_array_elements(p_saved) as s(elem)
    where nullif(s.elem->>'local_id', '') is not null;
  end if;

  update public.backup_state set
    version      = v_version + 1,
    device       = p_device,
    changed_at   = coalesce(p_changed_at, now()),
    backed_up_at = now(),
    -- An app from before 0057 sends none: the deletions already known stay.
    deleted      = case when jsonb_typeof(p_deleted) = 'array' then p_deleted else deleted end
  where user_id = v_uid;

  return v_version + 1;
end;
$$;
revoke execute on function public.replace_user_data(jsonb, jsonb, jsonb, jsonb, bigint, text, jsonb, timestamptz, jsonb) from public, anon;
grant execute on function public.replace_user_data(jsonb, jsonb, jsonb, jsonb, bigint, text, jsonb, timestamptz, jsonb) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) The whole backup in one read, the saved workouts with it (otherwise as
--    0057)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.get_my_backup()
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'get_my_backup: not authenticated';
  end if;

  return jsonb_build_object(
    'version', coalesce((select s.version from public.backup_state s where s.user_id = v_uid), 0),
    'device', (select s.device from public.backup_state s where s.user_id = v_uid),
    'changed_at', (select s.changed_at from public.backup_state s where s.user_id = v_uid),
    'backed_up_at', (select s.backed_up_at from public.backup_state s where s.user_id = v_uid),
    'deleted', coalesce((select s.deleted from public.backup_state s where s.user_id = v_uid), '[]'::jsonb),
    'programs', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.created_at)
      from public.programs p where p.user_id = v_uid
    ), '[]'::jsonb),
    'workouts', coalesce((
      select jsonb_agg(to_jsonb(w) order by w.completed_at desc, w.id)
      from public.workouts w where w.user_id = v_uid
    ), '[]'::jsonb),
    'journal', coalesce((
      select jsonb_agg(to_jsonb(j) order by j.created_at desc, j.id)
      from public.journal_entries j where j.user_id = v_uid
    ), '[]'::jsonb),
    'custom', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.created_at)
      from public.custom_exercises c where c.user_id = v_uid
    ), '[]'::jsonb),
    'saved', coalesce((
      select jsonb_agg(to_jsonb(sw) order by sw.created_at, sw.local_id)
      from public.saved_workouts sw where sw.user_id = v_uid
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.get_my_backup() from public, anon;
grant execute on function public.get_my_backup() to authenticated;

notify pgrst, 'reload schema';
