-- Bank details per employee, so a salary run can be exported as an MIB
-- (Faisanet) bulk transfer sheet: UNIQUE ID, ACCOUNT NAME, BANK, ACCOUNT NO,
-- ACCOUNT CURRENCY, TRANSFER CURRENCY, AMOUNT, REMARKS.
--
-- bank_code is the receiving bank's SWIFT code as MIB expects it
-- (MADVMVMV = MIB, MALBMVMV = BML, ...). bank_account_name is the name as
-- it appears on the bank account, which can differ from the employee's name.
-- All three default to '' so existing rows and inserts keep working; the
-- export flags employees whose details are still blank.
--
-- Existing RLS policies on employees already cover the new columns.
--
-- Run after 0018_recurring_expenses.sql.

alter table employees add column bank_code text not null default '';
alter table employees add column bank_account_no text not null default '';
alter table employees add column bank_account_name text not null default '';
