import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/supabaseClient', () => ({
  isSupabaseConfigured: false,
  supabase: null,
}));

vi.mock('../services/api', () => ({
  getApiErrorMessage: (err, fallback) => err?.message || fallback,
  authApi: {
    getMe: vi.fn().mockResolvedValue(null),
    checkDatabaseHealth: vi.fn().mockResolvedValue({ connected: true }),
    logoutBackend: vi.fn().mockResolvedValue({ success: true }),
    listNotifications: vi.fn().mockResolvedValue([]),
    markNotificationRead: vi.fn().mockResolvedValue({ success: true }),
  },
  bedsApi: {
    list: vi.fn().mockResolvedValue({
      summary: { total: 0, available: 0, occupied: 0, discharged: 0, maintenance: 0, reserved: 0 },
      beds: [],
    }),
    updateStatus: vi.fn(),
  },
  patientsApi: {
    list: vi.fn().mockResolvedValue([]),
    listStaff: vi.fn().mockResolvedValue([]),
    register: vi.fn(),
    getDetail: vi.fn(),
    assignBed: vi.fn(),
  },
  temperaturesApi: {
    listPending: vi.fn().mockResolvedValue([]),
    getPatientHistory: vi.fn().mockResolvedValue({ readings: [], recovery: null }),
    record: vi.fn(),
  },
  analyticsApi: {
    getOverview: vi.fn().mockResolvedValue({
      total_beds: 0,
      occupied_beds: 0,
      available_beds: 0,
      discharged_beds: 0,
      maintenance_beds: 0,
      active_patients: 0,
      review_eligible_patients: 0,
      fever_alerts_count: 0,
      wards: [],
    }),
  },
  dischargeApi: {
    listEligible: vi.fn().mockResolvedValue([]),
    approve: vi.fn(),
    reject: vi.fn(),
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

describe('CareTrack Authentication, Protected Routes, and Role Redirects', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('redirects unauthenticated access on protected routes to /login', async () => {
    window.history.pushState({}, '', '/admin');
    render(<App />);

    expect(
      await screen.findByText(/CareTrack Clinical Portal/i)
    ).toBeTruthy();
    expect(window.location.pathname).toBe('/login');
  });

  it('signs in as Demo Nurse, enforces role route protection, persists session, and logs out', async () => {
    window.history.pushState({}, '', '/login');
    const { unmount } = render(<App />);

    const demoNurseBtn = await screen.findByRole('button', {
      name: /Demo Nurse/i,
    });
    fireEvent.click(demoNurseBtn);

    expect(
      await screen.findByText(/Nurse Station Dashboard/i)
    ).toBeTruthy();
    expect(window.location.pathname).toBe('/nurse');

    unmount();
    window.history.pushState({}, '', '/admin');
    render(<App />);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/nurse');
    });
    expect(
      await screen.findByText(/Nurse Station Dashboard/i)
    ).toBeTruthy();

    const signOutBtn = screen.getByRole('button', { name: /Sign Out/i });
    fireEvent.click(signOutBtn);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
    });
    expect(
      await screen.findByText(/CareTrack Clinical Portal/i)
    ).toBeTruthy();
  });

  it('signs in as Demo Doctor and redirects to /doctor', async () => {
    window.history.pushState({}, '', '/login');
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: /Demo Doctor/i }));

    expect(
      await screen.findByText(/Doctor Clinical Dashboard/i)
    ).toBeTruthy();
    expect(window.location.pathname).toBe('/doctor');
  });

  it('signs in as Demo Admin and redirects to /admin', async () => {
    window.history.pushState({}, '', '/login');
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: /Demo Admin/i }));

    expect(
      await screen.findByText(/Hospital Administration Dashboard/i)
    ).toBeTruthy();
    expect(window.location.pathname).toBe('/admin');
  });
});
