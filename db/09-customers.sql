-- Fields for managing customers on screen, and for Zoho CRM later. Safe to run more than once.
alter table customers add column if not exists is_active boolean not null default true;
alter table customers add column if not exists updated_at timestamptz not null default now();
alter table customers add column if not exists crm_id text; -- the customer's id in Zoho, once synced