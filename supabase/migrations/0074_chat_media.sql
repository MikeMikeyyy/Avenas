-- 0074: Photos and videos in a chat (user request, 2026-12-02). The chat's +
-- opens Send a Photo or Video: one from the phone's library, looked at and
-- sent with a tap on Send, as Instagram's (user decision), with a message
-- under it if you like. In the chat it's the photo, or the video's first
-- frame, and a tap opens it full screen.
--
--   chat-media            a PRIVATE bucket: never a public link. A file is
--                         read through a short-lived signed link, which only
--                         someone in its conversation can make (the read
--                         policy below), so a link passed on stops working,
--                         and a member who leaves a group stops seeing its
--                         photos.
--   Its folders           one per conversation and sender:
--                           dm/<the two ids, sorted, joined by _>/<sender>/…
--                           group/<group id>/<sender>/…
--                         Written by the sender alone, into their own folder,
--                         while still connected (one to one) or a joined
--                         member (in a group); read by either of the two, or
--                         anyone in the group; removed by its sender (deleting
--                         the message for everyone takes the file, done by the
--                         app as it deletes), or by the group's owner (their
--                         moderation delete of a reported message).
--   messages.attachment   { "kind": "image" | "video", "path", "thumb"? (a
--                         video's first frame, a JPEG beside it), "width",
--                         "height", "durationMs"?, "note"? }, its files in
--                         that conversation's folder and the sender's own
--                         (0073's check, again below, now taking these too).
--                         The body says it in words ("Sent a photo", and the
--                         note under it): what a build from before this shows,
--                         and what the one notification says.
--   my_chat_media()       every file of this account's, for deleting the
--                         account (the auth cascade never reaches Storage).
--
-- Apply after 0073. Idempotent and non-destructive: a new bucket and its
-- policies, and the attachment check taking two new kinds.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) The bucket
-- ─────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-media', 'chat-media', false, 52428800,
  array['image/jpeg', 'video/mp4', 'video/quicktime']
)
on conflict (id) do nothing;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) Who may write and read which folder
--
--    A file's folders are [dm|group, conversation, sender]. Writing: into my
--    own sender folder, of a conversation I'm in now (connected, one to one,
--    the pair in its sorted order; a joined member, in a group). Reading: any
--    file of a conversation I'm in (one to one, either of the two). Security
--    definer for the group check (is_group_member) and the connection's; a
--    name that isn't one of these is never either.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.chat_media_folder_ok(p_name text, p_write boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_parts text[] := storage.foldername(p_name);
  v_pair  text[];
begin
  if v_uid is null or coalesce(array_length(v_parts, 1), 0) <> 3 then
    return false;
  end if;
  if p_write and v_parts[3] <> v_uid::text then
    return false;
  end if;
  if v_parts[1] = 'dm' then
    v_pair := string_to_array(v_parts[2], '_');
    if coalesce(array_length(v_pair, 1), 0) <> 2 or v_pair[1] >= v_pair[2]
       or not (v_uid::text = any(v_pair))
       or not (v_parts[3] = any(v_pair)) then
      return false;
    end if;
    if p_write then
      return exists (
        select 1 from public.connections c
         where c.status = 'accepted'
           and ((c.requester_id::text = v_pair[1] and c.addressee_id::text = v_pair[2])
             or (c.requester_id::text = v_pair[2] and c.addressee_id::text = v_pair[1]))
      );
    end if;
    return true;
  elsif v_parts[1] = 'group' then
    return public.is_group_member(v_parts[2]::uuid, v_uid);
  end if;
  return false;
exception when others then
  -- A folder that isn't an id where one belongs.
  return false;
end;
$$;
-- The policies below call it as the signed-in caller; nobody signed out does.
revoke all on function public.chat_media_folder_ok(text, boolean) from public, anon;
grant execute on function public.chat_media_folder_ok(text, boolean) to authenticated;

-- The owner of the group a file is filed under, or null for a name that
-- isn't a group's. For the delete policy: the group's owner takes a reported
-- message's file out with it.
create or replace function public.chat_media_group_owner(p_name text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return public.group_owner(((storage.foldername(p_name))[2])::uuid);
exception when others then
  return null;
end;
$$;
revoke all on function public.chat_media_group_owner(text) from public, anon;
grant execute on function public.chat_media_group_owner(text) to authenticated;

drop policy if exists "chat_media_insert" on storage.objects;
create policy "chat_media_insert" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'chat-media' and public.chat_media_folder_ok(name, true)
  );

