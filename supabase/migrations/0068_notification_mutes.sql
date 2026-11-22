-- Notifications muted by kind, and by person or group (user request,
-- 2026-11-22: mute group chats, programs shared in groups apart from the rest,
-- and particular people and groups from their pages).
--
-- Two things change:
--
--   1. Group chats and programs shared in groups get switches of their own. A
--      group message was pushed under "Coach & client messages" (coachMessages)
--      and a program sent through a group under "Program shared with you"
--      (programShared); now they're groupMessages and groupPrograms, and each
--      phone's push_tokens.categories says whether it wants them. A phone that
--      has never said (build 60 and before, which have no such switches) is
--      asked the one the category came out of, so it gets exactly what it got
--      before. And every phone is still told the old name in the
--      notification's data.category, which those builds already know what to
--      do with (no banner for a message while the app is open). See
--      send_expo_push below.
--
--   2. Someone can mute a person or a group (notification_mutes). Nothing from
--      a muted person (their messages, one to one or in any group, and the
--      programs and reviews they send or send back) and nothing from a muted
--      group (its chat, and the programs and reviews sent through it) is
--      pushed to whoever muted them. Muted only through set_notification_mute(),
--      for someone they're connected with or share a group with, or a group
--      they're in; each account reads its own mutes and nobody else's. A
--      mute goes with either account (or the group) when it's deleted.
--
-- Each push function below is its latest version (send_expo_push 0012,
-- notify_new_message and notify_new_group_message 0040, notify_shared_program
-- 0056) with that one change. The triggers already point at them.
--
-- Apply after 0067. Idempotent and non-destructive: one new table, no data
-- changed. Builds from before it keep working exactly as they do.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) Who has muted whom
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.notification_mutes (
  id          uuid primary key default gen_random_uuid(),
  -- Who muted.
  user_id     uuid not null references auth.users(id) on delete cascade,
  -- What: one person or one group.
  muted_user  uuid references auth.users(id) on delete cascade,
  muted_group uuid references public.groups(id) on delete cascade,
  created_at  timestamptz not null default now(),
  constraint notification_mutes_one check ((muted_user is null) <> (muted_group is null)),
  constraint notification_mutes_not_self check (muted_user is distinct from user_id)
);
create unique index if not exists notification_mutes_person
  on public.notification_mutes (user_id, muted_user) where muted_user is not null;
create unique index if not exists notification_mutes_group
  on public.notification_mutes (user_id, muted_group) where muted_group is not null;

-- Each account reads its own. Nobody writes the table through the API: muting
-- is set_notification_mute's alone, which checks who may be muted.
alter table public.notification_mutes enable row level security;
grant select, insert, update, delete on public.notification_mutes to authenticated, service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'notification_mutes' and policyname = 'notification_mutes_select') then
    create policy notification_mutes_select on public.notification_mutes
      for select using (user_id = (select auth.uid()));
  end if;
end $$;

-- Mute (p_muted true) or unmute one person (p_person) or one group (p_group)
-- for the calling account. Muting asks that I know them: connected (or asked
-- to be, either way) or in a group together; for a group, that I'm in it (or
-- invited). The same refusal whether or not the account or group exists, so a
-- call can't be used to find out. Unmuting is always allowed. At most 500.
create or replace function public.set_notification_mute(p_person uuid, p_group uuid, p_muted boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'set_notification_mute: not authenticated';
  end if;
  if (p_person is null) = (p_group is null) then
    raise exception 'set_notification_mute: one person or one group';
  end if;

  if not coalesce(p_muted, false) then
    delete from public.notification_mutes
     where user_id = v_uid
       and (muted_user = p_person or muted_group = p_group);
    return;
  end if;

  if exists (select 1 from public.notification_mutes m
              where m.user_id = v_uid and (m.muted_user = p_person or m.muted_group = p_group)) then
    return;
  end if;
  if p_person = v_uid then
    raise exception 'set_notification_mute: not yourself';
  end if;
  if p_person is not null and not (
       exists (select 1 from public.connections c
                where (c.requester_id = v_uid and c.addressee_id = p_person)
                   or (c.requester_id = p_person and c.addressee_id = v_uid))
    or exists (select 1 from public.group_members a
                 join public.group_members b on b.group_id = a.group_id
                where a.user_id = v_uid and b.user_id = p_person)
  ) then
    raise exception 'set_notification_mute: not someone you know';
  end if;
  if p_group is not null and not exists (
       select 1 from public.group_members m where m.group_id = p_group and m.user_id = v_uid
  ) then
    raise exception 'set_notification_mute: not a group you are in';
  end if;
  if (select count(*) from public.notification_mutes where user_id = v_uid) >= 500 then
    raise exception 'set_notification_mute: too many';
  end if;

  if p_person is not null then
    insert into public.notification_mutes (user_id, muted_user) values (v_uid, p_person)
    on conflict (user_id, muted_user) where muted_user is not null do nothing;
  else
    insert into public.notification_mutes (user_id, muted_group) values (v_uid, p_group)
    on conflict (user_id, muted_group) where muted_group is not null do nothing;
  end if;
end;
$$;
-- The app calls it signed in; nobody signed out does (Supabase grants every
-- new function to anon, CLAUDE.md).
revoke all on function public.set_notification_mute(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_notification_mute(uuid, uuid, boolean) to authenticated;

-- Whether p_user has muted the person p_from or the group p_group (either may
-- be null). For the push triggers alone: nobody asks it through the API.
create or replace function public.is_muted(p_user uuid, p_from uuid, p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.notification_mutes m
     where m.user_id = p_user
       and (m.muted_user = p_from or m.muted_group = p_group)
  );
$$;
revoke all on function public.is_muted(uuid, uuid, uuid) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) The send helper: a new category asks its parent of an older phone
-- ─────────────────────────────────────────────────────────────────────────────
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
                     else p_category
                   end;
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
           'data', coalesce(p_data, '{}'::jsonb) || jsonb_build_object('category', v_parent)
         ))
    into v_messages
    from public.push_tokens t
   where t.user_id = p_user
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
-- Still the triggers' alone (0064).
revoke all on function public.send_expo_push(uuid, text, text, text, jsonb) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) The pushes skip whoever muted the person or the group
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.notify_new_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sender text;
begin
  if public.has_blocked(new.recipient_id, new.sender_id)
     or public.is_muted(new.recipient_id, new.sender_id, null) then
    return new;
  end if;
  select name into v_sender from public.profiles where id = new.sender_id;
  perform public.send_expo_push(
    new.recipient_id,
    'coachMessages',
    coalesce(nullif(trim(v_sender), ''), 'New message'),
    left(new.body, 140),
    jsonb_build_object('url', '/trainer/chat/' || new.sender_id)
  );
  return new;
