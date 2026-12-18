-- 0083: at most three polls running on a group's board at once (user request,
-- 2026-12-16: "maybe limit it to 3").
--
-- Running: not closed, and not past its end. One that's over doesn't count, and
-- its result stays on the board as before. The group's, not each trainer's:
-- three is what the group's page shows (utils/groupBoard.ts OPEN_POLLS_MAX, kept
-- in step), so every poll there is to vote in is in front of everyone.
--
-- Checked as a poll is written, so whatever comes to write one is held to it.
-- create_group_poll holds the board's lock by then (board_writer), so two
-- trainers starting the last one at the same moment can't both have it.
--
-- Apply after 0081. Idempotent and non-destructive: a group with more than
-- three running already keeps them all, and can start another once it's down to
-- two.

create or replace function public.limit_open_polls()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.group_posts g
       where g.group_id = new.group_id and g.kind = 'poll'
         and g.closed_at is null and (g.closes_at is null or g.closes_at > now())) >= 3 then
    raise exception 'polls_running' using hint = 'Three at a time.';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_open_polls() from public, anon, authenticated;

drop trigger if exists group_posts_open_polls on public.group_posts;
create trigger group_posts_open_polls
  before insert on public.group_posts
  for each row when (new.kind = 'poll')
  execute function public.limit_open_polls();
