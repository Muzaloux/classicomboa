begin;

alter table public.event_editions
  add column event_time time,
  add column season_label text;
update public.event_editions set event_time='13:00',season_label='2026/2027'
where id='edition-8' and event_time is null;

alter table public.ticket_types
  add column slug text,
  add column description text,
  add column accent_color text;
update public.ticket_types
set slug=trim(both '-' from regexp_replace(lower(name),'[^a-z0-9]+','-','g'))
where slug is null;
alter table public.ticket_types alter column slug set not null;
create unique index ticket_types_edition_slug on public.ticket_types(edition_id,slug);

alter table public.tickets
  add column holder_phone text,
  add column holder_email text,
  add column price_xaf integer not null default 0 check(price_xaf>=0),
  add column public_reference text not null default replace(gen_random_uuid()::text,'-',''),
  add column source text not null default 'purchase' check(source in ('purchase','admin_manual','sponsor','staff','complimentary','import')),
  add column template_version text not null default 'v1',
  add column artifact_status text not null default 'pending' check(artifact_status in ('pending','generated','failed')),
  add column ticket_image_path text,
  add column ticket_pdf_path text,
  add column printed_at timestamptz,
  add column downloaded_at timestamptz,
  add column created_by uuid references auth.users(id) on delete set null,
  add column updated_at timestamptz not null default now();
create unique index tickets_public_reference_unique on public.tickets(public_reference);
create index tickets_club_delivery on public.tickets(edition_id,supported_club,delivery_mode,status);
update public.tickets t set
  holder_phone=o.customer_phone,
  holder_email=o.customer_email,
  price_xaf=coalesce(i.unit_price_xaf,ty.price_xaf),
  updated_at=now()
from public.ticket_orders o
join public.ticket_types ty on ty.id=o.ticket_type_id
left join public.ticket_order_items i on i.order_id=o.id
where t.order_id=o.id;

create table public.ticket_code_sequences (
  edition_id text not null references public.event_editions(id),
  supported_club text not null check(supported_club in ('real_mboa','barca_mboa')),
  last_number bigint not null default 0 check(last_number>=0),
  primary key(edition_id,supported_club)
);
alter table public.ticket_code_sequences enable row level security;
revoke all on public.ticket_code_sequences from public,anon,authenticated;
grant all on public.ticket_code_sequences to service_role;

create or replace function public.assign_ticket_identity() returns trigger
language plpgsql set search_path='' as $$
declare next_number bigint; edition_number integer; order_item public.ticket_order_items;
begin
  select o.supported_club,o.delivery_mode,o.customer_phone,o.customer_email
    into new.supported_club,new.delivery_mode,new.holder_phone,new.holder_email
  from public.ticket_orders o where o.id=new.order_id;
  if new.public_reference is null then new.public_reference:=replace(gen_random_uuid()::text,'-',''); end if;
  if new.qr_token is null then new.qr_token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''); end if;
  select * into order_item from public.ticket_order_items i where i.order_id=new.order_id;
  if found then new.price_xaf:=order_item.unit_price_xaf;
  else select t.price_xaf into new.price_xaf from public.ticket_types t where t.id=new.ticket_type_id;
  end if;
  if new.ticket_code like 'TKT-%' then
    insert into public.ticket_code_sequences(edition_id,supported_club,last_number)
      values(new.edition_id,new.supported_club,1)
      on conflict(edition_id,supported_club) do update
        set last_number=public.ticket_code_sequences.last_number+1
      returning last_number into next_number;
    select e.edition_number into edition_number from public.event_editions e where e.id=new.edition_id;
    new.ticket_code:='CM'||edition_number||'-'||case when new.supported_club='real_mboa' then 'RM' else 'BM' end||'-'||lpad(next_number::text,6,'0');
  end if;
  new.updated_at:=now();
  return new;
end;
$$;
drop trigger if exists ticket_order_metadata_before_insert on public.tickets;
create trigger ticket_order_metadata_before_insert before insert on public.tickets
for each row execute function public.assign_ticket_identity();
revoke all on function public.assign_ticket_identity() from public,anon,authenticated;

