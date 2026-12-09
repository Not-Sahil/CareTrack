export const ROLES = {
  NURSE: 'nurse',
  DOCTOR: 'doctor',
  ADMIN: 'admin',
};

export const ROLE_LABELS = {
  [ROLES.NURSE]: 'Nurse',
  [ROLES.DOCTOR]: 'Doctor',
  [ROLES.ADMIN]: 'Administrator',
};

export const ROLE_HOME_ROUTES = {
  [ROLES.NURSE]: '/nurse',
  [ROLES.DOCTOR]: '/doctor',
  [ROLES.ADMIN]: '/admin',
};

export const DEMO_ACCOUNTS = [
  {
    role: ROLES.NURSE,
    label: 'Demo Nurse',
    name: 'Elena Vance, RN',
    department: 'General Medical Ward',
    email:
      import.meta.env.VITE_DEMO_NURSE_EMAIL || 'nurse.demo@caretrack.local',
    password:
      import.meta.env.VITE_DEMO_NURSE_PASSWORD || 'CareTrack#Nurse2026',
  },
  {
    role: ROLES.DOCTOR,
    label: 'Demo Doctor',
    name: 'Dr. Marcus Sterling',
    department: 'Internal Medicine',
    email:
      import.meta.env.VITE_DEMO_DOCTOR_EMAIL || 'doctor.demo@caretrack.local',
    password:
      import.meta.env.VITE_DEMO_DOCTOR_PASSWORD || 'CareTrack#Doctor2026',
  },
  {
    role: ROLES.ADMIN,
    label: 'Demo Admin',
    name: 'Claire Bennett',
    department: 'Hospital Operations',
    email:
      import.meta.env.VITE_DEMO_ADMIN_EMAIL || 'admin.demo@caretrack.local',
    password:
      import.meta.env.VITE_DEMO_ADMIN_PASSWORD || 'CareTrack#Admin2026',
  },
];
