-- The products found for each enquiry item. Safe to run more than once.
do $$ begin create type match_source as enum ('ai','rule');
exception when duplicate_object then null; end $$;

create table if not exists match_candidates (
  id              bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  line_item_id    bigint not null,
  product_id      bigint not null,
  confidence      numeric(5,2) not null check (confidence between 0 and 100),
  found_by        match_source not null,
  rule_id         bigint,          -- used later by the Rulebook
  created_at      timestamptz not null default now(),
  unique (line_item_id, product_id),
  foreign key (organization_id, line_item_id) references line_items (organization_id, id),
  foreign key (organization_id, product_id)   references products   (organization_id, id)
);

-- makes the search by meaning fast
create index if not exists products_embedding_idx on products using hnsw (embedding vector_cosine_ops);