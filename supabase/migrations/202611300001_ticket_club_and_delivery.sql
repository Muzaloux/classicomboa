begin;

alter table public.ticket_orders
  add column supported_club text not null default 'real_mboa' check (supported_club in ('real_mboa','barca_mboa')),
  add column delivery_mode text not null default 'digital' check (delivery_mode in ('digital','printed'));

alter table public.tickets
  add column supported_club text not null default 'real_mboa' check (supported_club in ('real_mboa','barca_mboa')),
  add column delivery_mode text not null default 'digital' check (delivery_mode in ('digital','printed'));

create function public.copy_ticket_order_metadata() returns trigger
language plpgsql set search_path='' as $$
begin
  select o.supported_club, o.delivery_mode into new.supported_club, new.delivery_mode
  from public.ticket_orders o where o.id = new.order_id;
  return new;
end;
$$;
create trigger ticket_order_metadata_before_insert before insert on public.tickets
for each row execute function public.copy_ticket_order_metadata();

-- Keep the existing inventory, idempotency, and payment safeguards; bind the
-- required club and output mode to the order before payment can settle it.
create function public.reserve_manual_ticket_order_v2(
  p_edition text,p_type uuid,p_quantity integer,p_name text,p_email text,p_phone text,
  p_request uuid,p_access_hash text,p_contact text,p_referral_sources text[],
  p_supported_club text,p_delivery_mode text
) returns text language plpgsql security definer set search_path='' as $$
declare ref text; existing public.ticket_orders;
begin
  if p_supported_club not in ('real_mboa','barca_mboa') or p_delivery_mode not in ('digital','printed') then raise exception 'INVALID_TICKET_OPTIONS'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
  select * into existing from public.ticket_orders where request_id=p_request;
  if found and (existing.supported_club<>p_supported_club or existing.delivery_mode<>p_delivery_mode) then raise exception 'REQUEST_CONFLICT'; end if;
  ref := public.reserve_manual_ticket_order(p_edition,p_type,p_quantity,p_name,p_email,p_phone,p_request,p_access_hash,p_contact,p_referral_sources);
  update public.ticket_orders set supported_club=p_supported_club, delivery_mode=p_delivery_mode where reference=ref;
  return ref;
end;
$$;

create function public.reserve_ticket_order_v2(
  p_type uuid,p_quantity integer,p_name text,p_email text,p_phone text,p_request uuid,
  p_access_hash text,p_test boolean,p_referral_sources text[],p_supported_club text,p_delivery_mode text
) returns text language plpgsql security definer set search_path='' as $$
declare ref text; existing public.ticket_orders;
begin
  if p_supported_club not in ('real_mboa','barca_mboa') or p_delivery_mode not in ('digital','printed') then raise exception 'INVALID_TICKET_OPTIONS'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
  select * into existing from public.ticket_orders where request_id=p_request;
  if found and (existing.supported_club<>p_supported_club or existing.delivery_mode<>p_delivery_mode) then raise exception 'REQUEST_CONFLICT'; end if;
  ref := public.reserve_ticket_order(p_type,p_quantity,p_name,p_email,p_phone,p_request,p_access_hash,p_test,p_referral_sources);
  update public.ticket_orders set supported_club=p_supported_club, delivery_mode=p_delivery_mode where reference=ref;
  return ref;
end;
$$;

revoke all on function public.copy_ticket_order_metadata() from public,anon,authenticated;
revoke all on function public.reserve_manual_ticket_order_v2(text,uuid,integer,text,text,text,uuid,text,text,text[],text,text) from public,anon,authenticated;
revoke all on function public.reserve_ticket_order_v2(uuid,integer,text,text,text,uuid,text,boolean,text[],text,text) from public,anon,authenticated;
grant execute on function public.reserve_manual_ticket_order_v2(text,uuid,integer,text,text,text,uuid,text,text,text[],text,text) to service_role;
grant execute on function public.reserve_ticket_order_v2(uuid,integer,text,text,text,uuid,text,boolean,text[],text,text) to service_role;

commit;
