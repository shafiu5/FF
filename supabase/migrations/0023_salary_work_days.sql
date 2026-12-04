-- Pro-rated salaries: employees get a start date and a resignation date
-- (last working day), and each salary slip records how many days of a
-- 30-day month it pays for. Basic salary and food/phone allowances on a
-- slip stay as the full monthly rates; the app pays rate × days / 30.
-- Existing slips default to 30 days, so past totals don't change.
-- Run after 0022_expense_invoice_no.sql.

alter table employees
  add column start_date date,
  add column resign_date date,
  add constraint employees_resign_after_start
    check (resign_date is null or start_date is null or resign_date >= start_date);

alter table salary_slips
  add column days_worked smallint not null default 30 check (days_worked between 0 and 30);
