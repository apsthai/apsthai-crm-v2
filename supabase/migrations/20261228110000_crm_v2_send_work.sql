-- Send work (owner's design, 27 Dec 2026): work about a case is sent in the CRM, not in LINE. Somebody sends it to one person,
-- who accepts it, replies, asks for more time, passes it on or marks it as done. Everything also shows on the case page.
create table public.sent_work (
  id uuid primary key default gen_random_uuid(),
  case_id uuid references public.cases(id) on delete cascade,             -- empty: not about a case
  title text not null check (length(btrim(title)) between 1 and 200),
  details text check (length(details) <= 4000),
  from_id uuid not null references public.staff(id),
  to_id uuid not null references public.staff(id),
  due_date date not null,
  accepted_at timestamptz, done_at timestamptz, cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (from_id <> to_id), check (done_at is null or cancelled_at is null)
);
create index sent_work_to on public.sent_work (to_id, due_date) where done_at is null and cancelled_at is null;
create index sent_work_from on public.sent_work (from_id);
create index sent_work_case on public.sent_work (case_id) where case_id is not null;

-- What people write (reply), and what happened to the work (the other kinds).
create table public.sent_work_replies (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.sent_work(id) on delete cascade,
  kind text not null default 'reply' check (kind in ('reply', 'accepted', 'more_time', 'new_date', 'passed', 'done', 'reopened', 'cancelled')),
  body text check (length(body) <= 4000),
  day date,                                                              -- the date asked for or agreed
  person_id uuid references public.staff(id),                            -- who it was passed to
  created_at timestamptz not null default now(),
  created_by uuid default public.current_staff_id() references public.staff(id),
  updated_at timestamptz not null default now(),
  check (kind <> 'reply' or length(btrim(body)) > 0)
);
create index sent_work_replies_work on public.sent_work_replies (work_id, created_at);

-- When each person last opened the work, to know which replies are new. Not business data, so it is not in the change log.
create table public.sent_work_seen (
  work_id uuid not null references public.sent_work(id) on delete cascade,
  staff_id uuid not null references public.staff(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (work_id, staff_id)
);

-- Who reads it: the sender, the person it went to, whoever wrote in it, the case's staff and admin. Like Notes, the viewer does not:
-- people may write contact details here.
create function public.sees_sent_work(p_id uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select not public.is_viewer() and exists (select 1 from public.sent_work w where w.id = p_id
     and (public.is_admin() or public.current_staff_id() in (w.from_id, w.to_id) or (w.case_id is not null and public.my_case_ever(w.case_id))
       or exists (select 1 from public.sent_work_replies r where r.work_id = w.id and r.created_by = public.current_staff_id())))
$$;
revoke execute on function public.sees_sent_work(uuid) from public, anon;
grant execute on function public.sees_sent_work(uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['sent_work', 'sent_work_replies', 'sent_work_seen'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);     -- written only through the functions below
    execute format('create policy %I on public.%I as restrictive for select to authenticated using (not (select public.is_viewer()))', t || '_no_viewer_read', t);
    execute format('create policy %I on public.%I as restrictive for insert to authenticated with check (not (select public.is_viewer()))', t || '_no_viewer_insert', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated using (not (select public.is_viewer())) with check (not (select public.is_viewer()))', t || '_no_viewer_update', t);
    execute format('create policy %I on public.%I as restrictive for delete to authenticated using (not (select public.is_viewer()))', t || '_no_viewer_delete', t);
    continue when t = 'sent_work_seen';
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.log_changes()', t || '_log', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;
create policy sent_work_read on public.sent_work for select to authenticated using (public.sees_sent_work(id));
create policy sent_work_replies_read on public.sent_work_replies for select to authenticated using (public.sees_sent_work(work_id));
create policy sent_work_seen_read on public.sent_work_seen for select to authenticated using (staff_id = (select public.current_staff_id()));

-- The text of the work must not reach the viewer through the change log either.
drop policy change_log_viewer_read on public.change_log;
create policy change_log_viewer_read on public.change_log for select to authenticated using (
  (select public.is_viewer()) and table_name <> all (array['contacts', 'payers', 'case_notes', 'sent_work', 'sent_work_replies'])
  and coalesce(field, '') <> all (array['dob', 'applicant_name', 'referred_by']));

create function public.work_seen(p_id uuid) returns void
language sql security definer set search_path to '' as $$
  insert into public.sent_work_seen (work_id, staff_id) select p_id, public.current_staff_id() where public.sees_sent_work(p_id)
  on conflict (work_id, staff_id) do update set seen_at = clock_timestamp()
$$;
revoke execute on function public.work_seen(uuid) from public, anon;
grant execute on function public.work_seen(uuid) to authenticated;

-- Somebody who can open the work: has a login, still works here, and is not the viewer.
create function public.check_work_person(p_staff uuid) returns void
language plpgsql stable security definer set search_path to '' as $$
declare s public.staff;
begin
  select * into s from public.staff where id = p_staff;
  if s.id is null then raise exception 'Choose who to send it to'; end if;
  if not s.active or s.role = 'viewer' or s.auth_user_id is null or public.has_left(s.id, public.today_bangkok()) then
    raise exception '% cannot open the CRM, so choose somebody else', s.codename;
  end if;
end $$;
revoke execute on function public.check_work_person(uuid) from public, anon, authenticated;

-- Send work, or change it while it is not finished (the sender and admin).
create function public.save_sent_work(p_id uuid, p_case uuid, p_title text, p_details text, p_to uuid, p_due date) returns uuid
language plpgsql security definer set search_path to '' as $$
declare me uuid := public.current_staff_id(); w public.sent_work; v_id uuid := p_id;
begin
  if me is null or public.is_viewer() then raise exception 'You cannot send work'; end if;
  if nullif(btrim(p_title), '') is null then raise exception 'Write what needs to be done'; end if;
  if p_due is null then raise exception 'Choose the due date'; end if;
  if v_id is null then
    if p_to = me then raise exception 'This is you. For your own work, add a task on the case'; end if;
    perform public.check_work_person(p_to);
    insert into public.sent_work (case_id, title, details, from_id, to_id, due_date)
    values (p_case, btrim(p_title), nullif(btrim(p_details), ''), me, p_to, p_due) returning id into v_id;
  else
    select * into w from public.sent_work where id = v_id for update;
    if w.id is null then raise exception 'This work does not exist any more'; end if;
    if w.from_id <> me and not public.is_admin() then raise exception 'Only the sender or admin can change this'; end if;
    if w.done_at is not null or w.cancelled_at is not null then raise exception 'This work is finished. Open it again first'; end if;
    if p_to is distinct from w.to_id then
      if p_to = w.from_id then raise exception 'It cannot go to the person who sent it'; end if;
      perform public.check_work_person(p_to);
    end if;
    update public.sent_work set case_id = p_case, title = btrim(p_title), details = nullif(btrim(p_details), ''), to_id = p_to, due_date = p_due,
      accepted_at = case when p_to = w.to_id then accepted_at end where id = v_id;
    if p_to <> w.to_id then insert into public.sent_work_replies (work_id, kind, person_id) values (v_id, 'passed', p_to); end if;
    if p_due <> w.due_date then insert into public.sent_work_replies (work_id, kind, day) values (v_id, 'new_date', p_due); end if;
  end if;
  perform public.work_seen(v_id);
  return v_id;
end $$;
revoke execute on function public.save_sent_work(uuid, uuid, text, text, uuid, date) from public, anon;
grant execute on function public.save_sent_work(uuid, uuid, text, text, uuid, date) to authenticated;

-- One step of the work: accepted, more_time (p_day), new_date (p_day), passed (p_to), done, reopened, cancelled.
create function public.sent_work_step(p_id uuid, p_step text, p_day date default null, p_to uuid default null, p_body text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare me uuid := public.current_staff_id(); w public.sent_work; boss boolean; closed boolean;
begin
  select * into w from public.sent_work where id = p_id for update;
  if w.id is null or me is null or not public.sees_sent_work(p_id) then raise exception 'This work does not exist any more'; end if;
  boss := public.is_admin() or w.from_id = me;
  closed := w.done_at is not null or w.cancelled_at is not null;
  if not boss and w.to_id <> me then raise exception 'Only the sender, the person doing it or admin can do this'; end if;
  if closed and p_step <> 'reopened' then raise exception 'This work is already finished'; end if;

  if p_step = 'accepted' then
    if w.to_id <> me then raise exception 'Only the person it was sent to can accept it'; end if;
    if w.accepted_at is not null then return; end if;
    update public.sent_work set accepted_at = now() where id = p_id;
  elsif p_step = 'more_time' then
    if w.to_id <> me then raise exception 'Only the person doing it can ask for more time'; end if;
    if p_day is null or p_day <= w.due_date then raise exception 'Choose a date after the due date'; end if;
    update public.sent_work set accepted_at = coalesce(accepted_at, now()) where id = p_id;
  elsif p_step = 'new_date' then
    if not boss then raise exception 'Only the sender or admin can change the date'; end if;
    if p_day is null then raise exception 'Choose the new date'; end if;
    if p_day = w.due_date then return; end if;
    update public.sent_work set due_date = p_day where id = p_id;
  elsif p_step = 'passed' then
    perform public.check_work_person(p_to);
    if p_to = w.from_id then raise exception 'It cannot go to the person who sent it. Reply instead'; end if;
    if p_to = w.to_id then raise exception 'This person already has it'; end if;
    update public.sent_work set to_id = p_to, accepted_at = null where id = p_id;
  elsif p_step = 'done' then
    update public.sent_work set done_at = now(), accepted_at = coalesce(accepted_at, now()) where id = p_id;
  elsif p_step = 'reopened' then
    if not closed then return; end if;
    update public.sent_work set done_at = null, cancelled_at = null where id = p_id;
  elsif p_step = 'cancelled' then
    if not boss then raise exception 'Only the sender or admin can cancel this'; end if;
    update public.sent_work set cancelled_at = now() where id = p_id;
  else
    raise exception 'Unknown step';
  end if;
  insert into public.sent_work_replies (work_id, kind, day, person_id, body)
  values (p_id, p_step, case when p_step in ('more_time', 'new_date') then p_day end, case when p_step = 'passed' then p_to end, nullif(btrim(p_body), ''));
  perform public.work_seen(p_id);
end $$;
revoke execute on function public.sent_work_step(uuid, text, date, uuid, text) from public, anon;
grant execute on function public.sent_work_step(uuid, text, date, uuid, text) to authenticated;

-- Deleted only while nobody else has touched it. After that it is marked as done or cancelled.
create function public.delete_sent_work(p_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare me uuid := public.current_staff_id(); w public.sent_work;
begin
  select * into w from public.sent_work where id = p_id for update;
  if w.id is null then return; end if;
  if w.from_id is distinct from me and not public.is_admin() then raise exception 'Only the sender or admin can delete this'; end if;
  if w.accepted_at is not null or exists (select 1 from public.sent_work_replies r where r.work_id = p_id and r.created_by is distinct from w.from_id and r.created_by is distinct from me) then
    raise exception 'Somebody already answered this, so cancel it instead';
  end if;
  delete from public.sent_work where id = p_id;
end $$;
revoke execute on function public.delete_sent_work(uuid) from public, anon;
grant execute on function public.delete_sent_work(uuid) to authenticated;

-- Replies: everybody who sees the work can write. People change and delete only their own (owner's rule, 27 Dec 2026).
create function public.save_work_reply(p_id uuid, p_work uuid, p_body text) returns void
language plpgsql security definer set search_path to '' as $$
declare v_work uuid := p_work;
begin
  if nullif(btrim(p_body), '') is null then raise exception 'Write the reply first'; end if;
  if p_id is null then
    if not public.sees_sent_work(p_work) then raise exception 'This work does not exist any more'; end if;
    insert into public.sent_work_replies (work_id, body) values (p_work, btrim(p_body));
  else
    update public.sent_work_replies set body = btrim(p_body)
     where id = p_id and kind = 'reply' and created_by = public.current_staff_id() and public.sees_sent_work(work_id) returning work_id into v_work;
    if not found then raise exception 'You can change only your own replies'; end if;
  end if;
  perform public.work_seen(v_work);
end $$;
revoke execute on function public.save_work_reply(uuid, uuid, text) from public, anon;
grant execute on function public.save_work_reply(uuid, uuid, text) to authenticated;

create function public.delete_work_reply(p_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  delete from public.sent_work_replies where id = p_id and kind = 'reply' and created_by = public.current_staff_id() and not public.is_viewer();
  if not found then raise exception 'You can delete only your own replies'; end if;
end $$;
revoke execute on function public.delete_work_reply(uuid) from public, anon;
grant execute on function public.delete_work_reply(uuid) to authenticated;

-- What is new for the person signed in: the latest reply by somebody else since they last opened the work.
create function public.new_work_replies() returns table (work_id uuid, kind text, by_id uuid, at timestamptz)
language sql stable security definer set search_path to '' as $$
  select distinct on (r.work_id) r.work_id, r.kind, r.created_by, r.created_at
    from public.sent_work_replies r
    join public.sent_work w on w.id = r.work_id
    left join public.sent_work_seen s on s.work_id = r.work_id and s.staff_id = public.current_staff_id()
   where public.current_staff_id() in (w.from_id, w.to_id) and r.created_by is distinct from public.current_staff_id()
     and r.kind <> 'accepted' and (s.seen_at is null or r.created_at > s.seen_at)
     and not (w.to_id = public.current_staff_id() and w.accepted_at is null and w.done_at is null and w.cancelled_at is null) -- still in Sent to you as New
   order by r.work_id, r.created_at desc
$$;
revoke execute on function public.new_work_replies() from public, anon;
grant execute on function public.new_work_replies() to authenticated;

-- The number for the menu: work sent to me that I have not accepted yet, and work with a new reply.
create function public.work_waiting() returns integer
language sql stable security definer set search_path to '' as $$
  select (select count(*) from public.sent_work w where w.to_id = public.current_staff_id() and w.accepted_at is null and w.done_at is null and w.cancelled_at is null)::int
       + (select count(*) from public.new_work_replies())::int
$$;
revoke execute on function public.work_waiting() from public, anon;
grant execute on function public.work_waiting() to authenticated;

-- PDPA: anonymizing a student also deletes the work sent about their cases, and clears it from the history.
-- It also skips history that an earlier student already cleared: reading that as JSON stopped the second student with notes.
CREATE OR REPLACE FUNCTION public.anonymize_student(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare contact_ids uuid[]; case_ids uuid[]; work_ids uuid[]; reply_ids uuid[];
begin
  if not public.is_admin() then raise exception 'Only admin can anonymize'; end if;
  select array_agg(id) into contact_ids from public.contacts where student_id = p_id;
  select array_agg(id) into case_ids from public.cases where student_id = p_id;

  delete from public.contacts where student_id = p_id;
  -- Work sent about these cases, and its replies; deleted ones are found in the history.
  select array_agg(x.id) into work_ids from (
    select id from public.sent_work where case_id = any(case_ids)
    union
    select l.row_id from public.change_log l where l.table_name = 'sent_work'
       and case when left(coalesce(l.new_value, l.old_value), 1) = '{' then (coalesce(l.new_value, l.old_value)::jsonb->>'case_id')::uuid = any(case_ids) else false end) x;
  select array_agg(x.id) into reply_ids from (
    select id from public.sent_work_replies where work_id = any(work_ids)
    union
    select l.row_id from public.change_log l where l.table_name = 'sent_work_replies'
       and case when left(coalesce(l.new_value, l.old_value), 1) = '{' then (coalesce(l.new_value, l.old_value)::jsonb->>'work_id')::uuid = any(work_ids) else false end) x;
  delete from public.sent_work where case_id = any(case_ids);  -- its replies go with it
  delete from public.case_notes where case_id = any(case_ids);
  update public.cases set applicant_name = case when applicant = 'student' then null else 'ลบแล้ว' end,
                          referred_by = null
   where student_id = p_id;
  update public.receivables set payer_name = 'ลบแล้ว' where case_id = any(case_ids) and payer_name is not null;
  update public.students set
    codename = 'ลบแล้ว-' || left(p_id::text, 8), nickname = 'ลบแล้ว',
    firstname = null, lastname = null, dob = null, gender = null, anonymized_at = now()
   where id = p_id;

  -- scrub personal data out of the history too
  update public.change_log set old_value = '[ลบแล้ว]', new_value = '[ลบแล้ว]'
   where (table_name = 'students' and row_id = p_id)
      or (table_name = 'contacts' and row_id = any(contact_ids));
  update public.change_log set old_value = '[ลบแล้ว]', new_value = '[ลบแล้ว]'
   where (table_name = 'sent_work' and row_id = any(work_ids))
      or (table_name = 'sent_work_replies' and row_id = any(reply_ids));
  update public.change_log set old_value = '[ลบแล้ว]', new_value = '[ลบแล้ว]'
   where table_name = 'case_notes'
     and row_id in (select l.row_id from public.change_log l
                     where l.table_name = 'case_notes' and l.action = 'insert'
                       and case when left(l.new_value, 1) = '{' then (l.new_value::jsonb->>'case_id')::uuid = any(case_ids) else false end);
  update public.change_log set
    old_value = case when field is null and old_value is not null then (old_value::jsonb - 'applicant_name' - 'referred_by')::text
                     when field in ('applicant_name','referred_by') then '[ลบแล้ว]' else old_value end,
    new_value = case when field is null and new_value is not null then (new_value::jsonb - 'applicant_name' - 'referred_by')::text
                     when field in ('applicant_name','referred_by') then '[ลบแล้ว]' else new_value end
   where table_name = 'cases' and row_id = any(case_ids);
  update public.change_log set
    old_value = case when field is null and old_value is not null then (old_value::jsonb - 'payer_name')::text
                     when field = 'payer_name' then '[ลบแล้ว]' else old_value end,
    new_value = case when field is null and new_value is not null then (new_value::jsonb - 'payer_name')::text
                     when field = 'payer_name' then '[ลบแล้ว]' else new_value end
   where table_name = 'receivables'
     and row_id in (select id from public.receivables where case_id = any(case_ids));

  insert into public.change_log(table_name, row_id, action, changed_by)
    values ('students', p_id, 'anonymize', public.current_staff_id());
end $function$;
