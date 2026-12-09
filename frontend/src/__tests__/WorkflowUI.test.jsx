import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockApi = vi.hoisted(() => ({
  bedsList: vi.fn(),
  patientsList: vi.fn(),
  staffList: vi.fn(),
  registerPatient: vi.fn(),
  assignBed: vi.fn(),
  getPatientDetail: vi.fn(),
  pendingTemps: vi.fn(),
  patientHistory: vi.fn(),
  recordTemp: vi.fn(),
  analyticsOverview: vi.fn(),
  dischargeEligible: vi.fn(),
  dischargeApprove: vi.fn(),
  dischargeReject: vi.fn(),
  listNotifications: vi.fn(),
}));

vi.mock('../services/supabaseClient', () => ({
  isSupabaseConfigured: false,
  supabase: null,
}));

vi.mock('../services/api', () => ({
  getApiErrorMessage: (err, fallback) => err?.message || fallback,
  authApi: {
    getMe: vi.fn(),
    checkDatabaseHealth: vi.fn(),
    logoutBackend: vi.fn(),
    listNotifications: mockApi.listNotifications,
    markNotificationRead: vi.fn(),
  },
  dischargeApi: {
    listEligible: mockApi.dischargeEligible,
    approve: mockApi.dischargeApprove,
    reject: mockApi.dischargeReject,
  },
  bedsApi: {
    list: mockApi.bedsList,
    updateStatus: vi.fn(),
  },
  patientsApi: {
    list: mockApi.patientsList,
    listStaff: mockApi.staffList,
    register: mockApi.registerPatient,
    getDetail: mockApi.getPatientDetail,
    assignBed: mockApi.assignBed,
  },
  temperaturesApi: {
    listPending: mockApi.pendingTemps,
    getPatientHistory: mockApi.patientHistory,
    record: mockApi.recordTemp,
  },
  analyticsApi: {
    getOverview: mockApi.analyticsOverview,
  },
}));

import App from '../App';

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

