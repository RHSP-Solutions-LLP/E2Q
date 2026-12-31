-- Audit log for mailbox connect and disconnect actions. Safe to run more than once.
create table if not exists mailbox_audit (
  id bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  user_id bigint not null references users,
  user_name text not null,
  action text not null check (action in ('connected', 'disconnected')),
  provider mailbox_provider not null,
  email_address text not null,
  created_at timestamptz not null default now()
);
create index if not exists mailbox_audit_org_idx on mailbox_audit (organization_id, id desc);
