-- =============================================================================
-- CareTrack Database Schema (Supabase PostgreSQL)
-- Tables: profiles, beds, patients, temperature_readings, discharge_reviews,
--         notifications
-- Includes: constraints, foreign keys, indexes, triggers, grants, RLS, & 74 beds
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. PROFILES (Staff accounts & clinical roles linked to auth.users)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    email text not null unique,
    full_name text not null check (char_length(trim(full_name)) >= 2),
    role text not null check (role in ('nurse', 'doctor', 'admin')),
    department text,
    is_active boolean not null default true,
    created_at timestamptz not null default timezone('utc', now()),
    updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_profiles_role on public.profiles (role);
create index if not exists idx_profiles_active on public.profiles (is_active);

-- -----------------------------------------------------------------------------
-- 2. BEDS (Ward and bed inventory - 74 hospital beds)
-- -----------------------------------------------------------------------------
create table if not exists public.beds (
    id uuid primary key default gen_random_uuid(),
    bed_number text not null unique check (char_length(trim(bed_number)) >= 1),
    ward text not null check (char_length(trim(ward)) >= 1),
    status text not null default 'available'
        check (status in ('available', 'occupied', 'discharged', 'maintenance', 'reserved')),
    created_at timestamptz not null default timezone('utc', now()),
    updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_beds_ward_status on public.beds (ward, status);

-- -----------------------------------------------------------------------------
-- 3. PATIENTS (Admitted patient records)
-- -----------------------------------------------------------------------------
create table if not exists public.patients (
    id uuid primary key default gen_random_uuid(),
    mrn text not null unique check (char_length(trim(mrn)) >= 3),
    full_name text not null check (char_length(trim(full_name)) >= 2),
    date_of_birth date not null,
    gender text check (gender in ('male', 'female', 'other', 'unspecified')),
    admission_date timestamptz not null default timezone('utc', now()),
    status text not null default 'admitted'
        check (status in ('admitted', 'under_review', 'ready_for_discharge', 'discharged')),
    bed_id uuid unique references public.beds (id) on delete set null,
    assigned_nurse_id uuid references public.profiles (id) on delete set null,
    assigned_doctor_id uuid references public.profiles (id) on delete set null,
    diagnosis text,
    notes text,
    created_at timestamptz not null default timezone('utc', now()),
    updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_patients_status on public.patients (status);
create index if not exists idx_patients_nurse on public.patients (assigned_nurse_id);
create index if not exists idx_patients_doctor on public.patients (assigned_doctor_id);
create index if not exists idx_patients_bed on public.patients (bed_id);

-- -----------------------------------------------------------------------------
-- 4. TEMPERATURE READINGS (Scheduled vitals & fever tracking)
-- -----------------------------------------------------------------------------
create table if not exists public.temperature_readings (
    id uuid primary key default gen_random_uuid(),
    patient_id uuid not null references public.patients (id) on delete cascade,
    recorded_by uuid references public.profiles (id) on delete set null,
    temperature_celsius numeric(4, 2) not null
        check (temperature_celsius between 30.00 and 45.00),
    is_fever boolean generated always as (temperature_celsius >= 38.00) stored,
    measurement_site text not null default 'oral'
        check (measurement_site in ('oral', 'tympanic', 'axillary', 'temporal', 'rectal')),
    reading_date date not null default (timezone('utc', now())::date),
    reading_slot text not null default 'morning'
        check (reading_slot in ('morning', 'afternoon', 'evening')),
    notes text,
    recorded_at timestamptz not null default timezone('utc', now()),
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_temp_readings_patient_time
    on public.temperature_readings (patient_id, recorded_at desc);
create index if not exists idx_temp_readings_recorded_by
    on public.temperature_readings (recorded_by);
create index if not exists idx_temp_readings_fever
    on public.temperature_readings (is_fever, recorded_at desc);
create unique index if not exists idx_temp_readings_unique_schedule
    on public.temperature_readings (patient_id, reading_date, reading_slot);

-- -----------------------------------------------------------------------------
-- 5. DISCHARGE REVIEWS (Clinical clearance & discharge audit trail)
-- -----------------------------------------------------------------------------
create table if not exists public.discharge_reviews (
    id uuid primary key default gen_random_uuid(),
    patient_id uuid not null references public.patients (id) on delete cascade,
    initiated_by uuid references public.profiles (id) on delete set null,
    reviewed_by uuid references public.profiles (id) on delete set null,
    status text not null default 'pending'
        check (status in ('pending', 'approved', 'rejected', 'completed')),
    afebrile_hours numeric(5, 2) not null default 0 check (afebrile_hours >= 0),
    clinical_notes text,
    reviewed_at timestamptz,
    discharged_at timestamptz,
    created_at timestamptz not null default timezone('utc', now()),
    updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_discharge_reviews_patient
    on public.discharge_reviews (patient_id, created_at desc);
create index if not exists idx_discharge_reviews_status
    on public.discharge_reviews (status);
create index if not exists idx_discharge_reviews_reviewer
    on public.discharge_reviews (reviewed_by);

-- -----------------------------------------------------------------------------
-- 6. NOTIFICATIONS (Clinical alerts & workflow notifications)
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    recipient_id uuid not null references public.profiles (id) on delete cascade,
    patient_id uuid references public.patients (id) on delete cascade,
    type text not null
        check (type in ('fever_alert', 'discharge_ready', 'discharge_approved', 'system')),
    title text not null check (char_length(trim(title)) >= 1),
    message text not null check (char_length(trim(message)) >= 1),
    is_read boolean not null default false,
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_notifications_recipient_unread
    on public.notifications (recipient_id, is_read, created_at desc);

-- -----------------------------------------------------------------------------
-- TRIGGERS & HELPER FUNCTIONS
-- -----------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = timezone('utc', now());
    return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
    before update on public.profiles
    for each row execute function public.handle_updated_at();

drop trigger if exists trg_beds_updated_at on public.beds;
create trigger trg_beds_updated_at
    before update on public.beds
    for each row execute function public.handle_updated_at();

drop trigger if exists trg_patients_updated_at on public.patients;
create trigger trg_patients_updated_at
    before update on public.patients
    for each row execute function public.handle_updated_at();

drop trigger if exists trg_discharge_reviews_updated_at on public.discharge_reviews;
create trigger trg_discharge_reviews_updated_at
    before update on public.discharge_reviews
    for each row execute function public.handle_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    assigned_role text;
    assigned_name text;
begin
    assigned_role := coalesce(new.raw_user_meta_data ->> 'role', 'nurse');
    if assigned_role not in ('nurse', 'doctor', 'admin') then
        assigned_role := 'nurse';
    end if;

    assigned_name := coalesce(
        nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
        split_part(coalesce(new.email, 'staff@caretrack.hospital'), '@', 1)
    );

    insert into public.profiles (id, email, full_name, role, department)
    values (
        new.id,
        coalesce(new.email, ''),
        assigned_name,
        assigned_role,
        new.raw_user_meta_data ->> 'department'
    )
    on conflict (id) do update set
        email = excluded.email,
        full_name = excluded.full_name,
        role = excluded.role,
        department = excluded.department;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
    select role
    from public.profiles
    where id = auth.uid()
      and is_active = true
    limit 1;
$$;

-- -----------------------------------------------------------------------------
-- SCHEMA & TABLE GRANTS (Required for PostgREST / Supabase API access)
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.beds enable row level security;
alter table public.patients enable row level security;
alter table public.temperature_readings enable row level security;
alter table public.discharge_reviews enable row level security;
alter table public.notifications enable row level security;

-- PROFILES policies
drop policy if exists "Staff can view active profiles" on public.profiles;
create policy "Staff can view active profiles"
    on public.profiles for select
    to authenticated
    using (
        id = auth.uid()
        or public.current_user_role() in ('nurse', 'doctor', 'admin')
    );

drop policy if exists "Users can update own non-role profile fields" on public.profiles;
create policy "Users can update own non-role profile fields"
    on public.profiles for update
    to authenticated
    using (id = auth.uid())
    with check (
        id = auth.uid()
        and role = public.current_user_role()
    );

drop policy if exists "Admins can manage all profiles" on public.profiles;
create policy "Admins can manage all profiles"
    on public.profiles for all
    to authenticated
    using (public.current_user_role() = 'admin')
    with check (public.current_user_role() = 'admin');

-- BEDS policies
drop policy if exists "Authenticated staff can view beds" on public.beds;
create policy "Authenticated staff can view beds"
    on public.beds for select
    to authenticated
    using (public.current_user_role() in ('nurse', 'doctor', 'admin'));

drop policy if exists "Nurses and admins can update beds" on public.beds;
create policy "Nurses and admins can update beds"
    on public.beds for update
    to authenticated
    using (public.current_user_role() in ('nurse', 'admin'))
    with check (public.current_user_role() in ('nurse', 'admin'));

drop policy if exists "Admins can insert and delete beds" on public.beds;
create policy "Admins can insert and delete beds"
    on public.beds for all
    to authenticated
    using (public.current_user_role() = 'admin')
    with check (public.current_user_role() = 'admin');

-- PATIENTS policies
drop policy if exists "Authenticated staff can view patients" on public.patients;
create policy "Authenticated staff can view patients"
    on public.patients for select
    to authenticated
    using (public.current_user_role() in ('nurse', 'doctor', 'admin'));

drop policy if exists "Nurses and admins can admit patients" on public.patients;
create policy "Nurses and admins can admit patients"
    on public.patients for insert
    to authenticated
    with check (public.current_user_role() in ('nurse', 'admin'));

drop policy if exists "Clinical staff can update patients" on public.patients;
create policy "Clinical staff can update patients"
    on public.patients for update
    to authenticated
    using (public.current_user_role() in ('nurse', 'doctor', 'admin'))
    with check (public.current_user_role() in ('nurse', 'doctor', 'admin'));

drop policy if exists "Admins can delete patients" on public.patients;
create policy "Admins can delete patients"
    on public.patients for delete
    to authenticated
    using (public.current_user_role() = 'admin');

-- TEMPERATURE READINGS policies
drop policy if exists "Authenticated staff can view temperature readings" on public.temperature_readings;
create policy "Authenticated staff can view temperature readings"
    on public.temperature_readings for select
    to authenticated
    using (public.current_user_role() in ('nurse', 'doctor', 'admin'));

drop policy if exists "Clinical staff can insert temperature readings" on public.temperature_readings;
create policy "Clinical staff can insert temperature readings"
    on public.temperature_readings for insert
    to authenticated
    with check (
        public.current_user_role() in ('nurse', 'doctor', 'admin')
        and (recorded_by is null or recorded_by = auth.uid())
    );

-- DISCHARGE REVIEWS policies
drop policy if exists "Authenticated staff can view discharge reviews" on public.discharge_reviews;
create policy "Authenticated staff can view discharge reviews"
    on public.discharge_reviews for select
    to authenticated
    using (public.current_user_role() in ('nurse', 'doctor', 'admin'));

drop policy if exists "Nurses and doctors can initiate discharge reviews" on public.discharge_reviews;
create policy "Nurses and doctors can initiate discharge reviews"
    on public.discharge_reviews for insert
    to authenticated
    with check (public.current_user_role() in ('nurse', 'doctor', 'admin'));

drop policy if exists "Doctors and admins can finalize discharge reviews" on public.discharge_reviews;
create policy "Doctors and admins can finalize discharge reviews"
    on public.discharge_reviews for update
    to authenticated
    using (public.current_user_role() in ('doctor', 'admin'))
    with check (public.current_user_role() in ('doctor', 'admin'));

-- NOTIFICATIONS policies
drop policy if exists "Users can view own notifications" on public.notifications;
create policy "Users can view own notifications"
    on public.notifications for select
    to authenticated
    using (
        recipient_id = auth.uid()
        or public.current_user_role() = 'admin'
    );

drop policy if exists "Users can mark own notifications read" on public.notifications;
create policy "Users can mark own notifications read"
    on public.notifications for update
    to authenticated
    using (recipient_id = auth.uid())
    with check (recipient_id = auth.uid());

drop policy if exists "Staff can create notifications" on public.notifications;
create policy "Staff can create notifications"
    on public.notifications for insert
    to authenticated
    with check (public.current_user_role() in ('nurse', 'doctor', 'admin'));

-- -----------------------------------------------------------------------------
-- SEED 74 HOSPITAL BEDS (Idempotent)
-- General Medical (24) + Surgical Recovery (20) + Isolation (16) + ICU (14) = 74
-- -----------------------------------------------------------------------------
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
