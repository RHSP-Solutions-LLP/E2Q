-- Tables for what the AI reads out of an email. Safe to run more than once.
do $$ begin
  create type customer_source as enum ('import', 'enquiry');
exception when duplicate_object then null; end $$;

-- the company asking
create table if not exists customers (
  id              bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  import_id       bigint,          -- filled later by Excel upload
  name            text not null,
  account_number  text,
  address         text,
  industry        text,
  price_book      text,
  email_domain    text,
  source          customer_source not null,
  created_at      timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, account_number)
);

-- the person at that company
create table if not exists contacts (
  id              bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  customer_id     bigint not null,
  name            text not null,
  email           text not null,
  phone           text,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, customer_id) references customers (organization_id, id)
);
create unique index if not exists contacts_email_key on contacts (organization_id, lower(email));

-- link each enquiry to its company and person
alter table enquiries add column if not exists customer_id bigint;
alter table enquiries add column if not exists contact_id bigint;
alter table enquiries add column if not exists attempts int not null default 0; -- AI retries
alter table enquiries drop constraint if exists enquiries_customer_fk;
alter table enquiries add constraint enquiries_customer_fk
  foreign key (organization_id, customer_id) references customers (organization_id, id);
alter table enquiries drop constraint if exists enquiries_contact_fk;
alter table enquiries add constraint enquiries_contact_fk
  foreign key (organization_id, contact_id) references contacts (organization_id, id);

-- the products asked for
create table if not exists line_items (
  id               bigint generated always as identity primary key,
  organization_id  bigint not null references organizations,
  enquiry_id       bigint not null,
  position         int not null,
  customer_text    text not null,
  quantity         numeric(12,3) check (quantity > 0), -- empty if the customer did not say
  unit             text not null default 'pcs',
  missing_detail   text,
  product_id       bigint,         -- filled later by product matching
  match_confidence numeric(5,2) check (match_confidence between 0 and 100),
  confirmed_by     bigint,
  confirmed_at     timestamptz,
  created_at       timestamptz not null default now(),
  unique (organization_id, id),
  unique (enquiry_id, position),
  foreign key (organization_id, enquiry_id) references enquiries (organization_id, id)
);

-- proof of each value, plus delivery date, address, terms
create table if not exists extracted_fields (
  id              bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  enquiry_id      bigint not null,
  field           text not null,
  value           text not null,
  message_id      bigint,
  attachment_id   bigint,
  line_item_id    bigint,
  quoted_text     text,
  confidence      numeric(5,2) check (confidence between 0 and 100),
  created_at      timestamptz not null default now(),
  foreign key (organization_id, enquiry_id)    references enquiries   (organization_id, id),
  foreign key (organization_id, message_id)    references messages    (organization_id, id),
  foreign key (organization_id, attachment_id) references attachments (organization_id, id),
  foreign key (organization_id, line_item_id)  references line_items  (organization_id, id)
);