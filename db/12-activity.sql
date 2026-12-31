-- Who did what on an enquiry, and when
create table if not exists activity_log (
  id bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  enquiry_id bigint not null,
  user_name text not null,
  action text not null,
  detail text,
  created_at timestamptz not null default now(),
  foreign key (organization_id, enquiry_id) references enquiries (organization_id, id) on delete cascade
);
create index if not exists activity_log_enquiry on activity_log (organization_id, enquiry_id, id);

-- the "valid till" date you pick; empty means the Rulebook's number of days
alter table quotes add column if not exists valid_until date;