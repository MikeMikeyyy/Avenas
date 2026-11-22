-- 0064: what the security audit of 2026-11-20 found open through the API,
-- closed (user decisions, the same day). Every hole below was reproduced
-- against these migrations in PGlite first; scripts/verify-db.ts section 14
-- keeps each one shut.
--
--   1. send_expo_push (0012) was never revoked from the API roles. It runs as
--      the database's owner, so anyone holding the app's public key could send
--      any notification, with any title, words and in-app link, to any account,
--      even one with notifications off in the app (a made-up category counts
--      as on). It's the push triggers' alone now; they run as the owner too, so
--      every notification the app sends still goes.
--   2. has_blocked (0040) answered "has X blocked Y?" for anyone, when 0040
--      promised the person blocked never finds out. The group helpers
--      (is_group_member, group_owner, coaches_group, can_coach_in_group,
--      can_view_training) answered without signing in. Row Level Security
--      calls those as the caller, so a signed-in account keeps them.
--   3. Storage. A public bucket serves a file by its link without asking any
--      policy, so the "public read" policies (0005, 0030, 0038) only ever added
--      LISTING: every account's folder, so every user id and group id with a
--      photo. Through the API an account now sees its own files (an upsert and
--      the account-deletion sweep need that); everyone still sees everyone's
--      by its link, as before.
--   4. The photo buckets took any file of any size: free public hosting on
--      this project. Now photos only, of a photo's size (the app uploads a
--      framed 640px JPEG, lib/photoPicker.ts AVATAR_PHOTO). Files already
--      there aren't touched.
--   5. Someone you've blocked could still send you a connection request, by
--      code or from a group you're both in. It's answered as sent, so the
--      block stays silent, and nothing is sent.
--   6. A program or review could be filed under any group's id, and showed on
--      that group's lists. Only someone in the group may now.
--   7. account_type was the owner's to write, and it decides who reads whose
--      training (can_view_training, 0032): a gym user connected to another gym
--      user could make themselves a "trainer" with one direct write and read
--      the other's workouts and journal, and nobody was told. Once an account
--      has a connection, its type changes only through change_account_type; a
--      direct write keeps the old type quietly rather than failing, so an
--      older app's profile save or launch check never errors. Profiles also
--      stop being insertable or deletable through the API (the app never did
--      either; a row comes from handle_new_user and goes with the account), or
--      deleting and re-making your own row would get round it.
--   8. Switching to a trainer account (change_account_type) used to make every
--      gym user you were connected with your client, able to be read, with a
--      note after the fact. Each of those connections now becomes your
--      request, theirs to accept on the Connect screen like any trainer's
--      (user decision: "B2"). Until they do, their training stays theirs and
--      the chat waits; its messages are kept either way. Connections already
--      made aren't touched.
--
-- No existing row changes and no file is touched. Nothing here needs a new
-- app build: it holds for every version in people's hands.
--
-- Apply with `supabase db push` or paste into the SQL editor. Idempotent.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) Notifications are sent by the triggers alone
-- ─────────────────────────────────────────────────────────────────────────────
revoke all on function public.send_expo_push(uuid, text, text, text, jsonb) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) Who blocked whom is the triggers' and functions' alone; the group
--    helpers are for signed-in callers
-- ─────────────────────────────────────────────────────────────────────────────
revoke all on function public.has_blocked(uuid, uuid) from public, anon, authenticated;