end;
$$;

create or replace function public.notify_new_group_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sender text;
  v_group  text;
  v_member uuid;
begin
  select name into v_sender from public.profiles where id = new.sender_id;
  select name into v_group  from public.groups   where id = new.group_id;

  for v_member in
    select m.user_id from public.group_members m
     where m.group_id = new.group_id and m.user_id <> new.sender_id
       and not public.has_blocked(m.user_id, new.sender_id)
       and not public.is_muted(m.user_id, new.sender_id, new.group_id)
  loop
    perform public.send_expo_push(
      v_member,
      'groupMessages',
      coalesce(nullif(trim(v_group), ''), 'Group'),
      coalesce(nullif(trim(v_sender), ''), 'Someone') || ': ' || left(new.body, 120),
      jsonb_build_object('url', '/trainer/group/' || new.group_id || '/chat')
    );
  end loop;
  return new;
end;
$$;

create or replace function public.notify_shared_program()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name  text;
  v_actor uuid;
  v_body  text;
begin
  if tg_op = 'INSERT' then
    if public.has_blocked(new.recipient_id, new.sender_id)
       or public.is_muted(new.recipient_id, new.sender_id, new.group_id) then
      return new;
    end if;
    select name into v_name from public.profiles where id = new.sender_id;
    perform public.send_expo_push(
      new.recipient_id,
      case when new.group_id is null then 'programShared' else 'groupPrograms' end,
      coalesce(nullif(trim(v_name), ''), 'Someone'),
      case when new.kind = 'review'
        then 'Sent you "' || new.program_name || '" to review.'
        else 'Sent you a program: "' || new.program_name || '".'
      end,
      jsonb_build_object('url', '/trainer-hub', 'share', new.id, 'kind', new.kind, 'event', 'sent', 'group', new.group_id)
    );
  elsif tg_op = 'UPDATE' and new.returned_at is not null
        and new.returned_at is distinct from old.returned_at then
    -- The trainer acting, when there is one (return_shared_review runs as the
    -- caller's request); the row's recipient otherwise.
    v_actor := coalesce(auth.uid(), new.recipient_id);
    if public.has_blocked(new.sender_id, v_actor)
       or public.is_muted(new.sender_id, v_actor, new.group_id) then
      return new;
    end if;
    v_body := case
      when old.returned_at is null and old.draft_snapshot is null and old.returned_snapshot is null
        then 'Reviewed "' || new.program_name || '" with no changes.'
      when old.returned_at is null
        then 'Returned "' || new.program_name || '" with their changes.'
      when old.draft_snapshot is not null
        then 'Sent an update to "' || new.program_name || '".'
      when new.trainer_comments is not null
        then 'Left a comment on "' || new.program_name || '".'
    end;
    if v_body is null then
      return new;
    end if;
    select name into v_name from public.profiles where id = v_actor;
    perform public.send_expo_push(
      new.sender_id,
      case when new.group_id is null then 'programShared' else 'groupPrograms' end,
      coalesce(nullif(trim(v_name), ''), 'Your trainer'),
      v_body,
      jsonb_build_object('url', '/trainer-hub', 'share', new.id, 'kind', new.kind, 'event', 'returned', 'group', new.group_id)
    );
  end if;
  return new;
end;
$$;
