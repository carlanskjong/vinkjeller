-- Vinkjelleren: egne tabeller, egen bildemappe og egen tilgangsliste.
create schema if not exists vinkjeller_priv;
revoke all on schema vinkjeller_priv from public, anon, authenticated;

-- Bare brukere på denne listen slipper inn. Listen kan ikke endres fra appen.
create table vinkjeller_priv.medlem (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table vinkjeller_priv.ai_bruk (
  user_id uuid not null references auth.users(id) on delete cascade,
  dag date not null,
  antall int not null default 0,
  primary key (user_id, dag)
);
alter table vinkjeller_priv.medlem enable row level security;
alter table vinkjeller_priv.ai_bruk enable row level security;
revoke all on all tables in schema vinkjeller_priv from public, anon, authenticated;

create function vinkjeller_priv.er_medlem() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from vinkjeller_priv.medlem m where m.user_id = auth.uid())
$$;
revoke all on function vinkjeller_priv.er_medlem() from public, anon;
grant execute on function vinkjeller_priv.er_medlem() to authenticated;

create table public.vinkjeller (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  state jsonb not null,
  base jsonb not null default '[]',
  lib jsonb not null default '{}',
  rev bigint not null default 1,
  base_rev bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.vinkjeller enable row level security;
revoke all on public.vinkjeller from public, anon, authenticated;
grant select, insert, update on public.vinkjeller to authenticated;
create policy "vinkjeller les egen" on public.vinkjeller for select to authenticated
  using (user_id = (select auth.uid()) and (select vinkjeller_priv.er_medlem()));
create policy "vinkjeller opprett egen" on public.vinkjeller for insert to authenticated
  with check (user_id = (select auth.uid()) and (select vinkjeller_priv.er_medlem()));
create policy "vinkjeller endre egen" on public.vinkjeller for update to authenticated
  using (user_id = (select auth.uid()) and (select vinkjeller_priv.er_medlem()))
  with check (user_id = (select auth.uid()) and (select vinkjeller_priv.er_medlem()));

-- Versjonsnummeret settes av databasen, så to enheter ikke overskriver hverandre.
create function vinkjeller_priv.ny_versjon() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.rev := old.rev + 1;
  new.base_rev := old.base_rev + (case when new.base is distinct from old.base or new.lib is distinct from old.lib then 1 else 0 end);
  new.updated_at := now();
  return new;
end $$;
revoke all on function vinkjeller_priv.ny_versjon() from public, anon, authenticated;
create trigger vinkjeller_versjon before update on public.vinkjeller
  for each row execute function vinkjeller_priv.ny_versjon();

-- Sjekker tilgang og teller Claude-spørsmål. Svarer med antall som er igjen i dag, -1 når kvoten er brukt opp.
create function public.vinkjeller_ai(p_tell boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare maks constant int := 100; n int; idag date := (now() at time zone 'Europe/Oslo')::date;
begin
  if not vinkjeller_priv.er_medlem() then
    raise exception 'ingen tilgang' using errcode = '42501';
  end if;
  if p_tell then
    insert into vinkjeller_priv.ai_bruk as b (user_id, dag, antall) values (auth.uid(), idag, 1)
      on conflict (user_id, dag) do update set antall = b.antall + 1 where b.antall < maks
      returning maks - b.antall into n;
    return coalesce(n, -1);
  end if;
  select maks - b.antall into n from vinkjeller_priv.ai_bruk b where b.user_id = auth.uid() and b.dag = idag;
  return coalesce(n, maks);
end $$;
revoke all on function public.vinkjeller_ai(boolean) from public, anon;
grant execute on function public.vinkjeller_ai(boolean) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('vinkjeller', 'vinkjeller', false, 5242880, array['image/jpeg','image/png','image/webp']);
create policy "vinkjeller bilde les" on storage.objects for select to authenticated
  using (bucket_id = 'vinkjeller' and (storage.foldername(name))[1] = (select auth.uid())::text and (select vinkjeller_priv.er_medlem()));
create policy "vinkjeller bilde legg til" on storage.objects for insert to authenticated
  with check (bucket_id = 'vinkjeller' and (storage.foldername(name))[1] = (select auth.uid())::text and (select vinkjeller_priv.er_medlem()));
create policy "vinkjeller bilde slett" on storage.objects for delete to authenticated
  using (bucket_id = 'vinkjeller' and (storage.foldername(name))[1] = (select auth.uid())::text and (select vinkjeller_priv.er_medlem()));
