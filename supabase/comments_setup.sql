-- Red Flag WA: comments on payees (agency + vendor) and on contracts.
-- Run once in Supabase: SQL Editor > New query > paste all of this > Run.
-- Safe to run again. It keeps the messages you already have.

-- 1. New columns on the existing messages table
alter table public.messages
  add column if not exists user_id     uuid references auth.users(id) on delete set null default auth.uid(),
  add column if not exists target_type text,        -- 'vendor' (payee), 'contract', 'agency' or 'award' (climate)
  add column if not exists target_key  text,        -- which record the comment is about
  add column if not exists title       text,        -- optional title line on a new topic
  add column if not exists is_private  boolean not null default false,
  add column if not exists author_name text;        -- display name, filled in automatically

-- Reply-to link. Its type has to match the id column, so look that up first.
do $$
declare idtype text;
begin
  select format_type(a.atttypid, a.atttypmod) into idtype
  from pg_attribute a
  where a.attrelid = 'public.messages'::regclass and a.attname = 'id' and not a.attisdropped;
  if idtype is null then
    raise exception 'The messages table has no id column. Add one (identity primary key) and run this again.';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'messages' and column_name = 'parent_id') then
    execute format('alter table public.messages add column parent_id %s references public.messages(id) on delete set null', idtype);
  end if;
end $$;

create index if not exists messages_target_key_idx on public.messages (target_key, created_at);

-- Size limits, so nobody can post a novel
do $$
begin
  alter table public.messages add constraint messages_content_len check (char_length(content) between 1 and 5000) not valid;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter table public.messages add constraint messages_title_len check (title is null or char_length(title) <= 200) not valid;
exception when duplicate_object then null;
end $$;
alter table public.messages drop constraint if exists messages_target_type_ok;
alter table public.messages add constraint messages_target_type_ok
  check (target_type is null or target_type in ('vendor', 'contract', 'agency', 'award')) not valid;

-- 2. Fill in who wrote it, and keep replies on the same record as the post they answer
create or replace function public.messages_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare ptype text; pkey text;
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.created_at := coalesce(new.created_at, now());
    select coalesce(nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''), 'Member')
      into new.author_name
      from auth.users u where u.id = auth.uid();
    if new.parent_id is not null then
      select m.target_type, m.target_key into ptype, pkey from public.messages m where m.id = new.parent_id;
      new.target_type := ptype;
      new.target_key := pkey;
      new.title := null;  -- replies don't get their own title line
    end if;
  else
    -- edits can change the words, title and privacy only
    new.user_id := old.user_id;
    new.author_name := old.author_name;
    new.target_type := old.target_type;
    new.target_key := old.target_key;
    new.parent_id := old.parent_id;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;

drop trigger if exists messages_before_write on public.messages;
create trigger messages_before_write
  before insert or update on public.messages
  for each row execute function public.messages_before_write();

-- 3. Who can see and do what (row level security)
alter table public.messages enable row level security;

-- Remove the old rules first. An old "anyone can read everything" rule would expose private posts.
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname = 'public' and tablename = 'messages' loop
    execute format('drop policy %I on public.messages', pol.policyname);
  end loop;
end $$;

-- Anyone can read public posts; a private post is visible only to the person who wrote it.
-- (You, as the project owner, can still see everything in the Supabase dashboard.)
create policy "read public posts and your own" on public.messages
  for select using (is_private = false or user_id = auth.uid());

-- Only signed-in people can post, and only as themselves.
create policy "signed-in people post as themselves" on public.messages
  for insert to authenticated with check (user_id = auth.uid());

-- People can edit or delete only their own posts.
create policy "edit your own posts" on public.messages
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete your own posts" on public.messages
  for delete to authenticated using (user_id = auth.uid());

grant select on public.messages to anon, authenticated;
grant insert, update, delete on public.messages to authenticated;