describe('CareTrack Stage 3 Patient Management & Temperature Monitoring UI', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();

    const beds = Array.from({ length: 74 }, (_, idx) => ({
      id: `bed-${idx + 1}`,
      bed_number: `GM-${101 + idx}`,
      ward: 'General Medical Ward',
      status: idx === 0 ? 'occupied' : idx === 1 ? 'discharged' : 'available',
      patient:
        idx === 0
          ? { id: 'p-1', mrn: 'MRN-100', full_name: 'Jordan Rivera', status: 'admitted' }
          : null,
    }));

    mockApi.bedsList.mockResolvedValue({
      summary: {
        total: 74,
        occupied: 1,
        available: 72,
        discharged: 1,
        maintenance: 0,
        reserved: 0,
      },
      beds,
    });

    mockApi.analyticsOverview.mockResolvedValue({
      total_beds: 74,
      occupied_beds: 1,
      available_beds: 72,
      discharged_beds: 1,
      maintenance_beds: 0,
      active_patients: 1,
      review_eligible_patients: 0,
      fever_alerts_count: 1,
      wards: [
        {
          ward: 'General Medical Ward',
          total: 74,
          occupied: 1,
          available: 72,
          discharged: 1,
          maintenance: 0,
        },
      ],
    });

    mockApi.staffList.mockResolvedValue([
      {
        id: 'nurse-1',
        full_name: 'Elena Vance, RN',
        email: 'nurse.demo@caretrack.local',
        role: 'nurse',
      },
      {
        id: 'doctor-1',
        full_name: 'Dr. Marcus Sterling',
        email: 'doctor.demo@caretrack.local',
        role: 'doctor',
      },
    ]);

    mockApi.patientsList.mockResolvedValue([
      {
        id: 'p-1',
        mrn: 'MRN-100',
        full_name: 'Jordan Rivera',
        date_of_birth: '1985-05-14',
        admission_date: '2026-12-07T08:00:00Z',
        status: 'admitted',
        bed_id: 'bed-1',
        bed_number: 'GM-101',
        ward: 'General Medical Ward',
        assigned_nurse_id: 'nurse-1',
        assigned_nurse_name: 'Elena Vance, RN',
        latest_temperature: 38.4,
        latest_is_fever: true,
        recovery: {
          streak_days: 0,
          progress_days: 0,
          required_days: 3,
          eligible_for_review: false,
          fever_count: 1,
        },
      },
    ]);

    mockApi.pendingTemps.mockResolvedValue([
      {
        patient_id: 'p-1',
        mrn: 'MRN-100',
        full_name: 'Jordan Rivera',
        bed_number: 'GM-101',
        ward: 'General Medical Ward',
        reading_date: '2026-12-09',
        recorded_slots: ['morning'],
        pending_slots: ['afternoon', 'evening'],
        latest_temperature: 38.4,
        latest_is_fever: true,
      },
    ]);

    mockApi.patientHistory.mockResolvedValue({
      patient_id: 'p-1',
      readings: [
        {
          id: 't-1',
          patient_id: 'p-1',
          temperature_celsius: 38.4,
          is_fever: true,
          measurement_site: 'oral',
          reading_date: '2026-12-09',
          reading_slot: 'morning',
          recorded_by_name: 'Elena Vance, RN',
          notes: 'Mild chills',
          recorded_at: '2026-12-09T08:00:00Z',
        },
      ],
      recovery: {
        streak_days: 0,
        progress_days: 0,
        required_days: 3,
        eligible_for_review: false,
        fever_threshold_celsius: 38.0,
        required_readings_per_day: 3,
        fever_count: 1,
        last_fever_temp: 38.4,
        summary_message: 'Recovery streak reset (0/3 days).',
        daily_breakdown: [],
      },
    });

    mockApi.getPatientDetail.mockResolvedValue({
      id: 'p-1',
      mrn: 'MRN-100',
      full_name: 'Jordan Rivera',
      date_of_birth: '1985-05-14',
      gender: 'male',
      admission_date: '2026-12-07T08:00:00Z',
      status: 'under_review',
      diagnosis: 'Viral febrile illness',
      notes: 'Monitoring vitals',
      bed_id: 'bed-1',
      bed_number: 'GM-101',
      ward: 'General Medical Ward',
      bed_status: 'occupied',
      assigned_nurse_name: 'Elena Vance, RN',
      assigned_doctor_name: 'Dr. Marcus Sterling',
      temperature_history: [
        {
          id: 't-1',
          patient_id: 'p-1',
          temperature_celsius: 38.4,
          is_fever: true,
          measurement_site: 'oral',
          reading_date: '2026-12-09',
          reading_slot: 'morning',
          recorded_by_name: 'Elena Vance, RN',
          notes: 'Mild chills',
          recorded_at: '2026-12-09T08:00:00Z',
        },
      ],
      fever_alerts: [
        {
          id: 't-1',
          patient_id: 'p-1',
          temperature_celsius: 38.4,
          is_fever: true,
          reading_date: '2026-12-09',
          reading_slot: 'morning',
          recorded_by_name: 'Elena Vance, RN',
        },
      ],
      recovery: {
        streak_days: 3,
        progress_days: 3,
        required_days: 3,
        eligible_for_review: true,
        fever_threshold_celsius: 38.0,
        required_readings_per_day: 3,
        fever_count: 1,
        last_fever_temp: 38.4,
        summary_message: 'Eligible for doctor review (3 consecutive qualifying fever-free days completed).',
        daily_breakdown: [],
      },
      discharge_review: {
        id: 'dr-1',
        status: 'pending',
        afebrile_hours: 72,
        clinical_notes: 'Eligible for doctor review.',
      },
    });

    mockApi.listNotifications.mockResolvedValue([]);
    mockApi.dischargeEligible.mockResolvedValue([
      {
        id: 'p-1',
        mrn: 'MRN-100',
        full_name: 'Jordan Rivera',
        date_of_birth: '1985-05-14',
        admission_date: '2026-12-07T08:00:00Z',
        status: 'under_review',
        bed_id: 'bed-1',
        bed_number: 'GM-101',
        ward: 'General Medical Ward',
        assigned_nurse_name: 'Elena Vance, RN',
        latest_temperature: 36.7,
        recovery: {
          streak_days: 3,
          progress_days: 3,
          required_days: 3,
          eligible_for_review: true,
          fever_count: 0,
        },
        review: {
          id: 'dr-1',
          status: 'pending',
          afebrile_hours: 72,
        },
      },
    ]);
    mockApi.dischargeApprove.mockResolvedValue({
      patient_id: 'p-1',
      patient_status: 'discharged',
      bed_status: 'available',
      review_status: 'approved',
      notifications_sent: 2,
    });
    mockApi.dischargeReject.mockResolvedValue({
      patient_id: 'p-1',
      patient_status: 'admitted',
      review_status: 'rejected',
      notifications_sent: 1,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('Admin views all 74 beds and filters occupied/available/discharged beds', async () => {
    localStorage.setItem(
      'caretrack_demo_user',
      JSON.stringify({
        id: 'admin-1',
        email: 'admin.demo@caretrack.local',
        name: 'Claire Bennett',
        role: 'admin',
      })
    );
    window.history.pushState({}, '', '/admin');
    render(<App />);

    expect(await screen.findByText('All Hospital Beds (74 of 74)')).toBeTruthy();
    expect(screen.getByText('GM-174')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Discharged \(1\)/i }));
    await waitFor(() => {
      expect(screen.getByText('All Hospital Beds (1 of 74)')).toBeTruthy();
      expect(screen.getByText('GM-102')).toBeTruthy();
    });
  });

  it('Nurse views pending temperature checks, highlights fever >= 38C, and opens Patient Profile', async () => {
    localStorage.setItem(
      'caretrack_demo_user',
      JSON.stringify({
        id: 'nurse-1',
        email: 'nurse.demo@caretrack.local',
        name: 'Elena Vance, RN',
        role: 'nurse',
      })
    );
    window.history.pushState({}, '', '/nurse');
    render(<App />);

    expect(
      await screen.findByText(/Pending Temperature Checks Today \(1\)/i)
    ).toBeTruthy();
    expect(screen.getAllByText('38.4°C').length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByRole('link', { name: /Profile/i })[0]);

    expect(
      (await screen.findAllByText(/Eligible for Doctor Review/i)).length
    ).toBeGreaterThan(0);
    expect(screen.getByText(/Viral febrile illness/i)).toBeTruthy();
    expect(screen.getByText(/Fever Alerts \(1\)/i)).toBeTruthy();
  });

  it('Doctor views eligible patients, rejects with reason, and approves discharge', async () => {
    localStorage.setItem(
      'caretrack_demo_user',
      JSON.stringify({
        id: 'doctor-1',
        email: 'doctor.demo@caretrack.local',
        name: 'Dr. Marcus Sterling',
        role: 'doctor',
      })
    );
    window.history.pushState({}, '', '/doctor');
    render(<App />);

    expect(
      await screen.findByText(/Patients Eligible for Discharge Review \(1\)/i)
    ).toBeTruthy();
    expect(
      await screen.findByText(/Discharge Decision — Jordan Rivera/i)
    ).toBeTruthy();

    const reasonInput = screen.getByPlaceholderText(
      /Required clinical reason for rejecting discharge/i
    );
    fireEvent.change(reasonInput, {
      target: { value: 'Observe night vitals 24h longer' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Reject Discharge/i }));

    await waitFor(() => {
      expect(mockApi.dischargeReject).toHaveBeenCalledWith(
        'p-1',
        'Observe night vitals 24h longer'
      );
    });
    expect(
      await screen.findByText(/Rejected discharge for Jordan Rivera/i)
    ).toBeTruthy();

    // Approve discharge on the currently selected eligible patient
    expect(
      await screen.findByText(/Discharge Decision — Jordan Rivera/i)
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Approve Discharge/i }));
    await waitFor(() => {
      expect(mockApi.dischargeApprove).toHaveBeenCalledWith('p-1', '');
    });
  });
});
