-- Quotations. Prices are copied in, so a sent quote never changes when the price list does. Safe to run more than once.
create table if not exists quotes (
  id               bigint generated always as identity primary key,
  organization_id  bigint not null references organizations,
  enquiry_id       bigint not null,
  version          int not null default 1,
  valid_days       int not null,
  gst_rate         numeric(5,2) not null,
  subtotal         numeric(14,2) not null,   -- after discount, before GST
  gst_amount       numeric(14,2) not null,
  grand_total      numeric(14,2) not null,
  traded_share     numeric(5,2) not null,
  approval_status  text not null default 'not_needed'
                   check (approval_status in ('not_needed','needed','pending','approved')),
  approval_reasons text[] not null default '{}',
  message          text,                     -- the words above the price table in the email
  sent_at          timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, id),
  unique (enquiry_id, version),
  foreign key (organization_id, enquiry_id) references enquiries (organization_id, id)
);

create table if not exists quote_lines (
  id               bigint generated always as identity primary key,
  organization_id  bigint not null references organizations,
  quote_id         bigint not null,
  line_item_id     bigint not null,
  product_id       bigint not null,
  sku              text not null,
  name             text not null,
  item_type        item_type not null,
  quantity         numeric(12,3) not null check (quantity > 0),
  unit             text not null,
  list_price       numeric(14,2) not null check (list_price >= 0),
  discount_percent numeric(5,2) not null default 0 check (discount_percent between 0 and 100),
  line_total       numeric(14,2) not null,
  unique (quote_id, line_item_id),
  foreign key (organization_id, quote_id)     references quotes     (organization_id, id),
  foreign key (organization_id, line_item_id) references line_items (organization_id, id),
  foreign key (organization_id, product_id)   references products   (organization_id, id)
);