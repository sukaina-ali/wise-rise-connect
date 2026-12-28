-- Every demo record has an id that stays the same after a reset. Comments get one too.
alter table public.comments add column id uuid not null default gen_random_uuid() unique;
