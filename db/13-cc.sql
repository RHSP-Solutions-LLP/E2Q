-- CC recipients, email thread ids, and possible related enquiries. Safe to run more than once.
alter table messages add column if not exists cc_email text;
alter table messages add column if not exists thread_id text;
alter table enquiries add column if not exists related_enquiry_id bigint;
alter table quotes add column if not exists cc_email text;
