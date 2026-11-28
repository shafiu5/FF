-- Recurring expenses: templates for bills that repeat (rent, insurance,
-- licences, subscriptions…). Each template says how often it repeats and
-- whether it carries tax. When one falls due the app offers a one-tap
-- "Log expense", which creates a normal row in `expenses` (with the tax
-- split worked out at that moment's rate) and moves `next_due` forward.
--
-- Nothing is created automatically — a due template just waits to be
-- logged, so a bill whose amount changed can be corrected first.
--
-- expenses.recurring_expense_id links a logged expense back to its template.
-- The unique index below makes it impossible to log the same template twice
-- for the same due date, even if two phones tap the button at once.
--
-- Run after 0017_realtime.sql.

create table recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default my_effective_owner_id() references auth.users(id),
  vessel_id uuid references vessels(id) on delete set null,
  category text not null,
  vendor text not null default '',
  notes text not null default '',
  amount numeric not null check (amount > 0),
  has_tax boolean not null default false,
  frequency text not null check (frequency in ('weekly', 'monthly', 'quarterly', 'yearly')),
  -- Day of month the bill is meant to fall on (monthly/quarterly/yearly), so
  -- a bill due on the 31st goes Feb 28 → Mar 31 rather than drifting to the 28th.
  anchor_day smallint not null default 1 check (anchor_day between 1 and 31),
  next_due date not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index recurring_expenses_owner_idx on recurring_expenses(owner_id);
create index recurring_expenses_due_idx on recurring_expenses(next_due) where active;

alter table recurring_expenses enable row level security;
create policy recurring_expenses_select on recurring_expenses for select using (has_account_access(owner_id));
create policy recurring_expenses_insert on recurring_expenses for insert with check (has_write_access(owner_id));
create policy recurring_expenses_update on recurring_expenses for update using (has_write_access(owner_id)) with check (has_write_access(owner_id));
create policy recurring_expenses_delete on recurring_expenses for delete using (has_write_access(owner_id));

alter table expenses
  add column recurring_expense_id uuid references recurring_expenses(id) on delete set null;

create unique index expenses_recurring_once_per_date
  on expenses(recurring_expense_id, expense_date)
  where recurring_expense_id is not null;

-- Live updates for the new table.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'recurring_expenses'
  ) then
    alter publication supabase_realtime add table public.recurring_expenses;
  end if;
end $$;