drop policy if exists "chat_media_read" on storage.objects;
create policy "chat_media_read" on storage.objects
  for select to authenticated using (
    bucket_id = 'chat-media' and public.chat_media_folder_ok(name, false)
  );

drop policy if exists "chat_media_delete" on storage.objects;
create policy "chat_media_delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'chat-media'
    and (
      (storage.foldername(name))[3] = (select auth.uid())::text
      or (
        (storage.foldername(name))[1] = 'group'
        and public.chat_media_group_owner(name) = (select auth.uid())
      )
    )
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) What a message may carry, photos and videos too
--
--    0073's checks, with a photo or video taken when its files are in this
--    conversation's folder and its sender's own.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.check_message_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder text;
begin
  if new.attachment is null then
    return new;
  end if;
  if jsonb_typeof(new.attachment) <> 'object' or octet_length(new.attachment::text) > 4000 then
    raise exception 'attachment: not one this app sends';
  end if;
  if new.attachment->>'kind' = 'program' then
    if not exists (
      select 1 from public.shared_programs s
       where s.sender_id = new.sender_id
         and s.recipient_id = new.recipient_id
         and s.group_id is null
         and s.sent_key = new.attachment->>'sentKey'
         and s.sender_program_id = new.attachment->>'programId'
    ) then
      raise exception 'attachment: not a program sent in this conversation';
    end if;
    return new;
  end if;
  if new.attachment->>'kind' in ('image', 'video') then
    v_folder := 'dm/' || least(new.sender_id::text, new.recipient_id::text) || '_'
             || greatest(new.sender_id::text, new.recipient_id::text) || '/' || new.sender_id::text || '/';
    if left(coalesce(new.attachment->>'path', ''), length(v_folder)) <> v_folder
       or length(new.attachment->>'path') = length(v_folder)
       or (new.attachment->>'kind' = 'video'
           and left(coalesce(new.attachment->>'thumb', ''), length(v_folder)) <> v_folder) then
      raise exception 'attachment: not a file sent in this conversation';
    end if;
    return new;
  end if;
  raise exception 'attachment: not one this app sends';
end;
$$;

create or replace function public.check_group_message_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder text;
begin
  if new.attachment is null then
    return new;
  end if;
  if jsonb_typeof(new.attachment) <> 'object' or octet_length(new.attachment::text) > 4000 then
    raise exception 'attachment: not one this app sends';
  end if;
  if new.attachment->>'kind' = 'program' then
    if not exists (
      select 1 from public.shared_programs s
       where s.sender_id = new.sender_id
         and s.group_id = new.group_id
         and s.sent_key = new.attachment->>'sentKey'
         and s.sender_program_id = new.attachment->>'programId'
    ) then
      raise exception 'attachment: not a program sent in this group';
    end if;
    return new;
  end if;
  if new.attachment->>'kind' in ('image', 'video') then
    v_folder := 'group/' || new.group_id::text || '/' || new.sender_id::text || '/';
    if left(coalesce(new.attachment->>'path', ''), length(v_folder)) <> v_folder
       or length(new.attachment->>'path') = length(v_folder)
       or (new.attachment->>'kind' = 'video'
           and left(coalesce(new.attachment->>'thumb', ''), length(v_folder)) <> v_folder) then
      raise exception 'attachment: not a file sent in this group';
    end if;
    return new;
  end if;
  raise exception 'attachment: not one this app sends';
end;
$$;

-- The triggers' alone (0073's grants hold: create or replace keeps them, and
-- this says so again).
revoke all on function public.check_message_attachment() from public, anon, authenticated;
revoke all on function public.check_group_message_attachment() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) Every file of mine, for deleting my account
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.my_chat_media()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.name from storage.objects o
   where o.bucket_id = 'chat-media'
     and (storage.foldername(o.name))[3] = (select auth.uid())::text
$$;
revoke all on function public.my_chat_media() from public, anon;
grant execute on function public.my_chat_media() to authenticated;
