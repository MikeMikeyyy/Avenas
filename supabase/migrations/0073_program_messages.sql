-- 0073: Sending a program in a chat (user request, 2026-12-02). The chat's +
-- opens Program: a trainer sends one of their programs to their client (or,
-- in a group's chat, the group's owner or trainers send it to the group), and
-- a client sends one to their trainer for review. What goes is a program send
-- like any other, a shared_programs row for each person, on their Programs
-- page (a group's on the group's Programs page), with a message in the chat
-- that carries it as a card, where whoever it was sent to can accept it or
-- turn it down.
--
--   messages.attachment / group_messages.attachment
--        What a message carries beside its words: here a program,
--        { "kind": "program", "mode": "share" | "review", "programId",
--          "sentKey", "name", "weeks", "days", "cycleDays", "note"? }, the
--        send it belongs to by its sender's program id and sent key (as a
--        send is batched everywhere, programId|sent_key). The body stays
--        words anyone can read ('Sent a program: "PPL"', and the note under
--        it), so a build from before this shows a line of text, and the push
--        says it. A trigger checks a program is one its sender sent in that
--        conversation.
--   send_program_message()
--        The send and its message in one go, so nobody gets the program
--        without its message or the message without its program. SECURITY
--        INVOKER: the caller's own rights decide both inserts, exactly as if
--        each went through the API (the sends' rules, 0013 / 0022 / 0026 /
--        0028 / 0064, and the messages', 0011 / 0016; a chat adds none).
--        The program's own push stays quiet for it (avenas.program_in_chat,
--        set for the inserts and cleared after), and the message's push,
--        which already names its sender, says which program: one
--        notification, never two (user decision).
--
-- A program sent from anywhere else sends no message, as before. Deleting the
-- message for everyone (0031's functions, again below) takes its card with
-- its words; the program stays sent, on the Programs pages it went to.
--
-- Apply after 0072. Idempotent and non-destructive: one column on each
-- message table, empty on every message there is. Builds from before it keep
-- working, and read a program sent in a chat as its line of text.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) The column
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.messages       add column if not exists attachment jsonb;
alter table public.group_messages add column if not exists attachment jsonb;

comment on column public.messages.attachment is
  'What the message carries beside its words: a program sent with it (0073). Null for words alone.';
comment on column public.group_messages.attachment is
  'What the message carries beside its words: a program sent with it (0073). Null for words alone.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) What a message may carry
--
--    An object, small, of a kind this app sends. A program must be one its
--    sender sent in this conversation: one to one, to this person and under
--    no group; in a group, under this group. send_program_message() makes
--    the send first, so its own message always passes. Security definer, to
--    look at the sends whoever the sender may read.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.check_message_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
  raise exception 'attachment: not one this app sends';
end;
$$;

create or replace function public.check_group_message_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
  raise exception 'attachment: not one this app sends';
end;
$$;

drop trigger if exists messages_attachment_check on public.messages;
create trigger messages_attachment_check
  before insert or update of attachment on public.messages
  for each row execute function public.check_message_attachment();

drop trigger if exists group_messages_attachment_check on public.group_messages;
create trigger group_messages_attachment_check
  before insert or update of attachment on public.group_messages
  for each row execute function public.check_group_message_attachment();

-- The triggers' alone.
revoke all on function public.check_message_attachment() from public, anon, authenticated;
revoke all on function public.check_group_message_attachment() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Sending a program with its message
--
--    p_peer for a chat with one person, p_group for a group's, never both.
--    p_shares: the send's rows as the app builds them (lib/shares.ts
--    insertShareRows' columns), each to someone else. Answers the message as
--    stored and each share's id, recipient, group and sent key.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.send_program_message(
  p_peer       uuid,
  p_group      uuid,
  p_shares     jsonb,
  p_body       text,
  p_attachment jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_shares  jsonb;
  v_message jsonb;
begin
  if v_uid is null then
    raise exception 'send_program_message: not authenticated';
  end if;
  if (p_peer is null) = (p_group is null) then
    raise exception 'send_program_message: one person or one group';
  end if;
  if jsonb_typeof(p_shares) is distinct from 'array' or jsonb_array_length(p_shares) = 0 then
    raise exception 'send_program_message: nothing to send';
  end if;
  if p_attachment->>'kind' is distinct from 'program' then
    raise exception 'send_program_message: not a program';
  end if;

  -- The program's own push stays quiet for these rows: the message's says it.
  perform set_config('avenas.program_in_chat', 'on', true);
  with sent as (
    insert into public.shared_programs (sender_id, recipient_id, kind, sender_program_id, program_name, snapshot, sent_key, group_id)
    select v_uid,
           (s->>'recipient_id')::uuid,
           s->>'kind',
           s->>'sender_program_id',
           s->>'program_name',
           s->'snapshot',
           s->>'sent_key',
           p_group
      from jsonb_array_elements(p_shares) s
    returning id, recipient_id, group_id, sent_key
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', sent.id, 'recipient_id', sent.recipient_id, 'group_id', sent.group_id, 'sent_key', sent.sent_key)), '[]'::jsonb)
    into v_shares
    from sent;
  perform set_config('avenas.program_in_chat', 'off', true);

  if p_group is null then
    insert into public.messages as m (sender_id, recipient_id, body, attachment)
    values (v_uid, p_peer, p_body, p_attachment)
    returning to_jsonb(m.*) into v_message;
  else
    insert into public.group_messages as g (group_id, sender_id, body, attachment)
    values (p_group, v_uid, p_body, p_attachment)
    returning to_jsonb(g.*) into v_message;
  end if;

  return jsonb_build_object('message', v_message, 'shares', v_shares);
end;
$$;
-- The app calls it signed in; nobody signed out does (Supabase grants every
-- new function to anon, CLAUDE.md).
revoke all on function public.send_program_message(uuid, uuid, jsonb, text, jsonb) from public, anon;
grant execute on function public.send_program_message(uuid, uuid, jsonb, text, jsonb) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) The program's push, quiet for a send in a chat
--
--    0068's notify_shared_program as it was, with that one check on a new
--    row. Sending a review back (the UPDATE half) is untouched.
-- ─────────────────────────────────────────────────────────────────────────────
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
    -- Sent in a chat: its message's push says it (send_program_message).
    if coalesce(current_setting('avenas.program_in_chat', true), '') = 'on' then
      return new;
    end if;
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

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) Deleting your own message takes its card too
--
--    0072's two functions, as they were, with what it carries emptied
--    alongside its words and reactions.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.delete_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'delete_message: not authenticated';
  end if;

  update public.messages
     set body = '', deleted_at = coalesce(deleted_at, now()), reactions = '{}'::jsonb, attachment = null
   where id = p_message_id
     and sender_id = v_uid;

  if not found then
    raise exception 'delete_message: not your message';
  end if;
end;
$$;
revoke all on function public.delete_message(uuid) from public, anon;
grant execute on function public.delete_message(uuid) to authenticated;

create or replace function public.delete_group_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'delete_group_message: not authenticated';
  end if;

  update public.group_messages
     set body = '', deleted_at = coalesce(deleted_at, now()), reactions = '{}'::jsonb, attachment = null
   where id = p_message_id
     and sender_id = v_uid;

  if not found then
    raise exception 'delete_group_message: not your message';
  end if;
end;
$$;
revoke all on function public.delete_group_message(uuid) from public, anon;
grant execute on function public.delete_group_message(uuid) to authenticated;
