-- National ID card number per employee (e.g. A123456). BML's bulk posting
-- salary template needs it in its id_card column. Defaults to '' so
-- existing rows and inserts keep working; the BML export flags blanks.
--
-- Run after 0019_employee_bank_details.sql.

alter table employees add column if not exists id_card text not null default '';
