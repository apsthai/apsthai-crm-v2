-- The advisor reads analytics.payouts as advisor_ro, which may not run functions in public (a view does not lend that
-- right), so "not paid, the person left" is worked out in the view itself. Same rule as public.payout_forfeited.
create or replace view analytics.payouts as
  select po.id, po.recipient_type, coalesce(s.codename, pa.name) as recipient, po.pay_date,
         case when po.status <> 'paid' and s.leaving_date <= po.pay_date then 'not_paid_left' else po.status end as status,
         po.total, po.paid_date, po.paid_amount, po.note
  from public.payouts po left join public.staff s on s.id = po.staff_id left join public.partners pa on pa.id = po.partner_id;
