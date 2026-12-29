-- Admin, Pay dates (owner, 28 Dec 2026). One row per month of money in; the 3-month round that ends in a month is always paid
-- with that month's team round, so it follows by itself and is never typed. All writing goes through these three functions.

-- Change the pay dates of a month. Amounts not checked yet move with it; once somebody is checked or paid the date stays.
create function public.save_pay_dates(p_month date, p_team date, p_partner date) returns void
language plpgsql security definer set search_path to '' as $$
declare r public.payout_schedules; prv public.payout_schedules; nxt public.payout_schedules; old_partner date;
begin
  if not public.is_admin() then raise exception 'Only admin can change pay dates'; end if;
  lock table public.payout_schedules, public.payouts in share row exclusive mode;
  select * into r from public.payout_schedules where cycle = 'next_month' and period_start = p_month;
  if r.id is null then raise exception 'This month has no pay dates yet'; end if;
  if p_team is null or p_partner is null then raise exception 'Choose both dates'; end if;
  old_partner := coalesce(r.partner_pay_date, r.pay_date);
  if p_team <> r.pay_date and exists (select 1 from public.payouts where recipient_type = 'staff' and pay_date = r.pay_date and status <> 'draft') then
    raise exception 'Somebody in the team is already checked or paid in this round, so its pay date cannot change';
  end if;
  if p_partner <> old_partner and exists (select 1 from public.payouts where recipient_type = 'partner' and pay_date = old_partner and status <> 'draft') then
    raise exception 'A partner is already checked or paid in this round, so its pay date cannot change';
  end if;
  if p_team <= r.period_end or p_partner <= r.period_end then
    raise exception 'The pay date must be after %', to_char(r.period_end, 'FMDD Mon YYYY');
  end if;
  -- Rounds are told apart by their pay date, so two can never share one, and they stay in order.
  select * into prv from public.payout_schedules where cycle = 'next_month' and period_start < p_month order by period_start desc limit 1;
  select * into nxt from public.payout_schedules where cycle = 'next_month' and period_start > p_month order by period_start limit 1;
  if p_team <= prv.pay_date or p_partner <= coalesce(prv.partner_pay_date, prv.pay_date) then
    raise exception 'The pay date must be after the one of %', to_char(prv.period_start, 'Mon YYYY');
  end if;
  if p_team >= nxt.pay_date or p_partner >= coalesce(nxt.partner_pay_date, nxt.pay_date) then
    raise exception 'The pay date must be before the one of %', to_char(nxt.period_start, 'Mon YYYY');
  end if;
  update public.payouts set pay_date = p_team where recipient_type = 'staff' and pay_date = r.pay_date and p_team <> r.pay_date;
  update public.payouts set pay_date = p_partner where recipient_type = 'partner' and pay_date = old_partner and p_partner <> old_partner;
  update public.payout_schedules set pay_date = p_team, partner_pay_date = p_partner where id = r.id;
  update public.payout_schedules set pay_date = p_team, partner_pay_date = p_team where cycle = 'quarterly' and period_end = r.period_end;
end $$;

-- Add the next months with the usual dates: team on the 1st, two months later; partners on the last day of the next month;
-- money of November on 28 Dec and 27 Dec.
create function public.add_pay_months(p_count int) returns void
language plpgsql security definer set search_path to '' as $$
declare m date; team date; partner date;
begin
  if not public.is_admin() then raise exception 'Only admin can add pay dates'; end if;
  if p_count is null or p_count not between 1 and 12 then raise exception 'Add 1 to 12 months at a time'; end if;
  lock table public.payout_schedules in share row exclusive mode;
  for i in 1..p_count loop
    select (max(period_start) + interval '1 month')::date into m from public.payout_schedules where cycle = 'next_month';
    if m > public.today_bangkok() + interval '3 years' then raise exception 'Pay dates can be set up to 3 years ahead'; end if;
    team := (m + interval '2 months')::date;
    partner := team - 1;
    if extract(month from m) = 11 then
      team := (m + interval '1 month')::date + 27;
      partner := team - 1;
    end if;
    insert into public.payout_schedules (cycle, period_start, period_end, pay_date, partner_pay_date)
    values ('next_month', m, (m + interval '1 month')::date - 1, team, partner);
    if extract(month from m) in (1, 4, 7, 10) then
      insert into public.payout_schedules (cycle, period_start, period_end, pay_date, partner_pay_date)
      values ('quarterly', (m - interval '2 months')::date, (m + interval '1 month')::date - 1, team, team)
      on conflict (cycle, period_start) do update set pay_date = excluded.pay_date, partner_pay_date = excluded.partner_pay_date;
    end if;
  end loop;
end $$;

-- Only the last month can be deleted, so there is never a gap, and only while it is still ahead and nothing is in its rounds.
create function public.delete_last_pay_month(p_month date) returns void
language plpgsql security definer set search_path to '' as $$
declare r public.payout_schedules;
begin
  if not public.is_admin() then raise exception 'Only admin can delete pay dates'; end if;
  lock table public.payout_schedules, public.payouts in share row exclusive mode;
  select * into r from public.payout_schedules where cycle = 'next_month' order by period_start desc limit 1;
  if r.id is null or r.period_start <> p_month then raise exception 'Only the last month can be deleted'; end if;
  if r.period_start <= public.today_bangkok() then raise exception 'This month has already started, so it cannot be deleted'; end if;
  if exists (select 1 from public.payouts where (recipient_type = 'staff' and pay_date = r.pay_date)
              or (recipient_type = 'partner' and pay_date = coalesce(r.partner_pay_date, r.pay_date))) then
    raise exception 'There is already something to pay in this round, so it cannot be deleted';
  end if;
  delete from public.payout_schedules where id = r.id or (cycle = 'quarterly' and period_end = r.period_end);
end $$;

revoke execute on function public.save_pay_dates(date, date, date), public.add_pay_months(int), public.delete_last_pay_month(date) from public, anon;
grant execute on function public.save_pay_dates(date, date, date), public.add_pay_months(int), public.delete_last_pay_month(date) to authenticated;
