-- 0071: a group's trainers invite people too (user request and decisions,
-- 2026-11-30).
--
-- Until now only a group's owner put anyone in it (create_group,
-- set_group_members). Now anyone the owner has made a trainer OF THAT GROUP
-- invites as well: the group role decides, never the account type, so a
-- trainer account that's a plain member of someone's group invites nobody
-- there. It goes through coaches_group, the test sending a program to the
-- group already uses (the owner, or a trainer of it who has joined).
--
--   invite_to_group      the owner's or a group trainer's invite: each person
--                        an accepted connection of whoever invites them (the
--                        owner's rule), never someone already in it or invited,
--                        and never across a block between them and the
--                        group's owner either way (a trainer can't bring back
--                        someone the owner blocked, which took them out of the
--                        group, 0040). Someone who can't be invited is skipped
--                        without a word, as create_group skips anyone not
--                        connected, so a block stays silent; the answer is who
--                        WAS invited. An invite lands pending, as every invite
--                        does (0027), and holds a place under the group's size
--                        (0042's trigger: group_full).
--   cancel_group_invite  taking back an invite before it's answered: the
--                        owner any, a trainer of the group only those they
--                        sent. Taking someone out of the group stays the
--                        owner's (set_group_members, the delete policy).
--   invited_by           who sent each invite. Empty on every row before this,
--                        and on the owner's own (create_group,
--                        set_group_members), which read as the owner's.
--   get_group_members    gains invited_by, while the invite is unanswered: the
--                        sheet offers Cancel invite to whoever sent it.
--   get_my_group_invites gains who invited you, for the invite card ("Sam
--                        added you"); the owner, for an invite of theirs.
--
-- No existing row changes. Older apps never call invite_to_group or
-- cancel_group_invite, and read the two widened functions as before (they
-- ignore a column they don't know); on one, a trainer's invite reads as the
-- owner's ("{owner} added you") until it's updated.
--
-- The new functions are SECURITY DEFINER (group_members is written only
-- through functions, 0063), so they're taken back from anon and PUBLIC.
-- Apply with `supabase db push` or paste into the SQL editor. Idempotent.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) Who sent an invite
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.group_members
  add column if not exists invited_by uuid references auth.users(id) on delete set null;

comment on column public.group_members.invited_by is
  'Who sent this invite (invite_to_group). Null on the owner''s own and on every row before 0071, which read as the owner''s.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) Inviting: the owner, or a trainer of the group
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.invite_to_group(p_group uuid, p_user_ids uuid[])
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_owner   uuid;
  v_member  uuid;
  v_invited uuid[] := '{}';
begin
  if v_uid is null then
    raise exception 'invite_to_group: not authenticated';
  end if;
  v_owner := public.group_owner(p_group);
  -- The same refusal for a group that doesn't exist, so a call can't find
  -- out which ids are groups.
  if v_owner is null or not public.coaches_group(v_uid, p_group) then
    raise exception 'not_group_trainer'
      using hint = 'Only a group''s owner and its trainers can invite people to it.';
  end if;

  foreach v_member in array coalesce(p_user_ids, '{}'::uuid[]) loop
    if v_member is null or v_member = v_uid or v_member = v_owner then
      continue;
    end if;
    -- Their connection, whoever's inviting: that's how a trainer knows them.
    if not exists (
      select 1 from public.connections c
       where c.status = 'accepted'
         and ((c.requester_id = v_uid and c.addressee_id = v_member)
           or (c.requester_id = v_member and c.addressee_id = v_uid))
    ) then
      continue;
    end if;
    -- It's the owner's group: never someone the owner has blocked (blocking
    -- took them out of it), nor someone who has blocked the owner.
    if public.has_blocked(v_owner, v_member) or public.has_blocked(v_member, v_owner) then
      continue;
    end if;
    -- Already in it, or invited: left as it is (who invited them included).
    insert into public.group_members (group_id, user_id, invited_by)
      values (p_group, v_member, v_uid)
      on conflict do nothing;
    if found then
      v_invited := v_invited || v_member;
    end if;
  end loop;

  return v_invited;
end;
$$;
revoke all on function public.invite_to_group(uuid, uuid[]) from public, anon;
grant execute on function public.invite_to_group(uuid, uuid[]) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Taking an invite back
--
--    Only while it's unanswered: someone who has joined is taken out by the
--    owner alone. True when it was taken back; false when there was nothing
--    of the caller's to take (answered already, or someone else's).
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.cancel_group_invite(p_group uuid, p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'cancel_group_invite: not authenticated';
  end if;
  delete from public.group_members m
   where m.group_id = p_group
     and m.user_id = p_user
     and m.accepted_at is null
     and (public.group_owner(p_group) = v_uid
          or (m.invited_by = v_uid and public.coaches_group(v_uid, p_group)));
  return found;
end;
$$;
revoke all on function public.cancel_group_invite(uuid, uuid) from public, anon;
grant execute on function public.cancel_group_invite(uuid, uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) The roster says who sent each unanswered invite
--
--    0063's, with invited_by: the owner's for one of theirs (or one from
--    before this), null once they've joined. DROP first: Postgres refuses
--    CREATE OR REPLACE when the return columns change.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.get_group_members(uuid);
create function public.get_group_members(p_group uuid)
returns table (
  user_id      uuid,
  name         text,
  avatar_url   text,
  is_owner     boolean,
  role         text,
  accepted     boolean,
  account_type text,
  connection   text,
  invited_by   uuid
)
language sql
security definer
stable
set search_path = ''
as $$
  select
    m.user_id,
    p.name,
    p.avatar_url,
    (p.id = g.owner_id),
    m.role,
    (m.accepted_at is not null),
    p.account_type,
    case
      when m.user_id = auth.uid() then null
      when exists (
        select 1 from public.connections c
         where c.status = 'accepted'
           and ((c.requester_id = auth.uid() and c.addressee_id = m.user_id)
             or (c.requester_id = m.user_id and c.addressee_id = auth.uid()))
      ) then 'connected'
      when exists (
        select 1 from public.connections c
         where c.requester_id = m.user_id and c.addressee_id = auth.uid() and c.status = 'pending'
      ) then 'incoming'
      when exists (
        select 1 from public.connections c
         where c.requester_id = auth.uid() and c.addressee_id = m.user_id
           and c.status in ('pending', 'declined')
      ) then 'requested'
    end,
    case when m.accepted_at is null then coalesce(m.invited_by, g.owner_id) end
  from public.group_members m
  join public.groups   g on g.id = m.group_id
  join public.profiles p on p.id = m.user_id
  where m.group_id = p_group
    and public.is_group_member(p_group, auth.uid())
  order by (p.id = g.owner_id) desc, (m.accepted_at is not null) desc, p.name;
$$;
revoke all on function public.get_group_members(uuid) from public, anon;
grant execute on function public.get_group_members(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) An invite says who sent it
--
--    0030's, with the inviter: whoever sent it, the owner when nobody's
--    recorded (theirs, one from before this, or a trainer's whose account has
--    gone). Still everything a pending invitee may know about the group.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.get_my_group_invites();
create function public.get_my_group_invites()
returns table (
  group_id       uuid,
  name           text,
  avatar_url     text,
  owner_id       uuid,
  owner_name     text,
  owner_avatar   text,
  member_count   integer,
  invited_at     timestamptz,
  inviter_id     uuid,
  inviter_name   text,
  inviter_avatar text
)
language sql
security definer
stable
set search_path = ''
as $$
  select
    g.id,
    g.name,
    g.avatar_url,
    g.owner_id,
    o.name,
    o.avatar_url,
    (select count(*)::integer from public.group_members c
      where c.group_id = g.id and c.accepted_at is not null),
    m.added_at,
    i.id,
    i.name,
    i.avatar_url
  from public.group_members m
  join public.groups   g on g.id = m.group_id
  join public.profiles o on o.id = g.owner_id
  join public.profiles i on i.id = coalesce(m.invited_by, g.owner_id)
  where m.user_id = auth.uid()
    and m.accepted_at is null
  order by m.added_at desc;
$$;
revoke all on function public.get_my_group_invites() from public, anon;
grant execute on function public.get_my_group_invites() to authenticated;
