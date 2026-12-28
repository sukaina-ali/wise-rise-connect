-- Proves that a migration from the laptop reaches the live site. Holds no private data.
create table public.setup_check (
  id int primary key,
  message text not null
);
alter table public.setup_check enable row level security;
create policy "anyone can read the setup check" on public.setup_check for select to anon, authenticated using (true);
revoke all on public.setup_check from anon, authenticated;
grant select on public.setup_check to anon, authenticated;
insert into public.setup_check (id, message) values (1, 'The database is connected.');
