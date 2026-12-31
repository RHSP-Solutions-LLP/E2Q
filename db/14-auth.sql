-- Login without passwords: test users now, Microsoft and Google later. Safe to run more than once.
alter table users drop constraint if exists users_check;

insert into users (organization_id, full_name, email, role, status) values
  (1, 'Test Admin',    'admin@test.local',    'admin',               'active'),
  (1, 'Test Sales',    'sales@test.local',    'sales_engineer',      'active'),
  (1, 'Test Director', 'director@test.local', 'commercial_director', 'active')
on conflict ((lower(email))) do nothing;