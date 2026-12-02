-- Vendors: one list of the businesses expenses are paid to, with their GST
-- TIN (e.g. 1234567GST501). MIRA's input tax statement needs the supplier
-- TIN for every GST claim, so the TIN is kept here once instead of on each
-- expense. The GST return app (furaaqu-tax) reads the same table.
--
-- Expenses still store the vendor as free text (expenses.vendor); a vendor
-- matches an expense by name, ignoring case and surrounding spaces.
--   * Saving an expense or recurring expense adds its vendor here if new.
--   * Renaming a vendor renames it on its expenses too.
--   * merge_vendor() folds a duplicate spelling into another vendor.
--
-- Applied to the live database on 2026-12-02 (where the table began as the
-- GST app's gst_suppliers and was renamed); written here so a fresh
-- database ends up the same. Safe to re-run.
--
-- Run after 0020_employee_id_card.sql.

create table if not exists vendors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default my_effective_owner_id() references auth.users(id),
  name text not null check (btrim(name) <> ''),
  tin text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists vendors_owner_name_key on vendors (owner_id, lower(btrim(name)));
create index if not exists vendors_owner_id_idx on vendors (owner_id);

alter table vendors enable row level security;
drop policy if exists vendors_select on vendors;
drop policy if exists vendors_insert on vendors;
drop policy if exists vendors_update on vendors;
drop policy if exists vendors_delete on vendors;
create policy vendors_select on vendors for select using (has_account_access(owner_id));
create policy vendors_insert on vendors for insert with check (has_write_access(owner_id));
create policy vendors_update on vendors for update using (has_write_access(owner_id)) with check (has_write_access(owner_id));
create policy vendors_delete on vendors for delete using (has_write_access(owner_id));

-- Save each new vendor typed on an expense.
create or replace function save_expense_vendor() returns trigger
language plpgsql set search_path = public as $$
begin
  if btrim(coalesce(new.vendor, '')) <> '' then
    insert into vendors (owner_id, name) values (new.owner_id, btrim(new.vendor))
    on conflict (owner_id, lower(btrim(name))) do nothing;
  end if;
  return new;
end $$;

drop trigger if exists expenses_save_vendor on expenses;
create trigger expenses_save_vendor after insert or update of vendor on expenses
  for each row execute function save_expense_vendor();
drop trigger if exists recurring_expenses_save_vendor on recurring_expenses;
create trigger recurring_expenses_save_vendor after insert or update of vendor on recurring_expenses
  for each row execute function save_expense_vendor();

-- Renaming a vendor renames it on its expenses too.
create or replace function rename_vendor_expenses() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.name is distinct from old.name then
    update expenses set vendor = new.name
      where owner_id = new.owner_id and lower(btrim(vendor)) = lower(btrim(old.name));
    update recurring_expenses set vendor = new.name
      where owner_id = new.owner_id and lower(btrim(vendor)) = lower(btrim(old.name));
  end if;
  return new;
end $$;

drop trigger if exists vendors_rename_expenses on vendors;
create trigger vendors_rename_expenses after update of name on vendors
  for each row execute function rename_vendor_expenses();

-- Fold one vendor into another: moves its expenses, keeps a TIN if the
-- target has none, then deletes it.
create or replace function merge_vendor(from_id uuid, into_id uuid) returns void
language plpgsql set search_path = public as $$
declare f vendors; t vendors;
begin
  select * into f from vendors where id = from_id;
  select * into t from vendors where id = into_id;
  if f.id is null or t.id is null then raise exception 'Vendor not found'; end if;
  if f.owner_id <> t.owner_id then raise exception 'Vendors belong to different accounts'; end if;
  if f.id = t.id then return; end if;
  update expenses set vendor = t.name
    where owner_id = f.owner_id and lower(btrim(vendor)) = lower(btrim(f.name));
  update recurring_expenses set vendor = t.name
    where owner_id = f.owner_id and lower(btrim(vendor)) = lower(btrim(f.name));
  if btrim(t.tin) = '' and btrim(f.tin) <> '' then
    update vendors set tin = f.tin, updated_at = now() where id = t.id;
  end if;
  delete from vendors where id = f.id;
end $$;

-- Backfill from existing expenses, using each vendor's most common spelling.
insert into vendors (owner_id, name)
select distinct on (owner_id, lower(btrim(vendor))) owner_id, btrim(vendor)
from (
  select owner_id, vendor, count(*) over (partition by owner_id, btrim(vendor)) n
  from (select owner_id, vendor from expenses union all select owner_id, vendor from recurring_expenses) a
  where btrim(vendor) <> ''
) s
order by owner_id, lower(btrim(vendor)), n desc, btrim(vendor)
on conflict (owner_id, lower(btrim(name))) do nothing;

-- Live updates for the Vendors tab.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'vendors'
  ) then
    alter publication supabase_realtime add table public.vendors;
  end if;
end $$;
