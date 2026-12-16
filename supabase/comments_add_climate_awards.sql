-- Red Flag WA: let comments attach to Climate awards records too.
-- Run once in Supabase (SQL Editor > New query > paste > Run), after comments_setup.sql.
-- It only changes the list of allowed record types. No messages are changed or removed.
alter table public.messages drop constraint if exists messages_target_type_ok;
alter table public.messages add constraint messages_target_type_ok
  check (target_type is null or target_type in ('vendor', 'contract', 'agency', 'award')) not valid;
