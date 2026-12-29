-- The Rulebook. Safe to run more than once.
do $$ begin create type rule_type as enum ('business_rule','product_mapping','general_discount','customer_discount');
exception when duplicate_object then null; end $$;
alter type rule_type add value if not exists 'approval_rule';

create table if not exists rules (
  id              bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  type            rule_type not null,
  title           text not null,
  customer_id     bigint,          -- empty = for every customer
  industry        text,
  product_id      bigint,
  settings        jsonb not null default '{}',
  valid_from      date,
  valid_until     date,
  is_active       boolean not null default true,
  created_by      bigint,
  created_at      timestamptz not null default now(),
  unique (organization_id, id),
  check (customer_id is null or industry is null),
  check (type <> 'business_rule'     or (settings ? 'limit' and settings ? 'value')),
  check (type <> 'product_mapping'   or (product_id is not null and settings ? 'phrase')),
  check (type <> 'customer_discount' or customer_id is not null),
  check (type <> 'general_discount'  or customer_id is null),
  check (type not in ('general_discount','customer_discount')
         or coalesce((settings ->> 'percent')::numeric between 0 and 100, false)),
  foreign key (organization_id, customer_id) references customers (organization_id, id),
  foreign key (organization_id, product_id)  references products  (organization_id, id),
  foreign key (organization_id, created_by)  references users     (organization_id, id)
);
create index if not exists rules_active_idx on rules (organization_id, type) where is_active;

-- an approval rule must have at least one condition
alter table rules drop constraint if exists rules_approval_check;
alter table rules add constraint rules_approval_check check (
  type <> 'approval_rule' or
  case when jsonb_typeof(settings -> 'conditions') = 'array'
       then jsonb_array_length(settings -> 'conditions') > 0 else false end
);

-- a suggested product can now point to the rule that suggested it
alter table match_candidates drop constraint if exists match_candidates_rule_fk;
alter table match_candidates add constraint match_candidates_rule_fk
  foreign key (organization_id, rule_id) references rules (organization_id, id);
-- "found by a rule" must say which rule
alter table match_candidates drop constraint if exists match_candidates_rule_source;
alter table match_candidates add constraint match_candidates_rule_source
  check ((found_by = 'rule') = (rule_id is not null));

-- starting settings
insert into rules (organization_id, type, title, settings)
select o.id, 'business_rule', r.title, r.settings::jsonb
from organizations o cross join (values
  ('Straight-through confidence threshold 90%',     '{"limit":"match_confidence","value":90}'),
  ('Firm enquiry priority score 80',                '{"limit":"priority_firm","value":80}'),
  ('Budgetary enquiry priority score 50',           '{"limit":"priority_budgetary","value":50}'),
  ('General email priority score 30',               '{"limit":"priority_general","value":30}'),
  ('Firm quotes valid for 30 days',                 '{"limit":"valid_days_firm","value":30}'),
  ('Budgetary quotes valid for 60 days',            '{"limit":"valid_days_budgetary","value":60}'),
  ('GST rate 18%',                                  '{"limit":"gst_rate","value":18}')
) as r(title, settings)
where not exists (select 1 from rules x where x.organization_id = o.id and x.type = 'business_rule'
                    and x.settings ->> 'limit' = r.settings::jsonb ->> 'limit');

-- the 30% limit is the first approval rule
delete from rules where type = 'business_rule' and settings ->> 'limit' = 'traded_share';

insert into rules (organization_id, type, title, settings)
select o.id, 'approval_rule', 'Traded items above 30% need Director approval',
       '{"conditions":[{"fact":"traded_share","op":">","value":30}]}'
from organizations o
where not exists (select 1 from rules r where r.organization_id = o.id and r.type = 'approval_rule');