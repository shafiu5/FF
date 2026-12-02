-- Invoice number on each expense. MIRA's input tax statement needs the
-- supplier's invoice number for every GST claim, so it's recorded when the
-- expense is entered. The GST return app (furaaqu-tax) reads it from here.
--
-- Copies any invoice numbers already typed into the GST app
-- (gst_expense_details) so nothing is lost. Safe to re-run.
--
-- Run after 0021_vendors.sql.

alter table expenses add column if not exists invoice_no text not null default '';

do $$
begin
  if to_regclass('public.gst_expense_details') is not null then
    update expenses e set invoice_no = btrim(d.invoice_no)
    from gst_expense_details d
    where d.expense_id = e.id and btrim(d.invoice_no) <> '' and btrim(e.invoice_no) = '';
  end if;
end $$;
