-- 0072: Holding a chat message (user request, 2026-12-02, after Instagram's):
-- react to it with an emoji, reply to it, copy it, delete it for yourself, and
-- your own for everyone too (0031, as before). In a chat with one person and
-- in a group's chat alike.
--
--   messages.reactions / group_messages.reactions
--        Who reacted with what: { "<user id>": "❤️" }, one each, a new one in
--        place of the last. Written only through react_to_message() and
--        react_to_group_message(), never an UPDATE policy: one that let
--        someone write a message row would let its sender rewrite what they
--        said after it was read (0031). Read with the message, so a thread's
--        one read brings them, and the realtime UPDATE each table already
--        publishes carries them to the other phones live.
--   messages.reply_to / group_messages.reply_to
--        The message this one answers, in the same conversation (a trigger
--        refuses any other), your own included. Set null when that message is
--        removed outright (a group owner's moderation delete), so removed
--        words are never quoted.
--   hidden_messages
--        Delete for you, and a message reported (utils/moderation.ts): each
--        account's own list of the messages it no longer sees, on every phone
--        it's signed in on and after signing out. Read by its owner alone,
--        written only through hide_messages(), which takes only messages the
--        caller can see.
--
-- A reaction notifies the message's author and nobody else (user decision):
-- never the rest of a group, never the one reacting, never across a block or
-- a mute (0040, 0068), under the author's own message switch (coachMessages
-- one to one, groupMessages in a group). Taking a reaction off notifies nobody.
--
-- Deleting your own message (0031's functions, again below) takes its
-- reactions with its words.
--
-- Apply after 0071. Idempotent and non-destructive: two columns on each
-- message table with empty defaults, and one new table. Builds from before it
-- keep working: they ignore the new columns, a reply reads there as a plain
-- message, and a reaction's realtime UPDATE only refreshes their thread.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) The columns
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.messages       add column if not exists reactions jsonb not null default '{}'::jsonb;
alter table public.group_messages add column if not exists reactions jsonb not null default '{}'::jsonb;
alter table public.messages       add column if not exists reply_to uuid;
alter table public.group_messages add column if not exists reply_to uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'messages_reactions_object') then
    alter table public.messages add constraint messages_reactions_object
      check (jsonb_typeof(reactions) = 'object');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'group_messages_reactions_object') then
    alter table public.group_messages add constraint group_messages_reactions_object
      check (jsonb_typeof(reactions) = 'object');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'messages_reply_to_fkey') then
    alter table public.messages add constraint messages_reply_to_fkey
      foreign key (reply_to) references public.messages(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'group_messages_reply_to_fkey') then
    alter table public.group_messages add constraint group_messages_reply_to_fkey
      foreign key (reply_to) references public.group_messages(id) on delete set null;
  end if;
end $$;

-- For the set null when the message replied to goes.
create index if not exists messages_reply_to on public.messages (reply_to) where reply_to is not null;
create index if not exists group_messages_reply_to on public.group_messages (reply_to) where reply_to is not null;

comment on column public.messages.reactions is
  'Who reacted with what: user id → emoji, one each. Written only by react_to_message() (0072).';
comment on column public.group_messages.reactions is
  'Who reacted with what: user id → emoji, one each. Written only by react_to_group_message() (0072).';
comment on column public.messages.reply_to is
  'The message this one answers, in the same conversation (0072). Null when it answers none, or that one was removed.';
comment on column public.group_messages.reply_to is
  'The message this one answers, in the same group (0072). Null when it answers none, or that one was removed.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) A reply answers a message in its own conversation
--
--    Checked as the row goes in, whoever sends it. Security definer so the
--    check sees the message replied to whatever the sender may read, and then
--    asks the one thing that matters: is it in this conversation. A message
--    deleted since (0031) may still be replied to: it can go while the reply
--    is being typed, and the reply's quote then says it was deleted.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.check_message_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reply_to is null then
    return new;
  end if;
  if not exists (
    select 1 from public.messages r
     where r.id = new.reply_to
       and ((r.sender_id = new.sender_id and r.recipient_id = new.recipient_id)
         or (r.sender_id = new.recipient_id and r.recipient_id = new.sender_id))
  ) then
    raise exception 'reply_to: not a message in this conversation';
  end if;
  return new;
end;
$$;

create or replace function public.check_group_message_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reply_to is null then
    return new;
  end if;
  if not exists (
    select 1 from public.group_messages r
     where r.id = new.reply_to and r.group_id = new.group_id
  ) then
    raise exception 'reply_to: not a message in this group';
  end if;
  return new;
end;
$$;

drop trigger if exists messages_reply_check on public.messages;
create trigger messages_reply_check
  before insert or update of reply_to on public.messages
  for each row execute function public.check_message_reply();

