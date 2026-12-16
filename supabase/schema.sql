create extension if not exists pgcrypto;

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

insert into public.workspaces (name)
values ('Veille Zénitude Narbonne-Centre')
on conflict (name) do nothing;

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create or replace function public.is_workspace_member(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = target_workspace
      and wm.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_workspace_admin(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = target_workspace
      and wm.user_id = (select auth.uid())
      and wm.role = 'admin'
  );
$$;

create or replace function public.is_public_workspace(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id = target_workspace
      and w.name = 'Veille Zénitude Narbonne-Centre'
  );
$$;

create table if not exists public.workspace_settings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces(id) on delete cascade,
  summary_email text not null default 'Non communiqué',
  domains jsonb not null default '[]'::jsonb,
  axis_domains jsonb not null default '["accueil","hébergement","services","prix","commercialisation","technologie","conformité","environnement"]'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint workspace_settings_domains_are_arrays check (jsonb_typeof(domains) = 'array' and jsonb_typeof(axis_domains) = 'array')
);

insert into public.workspace_settings (workspace_id)
select id from public.workspaces where name = 'Veille Zénitude Narbonne-Centre'
on conflict (workspace_id) do nothing;

create table if not exists public.watch_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null default 'Non communiqué',
  url text not null,
  watch_type text not null check (watch_type in ('commerciale', 'technologique', 'reglementaire', 'concurrentielle')),
  country text not null default 'Non communiqué',
  externality text not null default 'Non communiqué' check (externality in ('Non communiqué', 'aucune', 'politique', 'écologique')),
  active boolean not null default true,
  last_status text not null default 'Non communiqué',
  last_error text not null default 'Non communiqué',
  last_checked_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, url)
);

create table if not exists public.watch_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_id uuid references public.watch_sources(id) on delete set null,
  dedupe_key text,
  title text not null default 'Non communiqué',
  excerpt text not null default 'Non communiqué',
  author text not null default 'Non communiqué',
  source_name text not null default 'Non communiqué',
  source_date text not null default 'Non communiqué',
  origin_url text not null default 'Non communiqué',
  watch_type text not null check (watch_type in ('commerciale', 'technologique', 'reglementaire', 'concurrentielle')),
  country text not null default 'Non communiqué',
  externality text not null default 'Non communiqué' check (externality in ('Non communiqué', 'aucune', 'politique', 'écologique')),
  score_author numeric(2,1) check (score_author in (0, 0.5, 1, 1.5, 2)),
  score_date numeric(2,1) check (score_date in (0, 0.5, 1, 1.5, 2)),
  score_sources numeric(2,1) check (score_sources in (0, 0.5, 1, 1.5, 2)),
  score_claims numeric(2,1) check (score_claims in (0, 0.5, 1, 1.5, 2)),
  score_intent numeric(2,1) check (score_intent in (0, 0.5, 1, 1.5, 2)),
  status text not null default 'nouveau' check (status in ('nouveau', 'à suivre', 'archivé')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, dedupe_key)
);

create index if not exists watch_entries_workspace_created_idx on public.watch_entries (workspace_id, created_at desc);
create index if not exists watch_entries_workspace_watch_type_idx on public.watch_entries (workspace_id, watch_type);

create or replace function public.validate_workspace_source()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source_id is not null and not exists (
    select 1 from public.watch_sources s
    where s.id = new.source_id and s.workspace_id = new.workspace_id
  ) then
    raise exception 'Linked source must belong to the same workspace';
  end if;
  return new;
end;
$$;

drop trigger if exists watch_entries_validate_source on public.watch_entries;
create trigger watch_entries_validate_source
before insert or update of workspace_id, source_id on public.watch_entries
for each row execute function public.validate_workspace_source();

