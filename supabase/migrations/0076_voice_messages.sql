-- 0076: Voice messages (user request and picks, 2026-12-03). The mic beside
-- a chat's text box records a voice message, up to a minute, played back and
-- then sent or deleted (it used to type what you said). In a chat with one
-- person, a group's, and New message (one to each person picked, in each of
-- their conversations).
--
--   chat-media            takes the recording too: an AAC file in an MPEG-4
--                         box (.m4a, `audio/mp4`; `audio/x-m4a` as some
--                         phones name it), in the same private folders,
--                         written, read and removed as a photo is (0074).
--   messages.attachment   { "kind": "voice", "path", "durationMs" }, its file
--                         in that conversation's folder and the sender's own,
--                         as a photo's (0074's check, again below, taking it).
--                         The body says "Sent a voice message": what a build
--                         from before this shows, and the one notification.
--
-- Apply after 0075. Idempotent and non-destructive: the bucket's types
-- widened, and the attachment checks taking one more kind.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) The bucket takes the recording
-- ─────────────────────────────────────────────────────────────────────────────
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'video/mp4', 'video/quicktime', 'audio/mp4', 'audio/x-m4a']
 where id = 'chat-media';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) What a message may carry, a voice message too
--
--    0074's checks, with "voice" beside a photo and a video: its file in this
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
  if new.attachment->>'kind' in ('image', 'video', 'voice') then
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
  if new.attachment->>'kind' in ('image', 'video', 'voice') then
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

-- The triggers' alone (create or replace keeps 0073's grants; said again).
revoke all on function public.check_message_attachment() from public, anon, authenticated;
revoke all on function public.check_group_message_attachment() from public, anon, authenticated;
