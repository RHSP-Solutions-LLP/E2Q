-- lets a match say it was found by the exact SKU. Safe to run more than once.
alter type match_source add value if not exists 'sku';