create table if not exists public.competitors (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  url text not null default 'Non communiqué',
  notes text not null default 'Non communiqué',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.improvement_axes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  answer text not null check (answer in ('Oui', 'Non', 'À vérifier')),
  domain text not null,
  priority text not null check (priority in ('faible', 'moyenne', 'forte')),
  notes text not null default 'Non communiqué',
  entry_ids uuid[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.decisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  axis_id uuid references public.improvement_axes(id) on delete set null,
  entry_ids uuid[] not null default '{}',
  decision text not null default 'Non communiqué',
  responsible text not null default 'Non communiqué',
  due_date text not null default 'Non communiqué',
  status text not null default 'à faire' check (status in ('à faire', 'en cours', 'terminée')),
  follow_up text not null default 'Non communiqué',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.validate_workspace_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from unnest(new.entry_ids) as linked(entry_id)
    where not exists (
      select 1 from public.watch_entries e
      where e.id = linked.entry_id and e.workspace_id = new.workspace_id
    )
  ) then
    raise exception 'Linked information must belong to the same workspace';
  end if;

  if tg_table_name = 'decisions' then
    if new.axis_id is not null and not exists (
      select 1 from public.improvement_axes a
      where a.id = new.axis_id and a.workspace_id = new.workspace_id
    ) then
      raise exception 'Linked axis must belong to the same workspace';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists improvement_axes_validate_links on public.improvement_axes;
create trigger improvement_axes_validate_links
before insert or update of workspace_id, entry_ids on public.improvement_axes
for each row execute function public.validate_workspace_links();

drop trigger if exists decisions_validate_links on public.decisions;
create trigger decisions_validate_links
before insert or update of workspace_id, axis_id, entry_ids on public.decisions
for each row execute function public.validate_workspace_links();

create table if not exists public.source_failures (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_id uuid references public.watch_sources(id) on delete set null,
  source_name text not null default 'Non communiqué',
  error_message text not null,
  occurred_at timestamptz not null default now()
);

drop trigger if exists source_failures_validate_source on public.source_failures;
create trigger source_failures_validate_source
before insert or update of workspace_id, source_id on public.source_failures
for each row execute function public.validate_workspace_source();

create index if not exists source_failures_workspace_date_idx on public.source_failures (workspace_id, occurred_at desc);

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_settings enable row level security;
alter table public.watch_sources enable row level security;
alter table public.watch_entries enable row level security;
alter table public.competitors enable row level security;
alter table public.improvement_axes enable row level security;
alter table public.decisions enable row level security;
alter table public.source_failures enable row level security;

drop policy if exists "Members read their workspace" on public.workspaces;
create policy "Members read their workspace" on public.workspaces
for select to authenticated using (public.is_workspace_member(id));

drop policy if exists "Members read membership" on public.workspace_members;
create policy "Members read membership" on public.workspace_members
for select to authenticated using (user_id = (select auth.uid()) or public.is_workspace_admin(workspace_id));
drop policy if exists "Admins manage membership" on public.workspace_members;
create policy "Admins manage membership" on public.workspace_members
for all to authenticated
using (public.is_workspace_admin(workspace_id))
with check (public.is_workspace_admin(workspace_id));

drop policy if exists "Members read workspace settings" on public.workspace_settings;
create policy "Members read workspace settings" on public.workspace_settings
for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "Admins manage workspace settings" on public.workspace_settings;
create policy "Admins manage workspace settings" on public.workspace_settings
for all to authenticated using (public.is_workspace_admin(workspace_id))
with check (public.is_workspace_admin(workspace_id));

drop policy if exists "Members read sources" on public.watch_sources;
create policy "Members read sources" on public.watch_sources
for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "Admins manage sources" on public.watch_sources;
create policy "Admins manage sources" on public.watch_sources
for all to authenticated using (public.is_workspace_admin(workspace_id))
with check (public.is_workspace_admin(workspace_id));

drop policy if exists "Members manage entries" on public.watch_entries;
create policy "Members manage entries" on public.watch_entries
for all to authenticated using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

drop policy if exists "Members manage competitors" on public.competitors;
create policy "Members manage competitors" on public.competitors
for all to authenticated using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

drop policy if exists "Members manage improvement axes" on public.improvement_axes;
create policy "Members manage improvement axes" on public.improvement_axes
for all to authenticated using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

drop policy if exists "Members manage decisions" on public.decisions;
create policy "Members manage decisions" on public.decisions
for all to authenticated using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

drop policy if exists "Members read source failures" on public.source_failures;
create policy "Members read source failures" on public.source_failures
for select to authenticated using (public.is_workspace_member(workspace_id));

grant usage on schema public to authenticated;
grant select on public.workspaces, public.workspace_members, public.workspace_settings, public.watch_sources, public.watch_entries, public.competitors, public.improvement_axes, public.decisions, public.source_failures to authenticated;
grant insert, update, delete on public.workspace_members, public.workspace_settings, public.watch_sources, public.watch_entries, public.competitors, public.improvement_axes, public.decisions to authenticated;

revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.is_workspace_admin(uuid) from public;
revoke all on function public.validate_workspace_links() from public;
revoke all on function public.validate_workspace_source() from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_admin(uuid) to authenticated;

drop policy if exists "Public reads the public workspace" on public.workspaces;
create policy "Public reads the public workspace" on public.workspaces
for select to anon using (name = 'Veille Zénitude Narbonne-Centre');

drop policy if exists "Public reads public settings" on public.workspace_settings;
create policy "Public reads public settings" on public.workspace_settings
for select to anon using (public.is_public_workspace(workspace_id));

drop policy if exists "Public reads public sources" on public.watch_sources;
create policy "Public reads public sources" on public.watch_sources
for select to anon using (public.is_public_workspace(workspace_id));

drop policy if exists "Public reads public entries" on public.watch_entries;
create policy "Public reads public entries" on public.watch_entries
for select to anon using (public.is_public_workspace(workspace_id));

drop policy if exists "Public reads public competitors" on public.competitors;
create policy "Public reads public competitors" on public.competitors
for select to anon using (public.is_public_workspace(workspace_id));

drop policy if exists "Public reads public improvement axes" on public.improvement_axes;
create policy "Public reads public improvement axes" on public.improvement_axes
for select to anon using (public.is_public_workspace(workspace_id));

drop policy if exists "Public reads public decisions" on public.decisions;
create policy "Public reads public decisions" on public.decisions
for select to anon using (public.is_public_workspace(workspace_id));

revoke all on function public.is_public_workspace(uuid) from public;
grant execute on function public.is_public_workspace(uuid) to anon, authenticated;

revoke all on public.workspaces, public.workspace_members, public.workspace_settings, public.watch_sources,
  public.watch_entries, public.competitors, public.improvement_axes, public.decisions, public.source_failures
  from anon, public;
grant usage on schema public to anon;
grant select (id, name) on public.workspaces to anon;
grant select (id, workspace_id, domains, axis_domains, updated_at) on public.workspace_settings to anon;
grant select (id, workspace_id, name, url, watch_type, country, externality, active, last_status, last_checked_at, created_at)
  on public.watch_sources to anon;
grant select (id, workspace_id, title, excerpt, author, source_name, source_date, origin_url, watch_type, country,
  externality, score_author, score_date, score_sources, score_claims, score_intent, status, created_at)
  on public.watch_entries to anon;
grant select (id, workspace_id, name, url, notes, created_at) on public.competitors to anon;
grant select (id, workspace_id, answer, domain, priority, notes, entry_ids, created_at) on public.improvement_axes to anon;
grant select (id, workspace_id, axis_id, entry_ids, decision, responsible, due_date, status, follow_up, created_at)
  on public.decisions to anon;