alter table public.tickets drop constraint if exists tickets_status_check;
alter table public.tickets add constraint tickets_status_check check(status in ('valid','used','cancelled','refunded','void'));
alter table public.ticket_checkins add column if not exists device_info text;
alter table public.ticket_checkins drop constraint if exists ticket_checkins_result_check;
alter table public.ticket_checkins add constraint ticket_checkins_result_check check(result in ('accepted','already_used','invalid','cancelled','refunded','void','wrong_mode'));

create or replace function public.check_in_ticket(p_edition text,p_input text,p_gate text,p_test boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.tickets; outcome text; attempts integer; scanned_token text; scanned_reference text;
begin
  if not public.has_edition_role(p_edition,array['admin','manager','checkin']) then raise exception 'FORBIDDEN'; end if;
  if p_test is null or p_input is null or length(trim(p_input)) not between 1 and 400 or length(trim(p_gate))>60 then raise exception 'INVALID_INPUT'; end if;
  insert into public.submission_limits(bucket,window_start) values('scan:'||auth.uid()::text,date_trunc('minute',now()))
    on conflict(bucket,window_start) do update set attempts=public.submission_limits.attempts+1 returning submission_limits.attempts into attempts;
  if attempts>120 then raise exception 'RATE_LIMITED'; end if;
  scanned_token:=replace(trim(p_input),'CM-TICKET:','');
  if trim(p_input) ~* '^https?://' then
    scanned_reference:=substring(trim(p_input) from '/tickets/my/([a-f0-9]{32})');
    scanned_token:=substring(trim(p_input) from '[?&]token=([a-f0-9]{64})');
  end if;
  select * into t from public.tickets where edition_id=p_edition and (
    ticket_code=upper(trim(p_input)) or qr_token=scanned_token
    or (public_reference=scanned_reference and qr_token=scanned_token)
  ) for update;
  if not found then outcome:='invalid';
  elsif t.is_test is distinct from p_test then outcome:='wrong_mode';
  elsif t.status='used' then outcome:='already_used';
  elsif t.status='cancelled' then outcome:='cancelled';
  elsif t.status='refunded' then outcome:='refunded';
  elsif t.status='void' then outcome:='void';
  else
    outcome:='accepted';
    update public.tickets set status='used',checked_in_at=now(),updated_at=now() where id=t.id;
    insert into public.audit_events(edition_id,actor_id,entity_id,action,old_status,new_status)
      values(p_edition,auth.uid(),t.id,'ticket.checked_in','valid','used');
  end if;
  insert into public.ticket_checkins(ticket_id,edition_id,scanned_by,gate,result)
    values(t.id,p_edition,auth.uid(),coalesce(nullif(trim(p_gate),''),'Entrée principale'),outcome);
  return jsonb_build_object('result',outcome,'ticket_code',t.ticket_code,'holder_name',t.holder_name,
    'supported_club',t.supported_club,'ticket_type_id',t.ticket_type_id,'status',t.status,'is_test',t.is_test);
end;
$$;
revoke all on function public.check_in_ticket(text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.check_in_ticket(text,text,text,boolean) to authenticated;

create function public.issue_admin_ticket(
  p_edition text,p_type uuid,p_holder_name text,p_holder_phone text,p_holder_email text,
  p_supported_club text,p_delivery_mode text,p_source text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare ticket_type public.ticket_types; order_row public.ticket_orders; issued_ticket public.tickets; request_id uuid:=gen_random_uuid(); access_hash text; edition_row public.event_editions; allocated integer;
begin
  if not public.has_edition_role(p_edition,array['admin','manager']) then raise exception 'FORBIDDEN'; end if;
  if p_supported_club not in ('real_mboa','barca_mboa') or p_delivery_mode not in ('digital','printed')
     or p_source not in ('admin_manual','sponsor','staff','complimentary')
     or p_holder_name is null or length(trim(p_holder_name)) not between 2 and 100
     or p_holder_phone is null or p_holder_phone !~ '^\+2376[0-9]{8}$'
     or p_holder_email is not null and length(p_holder_email)>254 then raise exception 'INVALID_TICKET'; end if;
  select * into edition_row from public.event_editions where id=p_edition for update;
  if not found or edition_row.status not in ('upcoming','sales_open','live') then raise exception 'SALES_CLOSED'; end if;
  select * into ticket_type from public.ticket_types where id=p_type and edition_id=p_edition and is_test=false for update;
  if not found then raise exception 'INVALID_TICKET_TYPE'; end if;
  select coalesce(sum(o.quantity),0)::integer into allocated from public.ticket_orders o
    where o.edition_id=p_edition and not o.is_test and o.status in ('pending','paid');
  if edition_row.ticket_capacity is not null and allocated>=edition_row.ticket_capacity then raise exception 'SOLD_OUT'; end if;
  select coalesce(sum(o.quantity),0)::integer into allocated from public.ticket_orders o
    where o.ticket_type_id=p_type and not o.is_test and o.status in ('pending','paid');
  if allocated>=ticket_type.capacity then raise exception 'SOLD_OUT'; end if;
  access_hash:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  insert into public.ticket_orders(request_id,access_hash,edition_id,ticket_type_id,quantity,customer_name,customer_email,customer_phone,total_xaf,status,is_test,supported_club,delivery_mode)
    values(request_id,access_hash,p_edition,p_type,1,trim(p_holder_name),nullif(lower(trim(p_holder_email)),''),p_holder_phone,
      case when p_source='admin_manual' then ticket_type.price_xaf else 0 end,'paid',false,p_supported_club,p_delivery_mode)
    returning * into order_row;
  insert into public.ticket_order_items(order_id,ticket_type_id,name,quantity,unit_price_xaf)
    values(order_row.id,p_type,ticket_type.name,1,case when p_source='admin_manual' then ticket_type.price_xaf else 0 end);
  insert into public.tickets(order_id,edition_id,ticket_type_id,unit_number,holder_name,is_test,status,source,created_by)
    values(order_row.id,p_edition,p_type,1,trim(p_holder_name),false,'valid',p_source,auth.uid()) returning * into issued_ticket;
  insert into public.audit_events(edition_id,actor_id,entity_id,action,new_status)
    values(p_edition,auth.uid(),issued_ticket.id,'ticket.issued.'||p_source,issued_ticket.status);
  return jsonb_build_object('id',issued_ticket.id,'ticket_code',issued_ticket.ticket_code,'public_reference',issued_ticket.public_reference,'order_reference',order_row.reference);
end;
$$;
revoke all on function public.issue_admin_ticket(text,uuid,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.issue_admin_ticket(text,uuid,text,text,text,text,text,text) to authenticated;

create function public.get_ticket_analytics(p_edition text)
returns table(total_tickets bigint,classique_tickets bigint,vip_tickets bigint,digital_tickets bigint,
  printed_tickets bigint,real_mboa_tickets bigint,barca_mboa_tickets bigint,checked_in_tickets bigint,
  valid_tickets bigint,ticket_revenue_xaf bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.has_edition_role(p_edition,array['admin','manager']) then raise exception 'FORBIDDEN'; end if;
  return query
  select count(*)::bigint,
    count(*) filter(where ty.slug='classique')::bigint,
    count(*) filter(where ty.slug='vip')::bigint,
    count(*) filter(where t.delivery_mode='digital')::bigint,
    count(*) filter(where t.delivery_mode='printed')::bigint,
    count(*) filter(where t.supported_club='real_mboa')::bigint,
    count(*) filter(where t.supported_club='barca_mboa')::bigint,
    count(*) filter(where t.status='used')::bigint,
    count(*) filter(where t.status='valid')::bigint,
    coalesce(sum(t.price_xaf) filter(where t.source in ('purchase','admin_manual') and o.status='paid'),0)::bigint
  from public.tickets t
  join public.ticket_types ty on ty.id=t.ticket_type_id
  join public.ticket_orders o on o.id=t.order_id
  where t.edition_id=p_edition and not t.is_test;
end;
$$;
revoke all on function public.get_ticket_analytics(text) from public,anon;
grant execute on function public.get_ticket_analytics(text) to authenticated;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    execute $bucket$
      insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
      values('issued-tickets','issued-tickets',false,15728640,array['image/png','application/pdf'])
      on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types
    $bucket$;
  end if;
end;
$$;

commit;