revoke all on function public.is_group_member(uuid, uuid) from public, anon;
revoke all on function public.group_owner(uuid) from public, anon;
revoke all on function public.coaches_group(uuid, uuid) from public, anon;
revoke all on function public.can_coach_in_group(uuid, uuid) from public, anon;
revoke all on function public.can_view_training(uuid) from public, anon;
grant execute on function public.is_group_member(uuid, uuid) to authenticated;
grant execute on function public.group_owner(uuid) to authenticated;
grant execute on function public.coaches_group(uuid, uuid) to authenticated;
grant execute on function public.can_coach_in_group(uuid, uuid) to authenticated;
grant execute on function public.can_view_training(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Storage: through the API, your own files; everyone's by their link
-- ─────────────────────────────────────────────────────────────────────────────
drop policy if exists "avatars_public_read" on storage.objects;
drop policy if exists "avatars_owner_read" on storage.objects;
create policy "avatars_owner_read" on storage.objects
  for select to authenticated using (
    bucket_id = 'avatars' and (storage.foldername(objects.name))[1] = (select auth.uid())::text
  );

drop policy if exists "exercise_media_public_read" on storage.objects;
drop policy if exists "exercise_media_owner_read" on storage.objects;
create policy "exercise_media_owner_read" on storage.objects
  for select to authenticated using (
    bucket_id = 'exercise-media' and (storage.foldername(objects.name))[1] = (select auth.uid())::text
  );

-- The group's owner, as for writing (0045: `objects.name`, never a bare
-- `name`, which inside `from public.groups` is the group's).
drop policy if exists "group_avatars_public_read" on storage.objects;
drop policy if exists "group_avatars_owner_read" on storage.objects;
create policy "group_avatars_owner_read" on storage.objects
  for select to authenticated using (
    bucket_id = 'group-avatars'
    and exists (
      select 1 from public.groups g
      where g.id::text = (storage.foldername(objects.name))[1]
        and g.owner_id = (select auth.uid())
    )
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) The photo buckets take photos
-- ─────────────────────────────────────────────────────────────────────────────
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/heic', 'image/webp'],
       file_size_limit = 5242880
 where id in ('avatars', 'group-avatars');

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) A block holds against new requests
--
--    request_connection is 0050's, request_group_connection 0063's, each with
--    the one check added.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.request_connection(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid            uuid := auth.uid();
  v_target         uuid;
  v_recent_count   integer;
  v_max_per_minute constant integer := 10;
begin
  if v_uid is null then
    raise exception 'request_connection: not authenticated';
  end if;

  -- Prune this caller's stale attempts, count what's left, record this one.
  delete from public.connection_request_attempts
    where user_id = v_uid and attempted_at < now() - interval '1 minute';

  select count(*) into v_recent_count
    from public.connection_request_attempts
    where user_id = v_uid;

  if v_recent_count >= v_max_per_minute then
    raise exception 'rate limit: too many connection requests, try again in a minute';
  end if;

  insert into public.connection_request_attempts (user_id) values (v_uid);

  select id into v_target from public.profiles where connect_code = upper(trim(p_code));
  if v_target is null then return 'not_found'; end if;
  if v_target = v_uid then return 'self'; end if;

  -- They've blocked me: answered as sent, and nothing is.
  if public.has_blocked(v_target, v_uid) then return 'requested'; end if;

  if exists (
    select 1 from public.connections
    where status = 'accepted'
      and ((requester_id = v_uid and addressee_id = v_target)
        or (requester_id = v_target and addressee_id = v_uid))
  ) then
    return 'already';
  end if;

  -- They already requested me → accept their pending request instead.
  update public.connections
    set status = 'accepted', responded_at = now()
    where requester_id = v_target and addressee_id = v_uid and status = 'pending';
  if found then return 'connected'; end if;

  -- Create (or revive a declined) request from me to them.
  insert into public.connections (requester_id, addressee_id, status)
    values (v_uid, v_target, 'pending')
    on conflict (requester_id, addressee_id)
    do update set status = 'pending', created_at = now(), responded_at = null;

  return 'requested';
end;
$$;
grant execute on function public.request_connection(text) to authenticated;

create or replace function public.request_group_connection(p_group uuid, p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid            uuid := auth.uid();
  v_recent_count   integer;
  v_max_per_minute constant integer := 10;
  v_mine           text;
  v_theirs         text;
begin
  if v_uid is null then
    raise exception 'request_group_connection: not authenticated';
  end if;

  -- request_connection's limit (0050), in the same count.
  delete from public.connection_request_attempts
    where user_id = v_uid and attempted_at < now() - interval '1 minute';
  select count(*) into v_recent_count
    from public.connection_request_attempts
    where user_id = v_uid;
  if v_recent_count >= v_max_per_minute then
    raise exception 'rate limit: too many connection requests, try again in a minute';
  end if;
  insert into public.connection_request_attempts (user_id) values (v_uid);

  if p_user is null or p_user = v_uid then
    return 'self';
  end if;

  -- Both joined: is_group_member is an accepted membership (0027).
  if not (public.is_group_member(p_group, v_uid) and public.is_group_member(p_group, p_user)) then
    return 'not_member';
  end if;

  select p.account_type into v_mine from public.profiles p where p.id = v_uid;
  select p.account_type into v_theirs from public.profiles p where p.id = p_user;
  if v_mine is distinct from 'pt' and v_theirs is distinct from 'pt' then
    return 'not_allowed';
  end if;

  -- They've blocked me: answered as sent, and nothing is.
  if public.has_blocked(p_user, v_uid) then
    return 'requested';
  end if;

  if exists (
    select 1 from public.connections c
     where c.status = 'accepted'
       and ((c.requester_id = v_uid and c.addressee_id = p_user)
         or (c.requester_id = p_user and c.addressee_id = v_uid))
  ) then
    return 'already';
  end if;

  -- They asked me: this is my yes.
  update public.connections c
     set status = 'accepted', responded_at = now()
   where c.requester_id = p_user and c.addressee_id = v_uid and c.status = 'pending';
  if found then
    return 'connected';
  end if;

  -- Mine is already with them, waiting or declined. A declined one isn't sent
  -- again from here; it's theirs to ask now.
  if exists (
    select 1 from public.connections c
     where c.requester_id = v_uid and c.addressee_id = p_user
  ) then
    return 'requested';
  end if;

  insert into public.connections (requester_id, addressee_id, status)
  values (v_uid, p_user, 'pending');
  return 'requested';
end;
$$;
grant execute on function public.request_group_connection(uuid, uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6) Only someone in a group files a program or review under it
--
--    The guard as 0055 left it, with that one check on a new row: a group's
--    coach sending to it, or a member asking it for a review, is in it.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.guard_shared_program_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid     uuid;
  v_old     jsonb;
  v_new     jsonb;
  v_allowed text[] := '{}';
  v_col     text;
begin
  -- Only callers through the API are limited. The security-definer functions
  -- and the database's own foreign-key actions and the service role all run
  -- as someone else, and are trusted to have checked.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  v_uid := auth.uid();

  if tg_op = 'INSERT' then
    if new.accepted_at is not null or new.deleted_by_recipient_at is not null
       or new.returned_at is not null or new.returned_snapshot is not null
       or new.draft_snapshot is not null or new.completed_at is not null
       or new.archived_at is not null or new.trainer_comments is not null
       or new.last_edited_at is not null or new.removal_note is not null then
      raise exception 'shared_programs: a new program can''t start accepted, archived or sent back'
        using errcode = '42501';
    end if;
    if new.group_id is not null
       and not (public.is_group_member(new.group_id, v_uid) or public.coaches_group(v_uid, new.group_id)) then
      raise exception 'shared_programs: only someone in a group can file a program under it'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if old.kind = 'share' then
    if v_uid = old.recipient_id then
      v_allowed := v_allowed || array['accepted_at', 'deleted_by_recipient_at'];
    end if;
    if v_uid = old.sender_id then
      v_allowed := v_allowed || array['snapshot', 'program_name', 'last_edited_at'];
      -- Send Update re-opens Accept for everyone; a sender can't accept for them.
      if new.accepted_at is null then
        v_allowed := v_allowed || array['accepted_at'];
      end if;
      -- ...and re-offers it to anyone who turned the version before down: only
      -- to clear it, and only with the update.
      if new.deleted_by_recipient_at is null and new.last_edited_at is distinct from old.last_edited_at then
        v_allowed := v_allowed || array['deleted_by_recipient_at'];
      end if;
    end if;
  elsif old.kind = 'review' then
    if v_uid = old.sender_id then
      v_allowed := v_allowed || array['accepted_at'];
    end if;
    if (old.group_id is null and v_uid = old.recipient_id)
       or (old.group_id is not null and public.coaches_group(v_uid, old.group_id)) then
      v_allowed := v_allowed || array['draft_snapshot', 'program_name', 'last_edited_at'];
      if old.group_id is null then
        v_allowed := v_allowed || array['deleted_by_recipient_at'];
      end if;
    end if;
  end if;

  v_old := to_jsonb(old);
  v_new := to_jsonb(new);
  for v_col in select jsonb_object_keys(v_new) loop
    if (v_new -> v_col) is distinct from (v_old -> v_col) and not (v_col = any(v_allowed)) then
      raise exception 'shared_programs: % can''t be changed here', v_col
        using errcode = '42501';
    end if;
  end loop;
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7) Account type: through change_account_type once connected
-- ─────────────────────────────────────────────────────────────────────────────
-- Read and updated by their owner, as before; a row is made by
-- handle_new_user and goes with the account.
drop policy if exists profiles_self on public.profiles;
drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using ((select auth.uid()) = id);
create policy profiles_update_own on public.profiles
  for update using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create or replace function public.guard_account_type()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Only callers through the API: change_account_type is security definer,
  -- and runs as the table's owner.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  -- With nobody connected (onboarding, before anyone's met) the type is
  -- anyone's own business. After that it decides who reads whose training,
  -- so it moves only with everything change_account_type does. Kept quietly
  -- rather than refused: an older app writes it beside other fields (its
  -- profile save, its launch check), which mustn't fail with it.
  if new.account_type is distinct from old.account_type
     and exists (
       select 1 from public.connections c
        where c.status = 'accepted'
          and (c.requester_id = old.id or c.addressee_id = old.id)
     ) then
    new.account_type := old.account_type;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_account_type on public.profiles;
