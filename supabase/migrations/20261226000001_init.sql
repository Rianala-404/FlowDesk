-- Schéma FlowDesk : espaces, équipe, processus versionnés, demandes, notifications.

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  password_hash text not null,
  email_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index users_email_lower_idx on public.users (lower(email));

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id uuid not null references public.users (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index sessions_user_idx on public.sessions (user_id);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  is_admin boolean not null default false,
  is_persona boolean not null default false,
  manager_id uuid references public.memberships (id) on delete set null,
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id),
  constraint memberships_manager_not_self check (manager_id is null or manager_id <> id)
);

create index memberships_org_idx on public.memberships (organization_id);
create index memberships_user_idx on public.memberships (user_id);
create index memberships_manager_idx on public.memberships (manager_id);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index roles_org_name_idx on public.roles (organization_id, lower(name)) where archived_at is null;

create table public.membership_roles (
  membership_id uuid not null references public.memberships (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete cascade,
  primary key (membership_id, role_id)
);

create index membership_roles_role_idx on public.membership_roles (role_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null,
  name text not null,
  role_ids uuid[] not null default '{}',
  is_admin boolean not null default false,
  token_hash text not null unique,
  invited_by uuid references public.users (id) on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index invitations_org_idx on public.invitations (organization_id);

create table public.email_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  type text not null check (type in ('verify_email', 'reset_password')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index email_tokens_user_idx on public.email_tokens (user_id, type);

create table public.processes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  prefix text not null check (prefix ~ '^[A-Z]{2,6}$'),
  created_by uuid references public.memberships (id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index processes_org_prefix_idx on public.processes (organization_id, prefix);
create index processes_org_idx on public.processes (organization_id);

create table public.process_versions (
  id uuid primary key default gen_random_uuid(),
  process_id uuid not null references public.processes (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  version_number integer not null check (version_number > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  form_schema jsonb not null,
  workflow jsonb not null,
  created_by uuid references public.memberships (id) on delete set null,
  published_by uuid references public.memberships (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (process_id, version_number)
);

create unique index process_versions_one_draft_idx on public.process_versions (process_id) where status = 'draft';
create unique index process_versions_one_published_idx on public.process_versions (process_id) where status = 'published';
create index process_versions_org_idx on public.process_versions (organization_id);

create table public.reference_counters (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  prefix text not null,
  year integer not null,
  last_value integer not null default 0,
  primary key (organization_id, prefix, year)
);

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  process_id uuid not null references public.processes (id) on delete cascade,
  version_id uuid not null references public.process_versions (id) on delete cascade,
  reference text,
  requester_membership_id uuid not null references public.memberships (id) on delete cascade,
  title text not null default '',
  data jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'pending', 'in_progress', 'approved', 'refused')),
  engine_state jsonb not null default '{"tokens":[]}'::jsonb,
  revision integer not null default 0,
  submitted_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, reference)
);

create index requests_org_status_idx on public.requests (organization_id, status);
create index requests_org_requester_idx on public.requests (organization_id, requester_membership_id, created_at desc);
create index requests_org_process_idx on public.requests (organization_id, process_id, submitted_at desc);
create index requests_version_idx on public.requests (version_id);

create table public.request_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  request_id uuid not null references public.requests (id) on delete cascade,
  node_id text not null,
  node_label text not null,
  assignment_type text not null check (assignment_type in ('member', 'role', 'requester_manager', 'fallback_admin')),
  assignee_membership_id uuid references public.memberships (id) on delete cascade,
  assignee_role_id uuid references public.roles (id) on delete cascade,
  fallback boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'refused', 'cancelled')),
  resolved_by uuid references public.memberships (id) on delete set null,
  resolved_at timestamptz,
  comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index request_tasks_request_idx on public.request_tasks (request_id);
create index request_tasks_assignee_idx on public.request_tasks (organization_id, status, assignee_membership_id);
create index request_tasks_role_idx on public.request_tasks (organization_id, status, assignee_role_id);
create unique index request_tasks_pending_node_idx on public.request_tasks (request_id, node_id) where status = 'pending';

create table public.request_events (
  id bigserial primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  request_id uuid not null references public.requests (id) on delete cascade,
  actor_membership_id uuid references public.memberships (id) on delete set null,
  type text not null,
  node_id text,
  label text,
  comment text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index request_events_request_idx on public.request_events (request_id, id);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  request_id uuid not null references public.requests (id) on delete cascade,
  field_id text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0),
  content bytea not null,
  uploaded_by uuid references public.memberships (id) on delete set null,
  created_at timestamptz not null default now()
);

create index attachments_request_idx on public.attachments (request_id);
create index attachments_org_idx on public.attachments (organization_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  recipient_membership_id uuid not null references public.memberships (id) on delete cascade,
  type text not null,
  request_id uuid references public.requests (id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_recipient_idx on public.notifications (recipient_membership_id, created_at desc);
create index notifications_unread_idx on public.notifications (recipient_membership_id) where read_at is null;

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  to_email text not null,
  to_name text,
  subject text not null,
  html text not null,
  text text not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  last_error text,
  provider_message_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  next_attempt_at timestamptz not null default now()
);

create index email_outbox_pending_idx on public.email_outbox (status, next_attempt_at);

create table public.sandbox_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

-- Défense en profondeur : aucune table n’est exposée directement via l’API REST
-- de Supabase. Les accès passent par l’API, qui contrôle l’appartenance à l’espace.
alter table public.organizations enable row level security;
alter table public.users enable row level security;
alter table public.sessions enable row level security;
alter table public.memberships enable row level security;
alter table public.roles enable row level security;
alter table public.membership_roles enable row level security;
alter table public.invitations enable row level security;
alter table public.email_tokens enable row level security;
alter table public.processes enable row level security;
alter table public.process_versions enable row level security;
alter table public.reference_counters enable row level security;
alter table public.requests enable row level security;
alter table public.request_tasks enable row level security;
alter table public.request_events enable row level security;
alter table public.attachments enable row level security;
alter table public.notifications enable row level security;
alter table public.email_outbox enable row level security;
alter table public.sandbox_sessions enable row level security;

do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on all tables in schema public from %I', role_name);
      execute format('revoke all on all sequences in schema public from %I', role_name);
    end if;
  end loop;
end $$;
