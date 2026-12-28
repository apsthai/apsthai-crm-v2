-- Pay dates of the 12 Dec 2026 announcement (effective 1 Jan 2027).
-- Quarterly rounds are checked in the month after the quarter and paid on the 1st of the month after that:
-- Nov-Jan 1 Mar, Feb-Apr 1 Jun, May-Jul 1 Sep, Aug-Oct 1 Dec. They were set one month too early.
update public.payout_schedules
   set pay_date = (date_trunc('month', period_end) + interval '2 months')::date,
       partner_pay_date = (date_trunc('month', period_end) + interval '2 months')::date
 where cycle = 'quarterly';

-- Visa: money in month n is paid with the monthly round (1st of n+2), not on the last day of the same month.
update public.payout_rules r set cycle = 'next_month'
  from public.categories c
 where c.id = r.category_id and c.name_en = 'Visa' and r.cycle = 'same_month';
