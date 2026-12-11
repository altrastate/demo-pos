-- Adds product photos to an existing Hearth & Crumb database.
-- Run in Supabase: SQL Editor → New query → paste → Run. Safe to run more than once.
alter table public.products add column if not exists image text default '';
-- Then run the full supabase/schema.sql again: it replaces product_save so photos can be saved.
-- (schema.sql is safe to re-run; it keeps your products, orders and staff.)