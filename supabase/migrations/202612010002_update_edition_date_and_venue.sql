begin;

update public.event_editions
set event_date = '2026-12-20',
    venue = 'Stade Annexe Bepanda'
where id = 'edition-8';

update public.tickets
set artifact_status = 'pending',
    ticket_image_path = null,
    ticket_pdf_path = null,
    updated_at = now()
where edition_id = 'edition-8';

commit;
