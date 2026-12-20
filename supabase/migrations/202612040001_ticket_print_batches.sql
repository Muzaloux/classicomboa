begin;

create table public.ticket_print_batches (
  id uuid primary key default gen_random_uuid(),
  edition_id text not null references public.event_editions(id),
  batch_reference text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  ticket_count integer not null check(ticket_count > 0),
  page_count integer not null check(page_count > 0),
  pdf_path text,
  status text not null default 'generating' check(status in ('draft','generating','ready','printed','failed','archived')),
  created_at timestamptz not null default now(),
  printed_at timestamptz
);
create index ticket_print_batches_edition_created on public.ticket_print_batches(edition_id,created_at desc);

create table public.ticket_print_batch_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.ticket_print_batches(id) on delete cascade,
  ticket_id uuid not null references public.tickets(id),
  page_number integer not null check(page_number > 0),
  slot_number integer not null check(slot_number between 1 and 6),
  created_at timestamptz not null default now(),
  unique(batch_id,ticket_id),
  unique(batch_id,page_number,slot_number)
);
create index ticket_print_batch_items_ticket on public.ticket_print_batch_items(ticket_id);
alter table public.ticket_print_batches enable row level security;
alter table public.ticket_print_batch_items enable row level security;
revoke all on public.ticket_print_batches, public.ticket_print_batch_items from public, anon, authenticated;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    execute $bucket$
      insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
      values('ticket-print-batches','ticket-print-batches',false,104857600,array['application/pdf'])
      on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types
    $bucket$;
  end if;
end;
$$;

commit;
