-- 0075_chat_read_receipts.sql
--
-- "Seen" in a chat with one person (user request, 2026-12-03; never a group's
-- chat): under my last message, once the person I'm talking to has read it.
--
-- What they've read is already here: their chat_reads row for our thread
-- (user_id = them, peer_id = me), which their phone writes as they read it and
-- every unread badge counts from (0011). Until now only its owner could read
-- it (chat_reads_own). This lets the OTHER side of the thread read it too:
--
--   - only the stamp of a thread with ME (peer_id = auth.uid()), never what
--     someone has read of anyone else's;
--   - only while we're connected (an accepted connection either way round).
--     Blocking someone takes the connection away (utils/moderation.ts
--     blockContact), so a blocked person never sees it; neither does anyone
--     after a disconnect.
--
-- Reading only: writing stays the owner's alone (chat_reads_own, `for all`).
-- And chat_reads joins the realtime publication, so "Seen" appears while the
-- chat is open (Postgres Changes delivers only the rows this policy lets the
-- subscriber read).

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'chat_reads' and policyname = 'chat_reads_peer_seen'
  ) then
    create policy chat_reads_peer_seen on public.chat_reads
      for select to authenticated
      using (
        peer_id = auth.uid()
        and exists (
          select 1 from public.connections c
          where c.status = 'accepted'
            and (
              (c.requester_id = auth.uid() and c.addressee_id = chat_reads.user_id)
              or (c.addressee_id = auth.uid() and c.requester_id = chat_reads.user_id)
            )
        )
      );
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_reads'
     ) then
    alter publication supabase_realtime add table public.chat_reads;
  end if;
end $$;