create trigger profiles_guard_account_type
  before update of account_type on public.profiles
  for each row execute function public.guard_account_type();

-- ─────────────────────────────────────────────────────────────────────────────
-- 8) The switch (0063's), a new trainer asking their gym-user connections
--
--    Unchanged but for the gym user branch of Gym User → Trainer.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.change_account_type(p_account_type text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_old       text;
  v_name      text;
  r           record;
  v_role      text;
  v_kind      text;
  v_withdrawn integer;
  v_inserted  integer;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if p_account_type is null or p_account_type not in ('pt', 'user') then
    raise exception 'unknown account type';
  end if;

  select p.account_type, p.name into v_old, v_name
    from public.profiles p where p.id = v_uid
    for update;
  if not found then
    raise exception 'no profile';
  end if;

  update public.profiles set account_type = p_account_type where id = v_uid;
  if v_old = p_account_type then
    return;
  end if;

  -- My own notes were about the account I'm leaving.
  delete from public.connection_notices n where n.user_id = v_uid;

  if v_old = 'pt' then
    -- ── Trainer → Gym User ──────────────────────────────────────────────────
    delete from public.groups g where g.owner_id = v_uid;
    -- Nor is it a trainer in anyone else's: only a trainer account can be one
    -- (0063). What it sent those groups stays.
    update public.group_members m set role = 'member'
     where m.user_id = v_uid and m.role = 'trainer';
    delete from public.shared_programs s where s.sender_id = v_uid and s.kind = 'share';
    -- A gym account files nothing: its trainers are simply the trainer
    -- accounts it's connected with.
    delete from public.connection_roles cr where cr.owner_id = v_uid;

    for r in
      select c.id as connection_id, o.id as other_id, o.account_type as other_type
        from public.connections c
        join public.profiles o
          on o.id = case when c.requester_id = v_uid then c.addressee_id else c.requester_id end
       where (c.requester_id = v_uid or c.addressee_id = v_uid)
         and c.status = 'accepted'
    loop
      -- Reviews they asked me for that never came back: nobody can answer
      -- them now.
      with gone as (
        delete from public.shared_programs s
         where s.recipient_id = v_uid and s.sender_id = r.other_id
           and s.kind = 'review' and s.group_id is null and s.returned_at is null
        returning 1
      )
      select count(*)::integer into v_withdrawn from gone;

      v_kind := null;
      if r.other_type = 'pt' then
        select cr.role into v_role
          from public.connection_roles cr
         where cr.owner_id = r.other_id and cr.other_id = v_uid;
        if v_role = 'client' then
          -- I was only their client, which a gym account can still be.
          if v_withdrawn > 0 then v_kind := 'ex_trainer_client'; end if;
        elsif v_role = 'both' then
          update public.connection_roles cr set role = 'client', updated_at = now()
           where cr.owner_id = r.other_id and cr.other_id = v_uid;
          v_kind := 'ex_trainer_client';
        else
          -- Their trainer only (or never decided, which read as trainer): out
          -- of My Trainers, and not into My Clients until they say so. A
          -- 'trainer' row on a gym account is exactly that pending state.
          insert into public.connection_roles (owner_id, other_id, role)
          values (r.other_id, v_uid, 'trainer')
          on conflict (owner_id, other_id) do update set role = 'trainer', updated_at = now();
          v_kind := 'ex_trainer_choose';
        end if;
      else
        delete from public.connections c where c.id = r.connection_id;
        v_kind := 'ex_trainer_gone';
      end if;

      if v_kind is not null then
        insert into public.connection_notices (user_id, other_id, kind, other_name, withdrawn_reviews)
        values (r.other_id, v_uid, v_kind, v_name, v_withdrawn)
        on conflict (user_id, other_id) do update
          set kind = excluded.kind, other_name = excluded.other_name,
              withdrawn_reviews = excluded.withdrawn_reviews, created_at = now();
      end if;
    end loop;

    -- Anything still waiting on me, from someone I'm no longer connected to:
    -- deleting my groups above turned their group reviews into reviews
    -- addressed to me alone (0026 nulls a deleted group's rows).
    delete from public.shared_programs s
     where s.recipient_id = v_uid and s.kind = 'review' and s.returned_at is null;

  else
    -- ── Gym User → Trainer ──────────────────────────────────────────────────
    for r in
      select c.id as connection_id, o.id as other_id, o.account_type as other_type
        from public.connections c
        join public.profiles o
          on o.id = case when c.requester_id = v_uid then c.addressee_id else c.requester_id end
       where (c.requester_id = v_uid or c.addressee_id = v_uid)
         and c.status = 'accepted'
    loop
      v_kind := null;
      if r.other_type = 'pt' then
        -- They were coaching me: they're still my trainer.
        insert into public.connection_roles (owner_id, other_id, role)
        values (v_uid, r.other_id, 'trainer')
        on conflict (owner_id, other_id) do nothing;
        -- And I'm still their client, rather than moving to their My Trainers.
        insert into public.connection_roles (owner_id, other_id, role)
        values (r.other_id, v_uid, 'client')
        on conflict (owner_id, other_id) do nothing;
        get diagnostics v_inserted = row_count;
        select cr.role into v_role
          from public.connection_roles cr
         where cr.owner_id = r.other_id and cr.other_id = v_uid;
        if v_inserted > 0 or v_role = 'client' then
          v_kind := 'new_trainer_client';
        else
          -- Filed as their trainer already (I was one before): I'm simply back,
          -- and any note about my leaving is out of date.
          delete from public.connection_notices n
           where n.user_id = r.other_id and n.other_id = v_uid;
        end if;
      else
        -- A gym user who connected with me as a gym user never agreed to a
        -- trainer reading their training (0032): the connection becomes my
        -- request, theirs to accept on the Connect screen like any trainer's
        -- (0064). The request tells them; the chat waits on their answer, its
        -- messages kept either way.
        delete from public.connections c where c.id = r.connection_id;
        insert into public.connections (requester_id, addressee_id, status)
        values (v_uid, r.other_id, 'pending')
        on conflict (requester_id, addressee_id)
        do update set status = 'pending', created_at = now(), responded_at = null;
      end if;

      if v_kind is not null then
        insert into public.connection_notices (user_id, other_id, kind, other_name, withdrawn_reviews)
        values (r.other_id, v_uid, v_kind, v_name, 0)
        on conflict (user_id, other_id) do update
          set kind = excluded.kind, other_name = excluded.other_name,
              withdrawn_reviews = 0, created_at = now();
      end if;
    end loop;
  end if;
end;
$$;

grant execute on function public.change_account_type(text) to authenticated;

notify pgrst, 'reload schema';
