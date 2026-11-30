begin;

update public.event_editions
set event_date = '2026-12-20',
    venue = 'Stade Annexe Bepanda'
where id = 'edition-8';

commit;
