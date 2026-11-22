-- 0065: reports from the app (user request, 2026-11-21): the errors it hits,
-- and what people send from Report a Bug and Request a Feature.
--
-- Report a Bug and Request a Feature said "We've got your report" and sent
-- nothing: what people wrote went nowhere. And an error in the app reached
-- nobody unless someone said so (the chat pages' crash; build 54 crashing at
-- launch). Now all three land here:
--   crash    an error the app caught: a screen that failed to draw ("Something
--            went wrong" in its place), or one outside drawing (one that
--            closed the app is sent on the next launch)
--   bug      Report a Bug: what happened (message), the steps (detail)
--   feature  Request a Feature: the idea (message), why it would help (detail)
-- each with the screen it came from and the app's and the phone's versions.
--
-- Written only by send_app_report(), as the signed-in account (a crash
-- report too, the user's pick, so it can be looked into and goes with the
-- account): so many a day of each, the text capped, the time the server's.
-- Nobody reads them through the API, the account that sent them included;
-- they're read in the dashboard (Table Editor, app_reports). They go with the
-- account, as everything else does (the Privacy Policy says so).
--
-- Apply with `supabase db push` or paste into the SQL editor. Idempotent.

create table if not exists public.app_reports (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('crash', 'bug', 'feature')),
  -- The error, or what the person wrote.
  message     text not null,
  -- A crash's trace and component stack; a bug's steps; why a feature would help.
  detail      text,
  -- Where it happened: the route (`trainer/group/[id]/chat`), never its ids.
  screen      text,
  -- "2.13.7 (61)" and "ios 26.1".
  app_version text,
  device      text,
  created_at  timestamptz not null default now()
);

comment on table public.app_reports is
  'Errors the app caught (crash), Report a Bug (bug) and Request a Feature (feature). Written only by send_app_report(); read in the dashboard, never through the API.';

-- The day's count per account, which every report asks for.
create index if not exists app_reports_user_created on public.app_reports (user_id, created_at);

alter table public.app_reports enable row level security;
-- The API reaches the table (0049's rule for every table); with no policy at
-- all, Row Level Security refuses it every row and every write.
grant select, insert, update, delete on public.app_reports to authenticated, service_role;

-- A report from the signed-in account. True when it's kept; false for a crash
-- over the day's 20, dropped without a word (an error repeating on every
-- launch mustn't fill the table, and the app sends these in the background).
-- Bug reports and feature requests share 10 a day and say so past it
-- ('report_limit'), since someone is waiting on the answer.
create or replace function public.send_app_report(
  p_kind        text,
  p_message     text,
  p_detail      text default null,
  p_screen      text default null,
  p_app_version text default null,
  p_device      text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_message text := btrim(coalesce(p_message, ''));
  v_detail  text := nullif(btrim(coalesce(p_detail, '')), '');
  v_today   integer;
begin
  if v_uid is null then
    raise exception 'send_app_report: not authenticated';
  end if;
  if p_kind is null or p_kind not in ('crash', 'bug', 'feature') then
    raise exception 'send_app_report: no such kind %', p_kind;
  end if;
  if v_message = '' then
    raise exception 'send_app_report: nothing to send';
  end if;

  -- One account's reports one at a time, so two sent together can't both
  -- slip under the day's limit.
  perform pg_advisory_xact_lock(hashtext('send_app_report:' || v_uid::text));

  select count(*) into v_today
    from public.app_reports
   where user_id = v_uid
     and created_at > now() - interval '24 hours'
     and (kind = 'crash') = (p_kind = 'crash');
  if p_kind = 'crash' and v_today >= 20 then
    return false;
  end if;
  if p_kind <> 'crash' and v_today >= 10 then
    raise exception 'report_limit';
  end if;

  insert into public.app_reports (user_id, kind, message, detail, screen, app_version, device)
  values (
    v_uid,
    p_kind,
    left(v_message, 4000),
    left(v_detail, 16000),
    left(nullif(btrim(coalesce(p_screen, '')), ''), 200),
    left(nullif(btrim(coalesce(p_app_version, '')), ''), 40),
    left(nullif(btrim(coalesce(p_device, '')), ''), 60)
  );
  return true;
end;
$$;

-- The app calls it signed in; signed out it's refused before it runs (anon
-- loses the grant Supabase gives every new function, CLAUDE.md).
revoke all on function public.send_app_report(text, text, text, text, text, text) from public, anon;
grant execute on function public.send_app_report(text, text, text, text, text, text) to authenticated;
