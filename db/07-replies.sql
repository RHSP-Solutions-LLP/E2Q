-- which customer replies the AI has read. Safe to run more than once.
alter table messages add column if not exists ai_read_at timestamptz;
alter table messages add column if not exists ai_attempts int not null default 0;