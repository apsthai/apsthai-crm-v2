-- Visa cases (owner-approved Dec 2026): the fee is charged, or free because of the student's Study Abroad or Summer case.
-- A charged case pays its staff once the money is in (Money in); a free one pays nothing.

alter table public.cases
  add column visa_fee text check (visa_fee in ('charged', 'free')),
  add column visa_free_case uuid references public.cases(id) on delete set null;
create index cases_visa_free_case_idx on public.cases (visa_free_case);

-- The choice is made only through set_visa_fee (or by linking a receipt), so its rules cannot be skipped.
create or replace function public.cases_visa_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('crm.visa', true), '') = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    if new.visa_fee is not null or new.visa_free_case is not null then raise exception 'Choose the visa fee on the case page'; end if;
  elsif new.visa_fee is distinct from old.visa_fee or (new.visa_free_case is distinct from old.visa_free_case and new.visa_free_case is not null) then
    raise exception 'Choose the visa fee on the case page';
  end if;
  return new;
end $$;
create trigger cases_visa_guard before insert or update on public.cases for each row execute function public.cases_visa_guard();

create or replace function public.set_visa_fee(p_case uuid, p_fee text, p_because uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.cases; su uuid;
begin
  select k.* into c from public.cases k join public.categories g on g.id = k.category_id where k.id = p_case and g.name_en = 'Visa' for update of k;
  if c.id is null then raise exception 'This is not a visa case'; end if;
  if not (public.is_admin() or (public.my_case(p_case) and c.overall_status in ('not_started', 'in_progress'))) then raise exception 'You are not allowed to change this'; end if;
  if p_fee is null or p_fee not in ('charged', 'free') then raise exception 'Choose Fee charged or Free'; end if;
  if p_fee = 'free' then
    if exists (select 1 from public.payments where case_id = p_case)
       or exists (select 1 from public.receivables r join public.payment_lines l on l.receivable_id = r.id where r.case_id = p_case) then
      raise exception 'Money has come in for this case, so it cannot be free';
    end if;
    if exists (select 1 from public.receivables r join public.invoice_lines il on il.receivable_id = r.id join public.invoices i on i.id = il.invoice_id
                where r.case_id = p_case and i.status <> 'cancelled') then
      raise exception 'This fee is on an invoice. Cancel the invoice first';
    end if;
    if p_because is null then
      if not public.is_admin() then raise exception 'Choose the Study Abroad or Summer case. Without one, only Admin can make it free'; end if;
    elsif not exists (select 1 from public.cases k join public.categories g on g.id = k.category_id
                       where k.id = p_because and k.student_id = c.student_id and k.overall_status <> 'fail'
                         and (g.name_en like 'Study %' or g.name_en like 'Summer %')) then
      raise exception 'Choose a Study Abroad or Summer case of the same student';
    end if;
  end if;
  perform set_config('crm.visa', 'on', true);
  update public.cases set visa_fee = p_fee, visa_free_case = case when p_fee = 'free' then p_because end where id = p_case;
  perform set_config('crm.visa', '', true);
  if p_fee = 'free' then
    -- Nothing to collect any more. A fee that was once on a cancelled invoice stays on record.
    update public.receivables r set status = 'cancelled' where r.case_id = p_case and r.type = 'service_fee' and r.status = 'expected'
       and exists (select 1 from public.invoice_lines il where il.receivable_id = r.id);
    delete from public.receivables r where r.case_id = p_case and r.type = 'service_fee' and r.status = 'expected';
  elsif c.visa_fee = 'free' then
    -- The stages already done would have made the amount to collect: make it now.
    for su in select id from public.stage_updates where case_id = p_case and status = 'completed' and approval <> 'pending' order by date loop
      perform public.create_receivables(su);
    end loop;
  end if;
end $$;
revoke execute on function public.set_visa_fee(uuid, text, uuid) from public, anon;
grant execute on function public.set_visa_fee(uuid, text, uuid) to authenticated;

-- What the case page shows about money, also to the case's staff: this case's part only, never the payer.
create or replace function public.visa_money(p_case uuid)
returns table (receipt_no text, date date, amount numeric, without_vat numeric, pay_date date, paid boolean)
language sql stable security definer set search_path = '' as $$
  select r.receipt_no, p.received_date, p.received_thb + p.wht_thb, p.revenue_ex_vat, x.pay_date, x.paid
    from public.payments p left join public.receipts r on r.id = p.receipt_id
    left join lateral (select max(po.pay_date) as pay_date, bool_and(po.status = 'paid') as paid
                         from public.payment_lines l join public.payout_lines pl on pl.payment_line_id = l.id and pl.line_type = 'commission'
                         join public.payouts po on po.id = pl.payout_id where l.payment_id = p.id) x on true
   where (public.is_admin() or public.is_viewer() or public.my_case_ever(p_case))
     and (p.case_id = p_case or exists (select 1 from public.payment_lines l join public.receivables v on v.id = l.receivable_id where l.payment_id = p.id and v.case_id = p_case))
   order by p.received_date, r.receipt_no
$$;
revoke execute on function public.visa_money(uuid) from public, anon;
grant execute on function public.visa_money(uuid) to authenticated;

-- A receipt linked to a visa case means the fee is charged. A free case must be changed first.
create or replace function public.payments_visa_case() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f text;
begin
  if new.case_id is null then return new; end if;
  select visa_fee into f from public.cases where id = new.case_id;
  if f = 'free' then raise exception 'This visa case is marked Free. Change it to Fee charged on the case first'; end if;
  if f is null then
    perform set_config('crm.visa', 'on', true);
    update public.cases set visa_fee = 'charged' where id = new.case_id;
    perform set_config('crm.visa', '', true);
  end if;
  return new;
end $$;
revoke execute on function public.payments_visa_case() from public, anon, authenticated;
create trigger payments_visa_case before insert or update of case_id on public.payments for each row execute function public.payments_visa_case();

-- Approving: the fee must be chosen first.
CREATE OR REPLACE FUNCTION public.approve_success(p_stage_update_id uuid, p_approve boolean, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare su public.stage_updates; c public.cases; missing text;
begin
  if not public.is_admin() then raise exception 'Only admin can approve'; end if;
  select * into su from public.stage_updates where id = p_stage_update_id for update;
  if su.approval is distinct from 'pending' then raise exception 'Nothing pending on this stage update'; end if;
  select * into c from public.cases where id = su.case_id;

  if not p_approve then
    if length(btrim(coalesce(p_note, ''))) = 0 then raise exception 'Write why it is rejected'; end if;
    update public.stage_updates set status = 'in_progress', approval = 'not_required', approval_note = btrim(p_note) where id = su.id;
    insert into public.change_log(table_name, row_id, action, new_value, changed_by)
      values ('stage_updates', su.id, 'reject', btrim(p_note), public.current_staff_id());
    return;
  end if;

  if c.visa_fee is null and exists (select 1 from public.categories where id = c.category_id and name_en = 'Visa') then
    raise exception 'Choose Fee charged or Free on the case before approving';
  end if;

  select string_agg(distinct coalesce(sc.name, pa.name, 'a school'), ', ') into missing
  from public.applications ap
  join public.products p on p.id = ap.product_id
  join public.income_terms it on it.product_id = ap.product_id and it.rate_pct is not null
  left join public.schools sc on sc.id = p.school_id
  left join public.partners pa on pa.id = p.partner_id
  where ap.case_id = c.id and (su.application_id is null or ap.id = su.application_id)
    and ap.result not in ('rejected', 'withdrawn') and ap.commissionable_fee is null;
  if missing is not null then raise exception 'Enter the fee for % before approving', missing; end if;

  update public.stage_updates set approval = 'approved', approved_by = public.current_staff_id(), approved_at = now(), approval_note = null
   where id = su.id;
  if su.application_id is not null then
    update public.applications set result = 'enrolled', enrolled_date = su.date where id = su.application_id;
  end if;
  -- Closing the case also splits its points among the current staff (trigger on cases is not needed: done here).
  update public.cases set overall_status = 'success', closed_date = su.date where id = c.id;
  perform public.create_receivables(su.id);
  delete from public.points_ledger where case_id = c.id;
  insert into public.points_ledger (case_id, staff_id, points, date)
  select c.id, cs.staff_id, round(k.points / count(*) over (), 2), su.date
  from public.case_staff cs join public.categories k on k.id = c.category_id
  where cs.case_id = c.id and cs.end_date is null and coalesce(k.points, 0) > 0;
  insert into public.change_log(table_name, row_id, action, changed_by)
    values ('stage_updates', su.id, 'approve', public.current_staff_id());
end $function$;

-- A free case has nothing to collect, whatever stage is done.
CREATE OR REPLACE FUNCTION public.create_receivables(p_stage_update_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  su public.stage_updates; c public.cases; st public.students;
  a record; t record; n int := 0; base date; anchor date; due date; k int; total int;
begin
  select * into su from public.stage_updates where id = p_stage_update_id;
  select * into c from public.cases where id = su.case_id;
  if c.visa_fee = 'free' then return 0; end if;
  select * into st from public.students where id = c.student_id;
  base := su.date;
  anchor := date_trunc('month', coalesce(c.intake, su.date))::date;
  for a in
    select ap.*, p.school_id, p.partner_id, sc.default_currency
    from public.applications ap
    join public.products p on p.id = ap.product_id
    left join public.schools sc on sc.id = p.school_id
    where ap.case_id = c.id
      and (su.application_id is null or ap.id = su.application_id)
      and ap.result not in ('rejected','withdrawn')
  loop
    select count(*) into total from public.income_terms where product_id = a.product_id;
    for t in
      select it.* from public.income_terms it
      where it.product_id = a.product_id
        and (it.trigger_stage_id = su.stage_id
             or (it.trigger_stage_id is null and exists (
                   select 1 from public.income_terms f
                   where f.product_id = a.product_id and f.trigger_stage_id = su.stage_id)))
        and not exists (select 1 from public.receivables r
                        where r.application_id = a.id and r.income_term_id = it.id)
      order by it.seq
    loop
      select count(*) into k from public.income_terms where product_id = a.product_id and seq <= t.seq;
      due := null;
      if t.bill_month is not null then
        due := make_date(extract(year from anchor)::int, t.bill_month, 1);
        if due < anchor then due := (due + interval '1 year')::date; end if;
      end if;
      insert into public.receivables
        (type, payer_type, school_id, partner_id, payer_name, case_id, application_id, income_term_id,
         amount, currency, expected_date, follow_up_on, follow_up_note)
      values (
        t.type,
        case when t.payer_type = 'school' and a.school_id is null then 'partner' else t.payer_type end,
        case when t.payer_type = 'school' then a.school_id end,
        case when t.payer_type = 'partner' then t.payer_partner_id
             when t.payer_type = 'school' and a.school_id is null then a.partner_id end,
        case when t.payer_type = 'individual'
             then coalesce(c.applicant_name, nullif(trim(coalesce(st.firstname,'') || ' ' || coalesce(st.lastname,'')), ''), st.codename) end,
        c.id, a.id, t.id,
        coalesce(t.amount, round(a.commissionable_fee * t.rate_pct / 100, 2), 0),
        coalesce(t.currency, a.currency, a.default_currency, 'THB'),
        coalesce(due, (base + make_interval(years => coalesce(t.year_offset, 0))
              + case when t.type = 'commission' then interval '60 days' else interval '0' end)::date),
        due,
        case when total > 1 then format('Instalment %s of %s', k, total) end
      );
      n := n + 1;
    end loop;
  end loop;
  return n;
end $function$;

-- Expected income: a free visa case brings nothing.
create or replace view public.v_cashflow with (security_invoker = true) as
 SELECT date_trunc('month'::text, r.expected_date::timestamp with time zone)::date AS month,
    'confirmed'::text AS kind,
    c.category_id,
    r.payer_type,
    COALESCE(sc.name, pa.name, r.payer_name) AS payer,
    round(r.amount *
        CASE
            WHEN r.currency = 'THB'::text THEN 1::numeric
            ELSE COALESCE(x.rate_thb, 0::numeric)
        END, 2) AS amount_thb,
    x.rate_thb IS NULL AND r.currency <> 'THB'::text AS missing_rate,
    r.case_id
   FROM receivables r
     LEFT JOIN cases c ON c.id = r.case_id
     LEFT JOIN schools sc ON sc.id = r.school_id
     LEFT JOIN partners pa ON pa.id = r.partner_id
     LEFT JOIN v_latest_rate x ON x.currency = r.currency
  WHERE r.status = ANY (ARRAY['expected'::text, 'invoiced'::text, 'partially_paid'::text])
UNION ALL
 SELECT c.intake AS month,
    'weighted'::text AS kind,
    c.category_id,
    NULL::text AS payer_type,
    NULL::text AS payer,
    round(p.estimated_value * p.probability_pct / 100::numeric *
        CASE
            WHEN COALESCE(p.estimated_currency, 'THB'::text) = 'THB'::text THEN 1::numeric
            ELSE COALESCE(x.rate_thb, 0::numeric)
        END, 2) AS amount_thb,
    p.estimated_currency IS NOT NULL AND p.estimated_currency <> 'THB'::text AND x.rate_thb IS NULL AS missing_rate,
    c.id AS case_id
   FROM cases c
     JOIN v_case_progress p ON p.case_id = c.id
     LEFT JOIN v_latest_rate x ON x.currency = p.estimated_currency
  WHERE (c.overall_status = ANY (ARRAY['not_started'::text, 'in_progress'::text])) AND c.visa_fee IS DISTINCT FROM 'free'::text AND NOT (EXISTS ( SELECT 1
           FROM receivables r
          WHERE r.case_id = c.id AND r.status <> 'cancelled'::text));
