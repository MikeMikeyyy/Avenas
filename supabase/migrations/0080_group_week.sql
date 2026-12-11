-- 0080: a group's week (user report and decision, 2026-12-11): Group
-- Activity's THIS WEEK counts every workout its members log, shared to the
-- group or not.
--
-- Its workouts and kg lifted were worked out on the phone from what the group
-- had been shown: the workouts shared by hand (Share to Group) and, for the
-- count alone, those a PR or milestone card came from. A group whose members
-- log without sharing read 0 kg however much they lifted. Every member's
-- workouts are already here, in their backup, so the server adds them up:
--
--   get_group_week(group)   two numbers for the last 7 days, the workouts the
--                           group's joined members logged and the weight they
--                           moved, kg. Totals alone: never whose a workout
--                           was or anything in it, which stays its owner's
--                           (and their trainers': can_view_training). Read by
--                           a joined member; anyone else gets no row.
--
-- Whose count: every joined member's with Share My Wins on
-- (profiles.share_wins), never across a block either way. Off, only a workout
-- they shared to this group by hand, which shows there whatever it says
-- (0079). It's the same sum for whoever reads it, their own switch included,
-- so what you see is what you give.
--
-- The weight is the app's own volume (utils/progressStats.ts
-- computeWorkoutTonnage): weight × reps of every working set done, none for a
-- timed hold or an assisted lift, whose weight is help (utils/assisted.ts: the
-- owner's custom exercise's own switch, else the one a trainer's program
-- carries, else the catalogue's two). scripts/verify-db.ts (section 23) holds
-- the two to the same answer, and every catalogue exercise marked assisted to
-- the list here. A workout is whatever its owner's phone backed up, so
-- nothing about its shape is taken on trust: one that isn't a workout counts
-- no weight rather than failing the whole group's read.
--
-- Apply after 0079. Idempotent, and touches no row: one new read. Until it's
-- applied this build draws Group Activity without THIS WEEK. Builds before
-- this one never call it.

create or replace function public.get_group_week(p_group uuid)
returns table (
  workouts  integer,
  volume_kg double precision
)
language sql
security definer
stable
set search_path = ''
as $$
  with sessions as (
    select w.user_id, w.exercises
      from public.group_members m
      join public.profiles p on p.id = m.user_id
      join public.workouts w on w.user_id = m.user_id
     where public.is_group_member(p_group, auth.uid())
       and m.group_id = p_group
       and m.accepted_at is not null
       and not public.has_blocked(m.user_id, auth.uid())
       and not public.has_blocked(auth.uid(), m.user_id)
       and w.completed_at > now() - interval '7 days'
       -- A phone with its clock wrong, not a workout years from now.
       and w.completed_at < now() + interval '1 day'
       and (
         p.share_wins
         or exists (
           select 1 from public.shared_wins s
            where s.user_id = w.user_id and s.group_id = p_group
              and s.kind = 'session' and s.workout_id = w.local_id
         )
       )
  ),
  lifts as (
    select s.user_id, e.ex,
           nullif(e.ex->>'customId', '') as custom_id,
           lower(btrim(e.ex->>'name')) as name_key
      from sessions s
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(s.exercises) = 'array' then s.exercises else '[]'::jsonb end
      ) as e(ex)
     where e.ex->>'isIsometric' is distinct from 'true'
  ),
  loaded as (
    select l.ex
      from lifts l
      left join lateral (
        select c.assisted
          from public.custom_exercises c
         where c.user_id = l.user_id
           and case when l.custom_id is null
                    then c.local_id is null and lower(btrim(c.name)) = l.name_key
                    else c.local_id = l.custom_id end
         order by c.created_at desc
         limit 1
      ) own on true
     where not case
       when own.assisted is not null then own.assisted
       -- A trainer's exercise, done from the program that carries it.
       when l.custom_id is not null then exists (
         select 1 from public.programs pr
           cross join lateral jsonb_path_query(pr.workouts, '$.*[*].customDetails ? (@.assisted == true)') as d(details)
          where pr.user_id = l.user_id and d.details->>'id' = l.custom_id
       )
       -- The catalogue's (scripts/exercise-library.json "assisted").
       else coalesce(l.name_key in ('assisted dip', 'assisted pull-up'), false)
     end
  )
  select
    (select count(*)::integer from sessions),
    coalesce((
      select sum(
        -- As the phone reads them (parseFloat): the number it starts with,
        -- within what a set could be. Anything else counts nothing.
        substring(st.s->>'weight' from '^\s*(\d{0,6}\.\d{1,12}|\d{1,6})')::numeric
        * substring(st.s->>'reps' from '^\s*(\d{0,6}\.\d{1,12}|\d{1,6})')::numeric
      )
        from loaded l
        cross join lateral jsonb_array_elements(
          case when jsonb_typeof(l.ex->'sets') = 'array' then l.ex->'sets' else '[]'::jsonb end
        ) as st(s)
       where st.s->>'type' = 'working' and st.s->>'done' = 'true'
    ), 0)::double precision
  where public.is_group_member(p_group, auth.uid());
$$;

comment on function public.get_group_week(uuid) is
  'A group''s last 7 days for Group Activity''s THIS WEEK: how many workouts its joined members logged and the weight they moved (kg), as totals alone. Members with Share My Wins off count only what they shared to the group by hand.';

revoke all on function public.get_group_week(uuid) from public, anon;
grant execute on function public.get_group_week(uuid) to authenticated, service_role;

comment on column public.profiles.share_wins is
  'Whether this account''s wins (shared_wins cards: PRs, milestones, finished programs) show in its groups'' Group Activity, and its workouts count in their week''s totals (get_group_week) (Privacy & Security''s Share My Wins). Off hides them all, already shared ones too. A workout shared to a group by hand (kind session) shows, and counts, either way.';

notify pgrst, 'reload schema';
