-- WHAT: Creates all database types, tables, safety rules, and the enquiry reference generator function.
-- WHEN: Runs automatically once when the PostgreSQL Docker container is created for the first time.
-- USES: PostgreSQL (SQL database engine).
-- USED BY: docker-compose.yml (initial setup), db/02-seed.sql, app/api/health/route.ts, and lib/sync.ts.

-- allowed values (enum = a fixed list of valid text choices)
create type user_role as enum ('admin','sales_engineer','commercial_director');
create type user_status as enum ('invited','active','deactivated');
create type mailbox_provider as enum ('microsoft_365','gmail');
create type mailbox_status as enum ('connected','needs_reconnect','disconnected');
create type enquiry_type as enum ('catalog','general');
create type enquiry_intent as enum ('firm','budgetary');
create type enquiry_status as enum ('processing','processed','needs_clarification','awaiting_reply',
  'stp_ready','pending_approval','director_approved','director_rejected','sent','failed');
create type message_direction as enum ('incoming','outgoing');
create type message_state as enum ('received','draft','sent');

-- the company
create table organizations (
  id bigint generated always as identity primary key,
  name text not null,
  currency char(3) not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  default_price_book text not null default 'Standard',
  enquiry_year int not null default 0,
  enquiry_count int not null default 0,
  created_at timestamptz not null default now()
);

-- people who log in
create table users (
  id bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  full_name text not null,
  email text not null,
  password_hash text,
  role user_role not null,
  status user_status not null default 'invited',
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  -- unique (organization_id, id) lets other tables prove a user belongs to the same organization
  unique (organization_id, id),
  -- check rules stop invalid rows from being saved (active users must have a password hash)
  check (status <> 'active' or password_hash is not null)
);
-- Ensures no two users share the same email address, ignoring upper/lower case
create unique index users_email_key on users (lower(email));

-- the connected inbox
create table mailboxes (
  id bigint generated always as identity primary key,
  organization_id bigint not null unique references organizations,
  email_address text not null,
  provider mailbox_provider not null,
  status mailbox_status not null default 'connected',
  token_ref text,
  sync_cursor text,
  connected_by bigint not null,
  connected_at timestamptz not null default now(),
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  -- foreign key ensures connected_by points to a real user in the same organization
  foreign key (organization_id, connected_by) references users (organization_id, id)
);

-- one enquiry = one email conversation
create table enquiries (
  id bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  reference text not null,
  subject text not null,
  status enquiry_status not null default 'processing',
  type enquiry_type,
  intent enquiry_intent,
  priority int check (priority between 0 and 100),
  has_new_reply boolean not null default false,
  failure_reason text,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, reference),
  check (type is distinct from 'general' or intent is null),
  check (status <> 'failed' or failure_reason is not null)
);

-- each email
create table messages (
  id bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  enquiry_id bigint not null,
  direction message_direction not null,
  state message_state not null,
  from_name text,
  from_email text not null,
  to_email text not null,
  subject text not null,
  body text not null,
  provider_message_id text,
  sent_by bigint,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  -- prevents duplicate messages from the same email provider inside one organization (drafts with NULL are still allowed)
  unique (organization_id, provider_message_id),
  check ((direction = 'incoming') = (state = 'received')),
  check ((state = 'draft') = (sent_at is null)),
  foreign key (organization_id, enquiry_id) references enquiries (organization_id, id),
  foreign key (organization_id, sent_by) references users (organization_id, id)
);

create table attachments (
  id bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  message_id bigint not null,
  file_name text not null,
  file_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  storage_key text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, message_id) references messages (organization_id, id)
);

-- next number, e.g. INQ-2026-0001
-- Function that safely increments the company's counter (resetting to 1 each new year) and returns the formatted ID
create function next_enquiry_reference(org bigint) returns text language sql as $$
  update organizations o set
    enquiry_count = case when o.enquiry_year = y.y then o.enquiry_count + 1 else 1 end,
    enquiry_year = y.y
  from (select extract(year from now() at time zone z.timezone)::int as y
        from organizations z where z.id = org) y
  where o.id = org
  returning 'INQ-' || o.enquiry_year || '-' ||
    lpad(o.enquiry_count::text, greatest(4, length(o.enquiry_count::text)), '0')
$$;