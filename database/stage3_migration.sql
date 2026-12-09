-- =============================================================================
-- CareTrack Stage 3 Idempotent Migration
-- Run this in Supabase SQL Editor if Stage 2 schema.sql was already executed.
-- Adds: bed 'discharged' status, scheduled reading_date/reading_slot + unique
--       index, PostgreSQL table grants for service_role & authenticated, and
--       the 74 hospital beds seed.
-- =============================================================================

alter table public.beds drop constraint if exists beds_status_check;
alter table public.beds
    add constraint beds_status_check
    check (status in ('available', 'occupied', 'discharged', 'maintenance', 'reserved'));

alter table public.temperature_readings
    add column if not exists reading_date date not null default (timezone('utc', now())::date),
    add column if not exists reading_slot text not null default 'morning';

alter table public.temperature_readings drop constraint if exists temperature_readings_reading_slot_check;
alter table public.temperature_readings
    add constraint temperature_readings_reading_slot_check
    check (reading_slot in ('morning', 'afternoon', 'evening'));

create unique index if not exists idx_temp_readings_unique_schedule
    on public.temperature_readings (patient_id, reading_date, reading_slot);

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

insert into public.beds (bed_number, ward, status)
select 'GM-' || (100 + g)::text, 'General Medical Ward', 'available'
from generate_series(1, 24) as g
union all
select 'SR-' || (200 + g)::text, 'Surgical Recovery Ward', 'available'
from generate_series(1, 20) as g
union all
select 'ID-' || (300 + g)::text, 'Infectious Disease Isolation', 'available'
from generate_series(1, 16) as g
union all
select 'ICU-' || (400 + g)::text, 'Intensive Care Step-Down', 'available'
from generate_series(1, 14) as g
on conflict (bed_number) do nothing;

