-- 0078: Delete for you, with Undo (user request, 2026-12-06, after Instagram's).
--
-- Delete for you (0072) took a message out of a chat for good. Now several
-- are ticked and deleted at once, and each stays in its place as "Message
-- deleted for you", with Undo there whenever the account wants it back, on
-- every phone it's signed in on. A message reported stays hidden, as before,
-- with no Undo.
--
--   hidden_messages.kind
--        hidden   reported, and everything hidden before 0078 (an older
--                 Delete for you included: user decision, those stay as they
--                 are): not shown, and no Undo.
--        deleted  deleted for this account: shown in its place as deleted,
--                 with Undo.
--        undone   deleted, then undone: shown as sent. Kept rather than
--                 removed: a phone still on an older build reads every row as
--                 hidden, so it keeps the message hidden until it updates. With
--                 the row gone, that phone would find the message on its own
--                 list and not the server's, and hide it again for the account
--                 (hide_messages) on every phone.
--   delete_messages_for_me(ids)   as deleted; one hidden stays hidden.
--   undo_delete_for_me(ids)       deleted → undone.
--   hide_messages(ids)            0072's, for a report (and an older build's
--                 Delete for you): as hidden, now over a delete or an undo
--                 too, so a report always hides.
--
-- Apply after 0077. Idempotent and non-destructive: one column whose default
-- every row already there takes (hidden: each as it was), and two new
-- functions. Builds from before it keep working as they did: they read every
-- row as hidden and write through hide_messages.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) What each hidden message is
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.hidden_messages add column if not exists kind text not null default 'hidden';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hidden_messages_kind') then
    alter table public.hidden_messages add constraint hidden_messages_kind
      check (kind in ('hidden', 'deleted', 'undone'));
  end if;
end $$;

comment on table public.hidden_messages is
  'The messages each account has taken out of its own chats (0072, 0078): reported (hidden), deleted for it (deleted), or deleted and then undone (undone). Written only by hide_messages(), delete_messages_for_me() and undo_delete_for_me().';
comment on column public.hidden_messages.kind is
  'hidden: not shown, no Undo (reported, or hidden before 0078). deleted: shown as deleted for this account, with Undo. undone: shown again, the row kept so an older build doesn''t hide it again (0078).';
comment on column public.hidden_messages.hidden_at is
  'When it was last hidden, deleted or undone.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) Hiding (a report): 0072's, as hidden over a delete or an undo too
--
--    Only a message the caller can see, as before: one to one, a message it
--    sent or was sent; in a group, one of a group it has joined. Any other id
--    is passed over without a word. The answer is which of them the account
--    now has hidden. At most 500 a call.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.hide_messages(p_message_ids uuid[])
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

  insert into public.hidden_messages as h (user_id, message_id, kind)
  select v_uid, x.id, 'hidden'
    from (select distinct unnest(p_message_ids) as id) x
   where exists (select 1 from public.messages m
                  where m.id = x.id and v_uid in (m.sender_id, m.recipient_id))
      or exists (select 1 from public.group_messages g
                  where g.id = x.id and public.is_group_member(g.group_id, v_uid))
  on conflict (user_id, message_id) do update
    set kind = 'hidden', hidden_at = now()
    where h.kind <> 'hidden';

  return array(
    select h.message_id from public.hidden_messages h
     where h.user_id = v_uid and h.message_id = any(p_message_ids) and h.kind = 'hidden'
  );
end;
$$;
revoke all on function public.hide_messages(uuid[]) from public, anon;
grant execute on function public.hide_messages(uuid[]) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Delete for you
--
--    The same messages hide_messages takes. One undone is deleted again; one
--    hidden (reported) stays hidden, never made undoable. The answer is which
--    of them are now deleted for the account. At most 500 a call.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.delete_messages_for_me(p_message_ids uuid[])
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'delete_messages_for_me: not authenticated';
  end if;
  if coalesce(array_length(p_message_ids, 1), 0) > 500 then
    raise exception 'delete_messages_for_me: too many';
  end if;

  insert into public.hidden_messages as h (user_id, message_id, kind)
  select v_uid, x.id, 'deleted'
    from (select distinct unnest(p_message_ids) as id) x
   where exists (select 1 from public.messages m
                  where m.id = x.id and v_uid in (m.sender_id, m.recipient_id))
      or exists (select 1 from public.group_messages g
                  where g.id = x.id and public.is_group_member(g.group_id, v_uid))
  on conflict (user_id, message_id) do update
    set kind = 'deleted', hidden_at = now()
    where h.kind = 'undone';

  return array(
    select h.message_id from public.hidden_messages h
     where h.user_id = v_uid and h.message_id = any(p_message_ids) and h.kind = 'deleted'
  );
end;
$$;
revoke all on function public.delete_messages_for_me(uuid[]) from public, anon;
grant execute on function public.delete_messages_for_me(uuid[]) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) Undo
--
--    The caller's own rows alone: deleted → undone. A hidden (reported) one
--    stays hidden. The answer is which of them the account now sees: none it
--    still has hidden or deleted. At most 500 a call.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.undo_delete_for_me(p_message_ids uuid[])
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'undo_delete_for_me: not authenticated';
  end if;
  if coalesce(array_length(p_message_ids, 1), 0) > 500 then
    raise exception 'undo_delete_for_me: too many';
  end if;

  update public.hidden_messages h
     set kind = 'undone', hidden_at = now()
   where h.user_id = v_uid
     and h.message_id = any(p_message_ids)
     and h.kind = 'deleted';

  return array(
    select x.id from (select distinct unnest(p_message_ids) as id) x
     where not exists (select 1 from public.hidden_messages h
                        where h.user_id = v_uid and h.message_id = x.id and h.kind <> 'undone')
  );
end;
$$;
revoke all on function public.undo_delete_for_me(uuid[]) from public, anon;
grant execute on function public.undo_delete_for_me(uuid[]) to authenticated;
