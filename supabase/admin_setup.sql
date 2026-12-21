-- Watch WA Spend: make your own account the site administrator, for the admin page (admin.html).
-- Run once in Supabase: SQL Editor > New query > paste all of this > Run.
-- BEFORE RUNNING: change the email address on the line marked "YOUR EMAIL" near the bottom
-- to the email you sign in to the site with. You must already have an account on the site
-- (sign up in the discussion box first). Safe to run again.

-- 1. A list of administrators. Nobody can read or change it from the website; only from here.
create table if not exists public.site_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.site_admins enable row level security;   -- no policies = no access from the site
revoke all on public.site_admins from anon, authenticated;

-- 2. "Is the person signed in an administrator?"
create or replace function public.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.site_admins where user_id = auth.uid());
$$;
revoke all on function public.is_site_admin() from public;
grant execute on function public.is_site_admin() to anon, authenticated;

-- 3. Extra rules for administrators. The everyday rules from comments_setup.sql stay as they are;
--    these add to them: an administrator can see private posts and edit or delete any post.
drop policy if exists "admins read everything" on public.messages;
create policy "admins read everything" on public.messages
  for select to authenticated using (public.is_site_admin());

drop policy if exists "admins edit any post" on public.messages;
create policy "admins edit any post" on public.messages
  for update to authenticated using (public.is_site_admin()) with check (public.is_site_admin());

drop policy if exists "admins delete any post" on public.messages;
create policy "admins delete any post" on public.messages
  for delete to authenticated using (public.is_site_admin());

-- 4. Add you as the administrator.
do $$
declare
  admin_email text := 'bryanmahar007@gmail.com';   -- <<< YOUR EMAIL: change this
  uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(trim(admin_email));
  if uid is null then
    raise exception 'No site account uses the email %. Change the email in step 4 (or sign up on the site first) and run this again.', admin_email;
  end if;
  insert into public.site_admins (user_id) values (uid) on conflict do nothing;
  raise notice 'Done: % is now the site administrator.', admin_email;
end $$;
