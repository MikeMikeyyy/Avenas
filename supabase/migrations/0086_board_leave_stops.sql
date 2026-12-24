-- 0086: saying you're not doing a program on a group's board is stopping it, as
-- switching to another program is (user request and pick, 2026-12-24: "Making
-- it inactive or swapping it for another program should also count as pressing
-- this button and showing the group you aren't doing it anymore. Make sure
-- starting it again though adds you back into doing it", and asked whether that
-- holds after I'm Not Doing This as well: "Yes, put me back").
--
-- I'm Not Doing This (leave_group_post) took the join away, so making the copy
-- active again in My Programs left them off the program: only Join put them
-- back. Now it marks the join as stopped (0084's stopped_at), as their phone
-- does when another program is made active or theirs inactive: they're off the
-- list for everyone, and their phone saying their copy is active again
-- (switch_group_program, today or set to start later) puts them back where they
-- were, as Join still does. A decline, deleting the copy and leaving the group
-- still take a join away for good, and nobody who never joined is put on one.
--
-- Apply after 0085. Idempotent and non-destructive: nobody's join changes, and
-- one already taken away by a leave before this stays away (Join puts them back).

create or replace function public.leave_group_post(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.group_posts := public.held_board_post(p_post);
begin
  update public.group_post_joins
     set stopped_at = now()
   where post_id = v_post.id
     and user_id = auth.uid()
     and stopped_at is null;
  return public.board_post(p_post);
end;
$$;
revoke all on function public.leave_group_post(uuid) from public, anon;
grant execute on function public.leave_group_post(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
