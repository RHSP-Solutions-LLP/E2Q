-- WHAT: Inserts starter test data (one company and one admin user) into the empty database.
-- WHEN: Runs automatically once when PostgreSQL starts for the first time, right after 01-schema.sql.
-- USES: organizations and users tables created by db/01-schema.sql.
-- USED BY: docker-compose.yml (initial setup), app/api/health/route.ts, and lib/sync.ts (expects organization_id 1).

insert into organizations (name) values ('Precision Mfg');
insert into users (organization_id, full_name, email, role)
values (1, 'Rohan Mehta', 'admin@precisionmfg.test', 'admin');