drop trigger if exists group_messages_reply_check on public.group_messages;
create trigger group_messages_reply_check
  before insert or update of reply_to on public.group_messages
  for each row execute function public.check_group_message_reply();

-- The triggers' alone.
revoke all on function public.check_message_reply() from public, anon, authenticated;
revoke all on function public.check_group_message_reply() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) What a reaction may be
--
--    An emoji, and only that: a short run of the emoji blocks' characters
--    (with the joiners, the emoji form selector, skin tones, keycaps and a
--    subdivision flag's tags), so a reaction can't be used to put words on
--    someone's message. A digit, # or * only as a keycap's (1️⃣).
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.is_reaction(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and char_length(p) between 1 and 16
     and p ~ '^[©®‍‼⁉⃣™ℹ↔-↙↩↪⌚⌛⌨⏏⏩-⏳⏸-⏺Ⓜ▪▫▶◀◻-◾☀-➿⤴⤵⬅-⬇⬛⬜⭐⭕〰〽㊗㊙️#*0-9\U0001F000-\U0001FAFF\U000E0020-\U000E007F]+$'
     and p !~ '[#*0-9](?!️?⃣)';
$$;
revoke all on function public.is_reaction(text) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) Reacting
--
--    p_emoji null takes the caller's reaction off. Either way the answer is
--    the message's reactions as they now stand.
--
--    One to one: either side of the conversation, while still connected
--    (as sending needs: a block severs it). In a group: a joined member.
--    Never a deleted message. The same refusal whether or not the message
--    exists, so a call can't be used to find one out.
--
--    The author is told when someone else puts a reaction on, or changes it,
--    unless they've blocked or muted them (or muted the group).
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.react_to_message(p_message_id uuid, p_emoji text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_msg  public.messages%rowtype;
  v_had  text;
  v_out  jsonb;
  v_name text;
begin
  if v_uid is null then
    raise exception 'react_to_message: not authenticated';
  end if;
  if p_emoji is not null and not public.is_reaction(p_emoji) then
    raise exception 'react_to_message: not an emoji';
  end if;

  select * into v_msg from public.messages m where m.id = p_message_id for update;
  if not found or v_uid not in (v_msg.sender_id, v_msg.recipient_id) then
    raise exception 'react_to_message: no such message';
  end if;
  if v_msg.deleted_at is not null then
    raise exception 'react_to_message: message deleted';
  end if;
  if not exists (
    select 1 from public.connections c
     where c.status = 'accepted'
       and ((c.requester_id = v_msg.sender_id and c.addressee_id = v_msg.recipient_id)
         or (c.requester_id = v_msg.recipient_id and c.addressee_id = v_msg.sender_id))
  ) then
    raise exception 'react_to_message: not connected';
  end if;

  v_had := v_msg.reactions ->> v_uid::text;
  if p_emoji is null then
    update public.messages m set reactions = m.reactions - v_uid::text
     where m.id = p_message_id
     returning m.reactions into v_out;
  else
    update public.messages m set reactions = m.reactions || jsonb_build_object(v_uid::text, p_emoji)
     where m.id = p_message_id
     returning m.reactions into v_out;
  end if;

  if p_emoji is not null
     and p_emoji is distinct from v_had
     and v_msg.sender_id <> v_uid
     and not public.has_blocked(v_msg.sender_id, v_uid)
     and not public.is_muted(v_msg.sender_id, v_uid, null) then
    select name into v_name from public.profiles where id = v_uid;
    perform public.send_expo_push(
      v_msg.sender_id,
      'coachMessages',
      coalesce(nullif(trim(v_name), ''), 'Someone'),
      'Reacted ' || p_emoji || ' to your message: "' || left(v_msg.body, 100) || '"',
      jsonb_build_object('url', '/trainer/chat/' || v_uid)
    );
  end if;
  return v_out;
end;
$$;

create or replace function public.react_to_group_message(p_message_id uuid, p_emoji text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_msg   public.group_messages%rowtype;
  v_had   text;
  v_out   jsonb;
  v_name  text;
  v_group text;
begin
  if v_uid is null then
    raise exception 'react_to_group_message: not authenticated';
  end if;
  if p_emoji is not null and not public.is_reaction(p_emoji) then
    raise exception 'react_to_group_message: not an emoji';
  end if;

  select * into v_msg from public.group_messages m where m.id = p_message_id for update;
  if not found or not public.is_group_member(v_msg.group_id, v_uid) then
    raise exception 'react_to_group_message: no such message';
  end if;
  if v_msg.deleted_at is not null then
    raise exception 'react_to_group_message: message deleted';
  end if;

  v_had := v_msg.reactions ->> v_uid::text;
  if p_emoji is null then
    update public.group_messages m set reactions = m.reactions - v_uid::text
     where m.id = p_message_id
     returning m.reactions into v_out;
  else
    update public.group_messages m set reactions = m.reactions || jsonb_build_object(v_uid::text, p_emoji)
     where m.id = p_message_id
     returning m.reactions into v_out;
  end if;

  -- The author alone: the rest of the group is never told.
  if p_emoji is not null
     and p_emoji is distinct from v_had
     and v_msg.sender_id <> v_uid
     and public.is_group_member(v_msg.group_id, v_msg.sender_id)
     and not public.has_blocked(v_msg.sender_id, v_uid)
     and not public.is_muted(v_msg.sender_id, v_uid, v_msg.group_id) then
    select name into v_name  from public.profiles where id = v_uid;
    select name into v_group from public.groups   where id = v_msg.group_id;
    perform public.send_expo_push(
      v_msg.sender_id,
      'groupMessages',
      coalesce(nullif(trim(v_group), ''), 'Group'),
      coalesce(nullif(trim(v_name), ''), 'Someone') || ' reacted ' || p_emoji || ' to your message: "' || left(v_msg.body, 100) || '"',
      jsonb_build_object('url', '/trainer/group/' || v_msg.group_id || '/chat')
    );
  end if;
  return v_out;
end;
$$;

-- The app calls them signed in; nobody signed out does (Supabase grants every
-- new function to anon, CLAUDE.md).
revoke all on function public.react_to_message(uuid, text) from public, anon;
grant execute on function public.react_to_message(uuid, text) to authenticated;
revoke all on function public.react_to_group_message(uuid, text) from public, anon;
grant execute on function public.react_to_group_message(uuid, text) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) Delete for you
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.hidden_messages (
  user_id    uuid not null references auth.users(id) on delete cascade,
  -- A message in either table (their ids never meet). Not a foreign key: a
  -- message removed outright needs nothing done here.
  message_id uuid not null,
  hidden_at  timestamptz not null default now(),
  primary key (user_id, message_id)
);

comment on table public.hidden_messages is
  'Messages each account no longer sees: deleted for them, or reported (0072). Written only by hide_messages().';

-- Each account reads its own. Nobody writes the table through the API: hiding
-- is hide_messages()'s alone, which takes only messages the caller can see.
alter table public.hidden_messages enable row level security;
grant select, insert, update, delete on public.hidden_messages to authenticated, service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'hidden_messages' and policyname = 'hidden_messages_select') then
    create policy hidden_messages_select on public.hidden_messages
      for select using (user_id = (select auth.uid()));
  end if;
end $$;

-- Hide these messages from the calling account. Only one it can see: one to
-- one, a message it sent or was sent; in a group, a message of a group it has
-- joined. Any other id is passed over without a word (a phone's list from
-- before 0072 holds the ids of messages long gone). The answer is which of
-- them the account now has hidden, so a phone can let go of the rest. At most
-- 500 a call.
drop function if exists public.hide_messages(uuid[]);
create function public.hide_messages(p_message_ids uuid[])
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'hide_messages: not authenticated';
  end if;
  if coalesce(array_length(p_message_ids, 1), 0) > 500 then
    raise exception 'hide_messages: too many';
  end if;

  insert into public.hidden_messages (user_id, message_id)
  select v_uid, x.id
    from (select distinct unnest(p_message_ids) as id) x
   where exists (select 1 from public.messages m
                  where m.id = x.id and v_uid in (m.sender_id, m.recipient_id))
      or exists (select 1 from public.group_messages g
                  where g.id = x.id and public.is_group_member(g.group_id, v_uid))
  on conflict (user_id, message_id) do nothing;

  return array(
    select h.message_id from public.hidden_messages h
     where h.user_id = v_uid and h.message_id = any(p_message_ids)
  );
end;
$$;
revoke all on function public.hide_messages(uuid[]) from public, anon;
grant execute on function public.hide_messages(uuid[]) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6) Deleting your own message takes its reactions too
--
--    0031's two functions, as they were, with the reactions emptied alongside
--    the words: a deleted message shows none.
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
     set body = '', deleted_at = coalesce(deleted_at, now()), reactions = '{}'::jsonb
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
     set body = '', deleted_at = coalesce(deleted_at, now()), reactions = '{}'::jsonb
   where id = p_message_id
     and sender_id = v_uid;

  if not found then
    raise exception 'delete_group_message: not your message';
  end if;
end;
$$;
revoke all on function public.delete_group_message(uuid) from public, anon;
grant execute on function public.delete_group_message(uuid) to authenticated;
