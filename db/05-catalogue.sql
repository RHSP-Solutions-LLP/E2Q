-- Products, prices and the upload log. Safe to run more than once.
create extension if not exists vector;

do $$ begin create type import_kind as enum ('products','pricing','customers','stock');
exception when duplicate_object then null; end $$;
do $$ begin create type item_type as enum ('manufactured','traded');
exception when duplicate_object then null; end $$;

-- one row per uploaded file
create table if not exists imports (
  id              bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  kind            import_kind not null,
  file_name       text not null,
  storage_key     text not null,
  imported_count  int not null default 0,
  skipped_count   int not null default 0,
  imported_by     bigint not null,
  created_at      timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, imported_by) references users (organization_id, id)
);

-- every row we refused, and why
create table if not exists import_skipped_rows (
  id              bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  import_id       bigint not null,
  row_number      int not null,
  identifier      text,
  reason          text not null,
  created_at      timestamptz not null default now(),
  foreign key (organization_id, import_id) references imports (organization_id, id)
);

create table if not exists products (
  id              bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  import_id       bigint,
  sku             text not null check (sku ~ '^[0-9]{8,10}$'),
  name            text not null,
  category        text,
  item_type       item_type not null,
  unit            text not null default 'pcs',
  specs           jsonb not null default '{}',
  embedding       vector(768),     -- filled later for matching
  lead_time_days  int check (lead_time_days >= 0),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, sku),   -- no duplicate products
  foreign key (organization_id, import_id) references imports (organization_id, id)
);

create table if not exists product_prices (
  id              bigint generated always as identity primary key,
  organization_id bigint not null references organizations,
  import_id       bigint,
  product_id      bigint not null,
  price_book      text not null,
  list_price      numeric(14,2) not null check (list_price >= 0),
  valid_from      date not null default current_date,
  valid_until     date,
  created_at      timestamptz not null default now(),
  unique (product_id, price_book, valid_from), -- no duplicate prices
  check (valid_until is null or valid_until >= valid_from),
  foreign key (organization_id, import_id)  references imports  (organization_id, id),
  foreign key (organization_id, product_id) references products (organization_id, id)
);

-- connect the tables we made earlier
alter table customers drop constraint if exists customers_import_fk;
alter table customers add constraint customers_import_fk
  foreign key (organization_id, import_id) references imports (organization_id, id);
alter table line_items drop constraint if exists line_items_product_fk;
alter table line_items add constraint line_items_product_fk
  foreign key (organization_id, product_id) references products (organization_id, id);