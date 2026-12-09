import axios from 'axios';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  async (config) => {
    let token = localStorage.getItem('caretrack_token');

    if (isSupabaseConfigured && supabase) {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.access_token) {
        token = data.session.access_token;
      }
    }

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('caretrack_token');
    }
    return Promise.reject(error);
  }
);

export function getApiErrorMessage(error, fallback = 'Request failed.') {
  const apiMsg = error?.response?.data?.error?.message;
  if (apiMsg) return apiMsg;
  if (error?.message) return error.message;
  return fallback;
}

export const checkBackendHealth = async () => {
  const rootUrl = API_BASE_URL.replace(/\/api\/v1\/?$/, '');
  const response = await axios.get(`${rootUrl}/health`, { timeout: 5000 });
  return response.data;
};

export const authApi = {
  getMe: async () => {
    const response = await api.get('/auth/me');
    return response.data;
  },
  checkDatabaseHealth: async () => {
    const response = await api.get('/auth/db-health');
    return response.data;
  },
  logoutBackend: async () => {
    const response = await api.post('/auth/logout');
    return response.data;
  },
  listNotifications: async () => {
    const response = await api.get('/auth/notifications');
    return response.data;
  },
  markNotificationRead: async (notificationId) => {
    const response = await api.patch(`/auth/notifications/${notificationId}/read`);
    return response.data;
  },
};

export const dischargeApi = {
  listEligible: async () => {
    const response = await api.get('/discharge/eligible');
    return response.data;
  },
  approve: async (patientId, clinicalNotes) => {
    const response = await api.post(`/discharge/${patientId}/approve`, {
      clinical_notes: clinicalNotes || null,
    });
    return response.data;
  },
  reject: async (patientId, reason) => {
    const response = await api.post(`/discharge/${patientId}/reject`, {
      reason,
    });
    return response.data;
  },
};

export const bedsApi = {
  list: async (params = {}) => {
    const response = await api.get('/beds', { params });
    return response.data;
  },
  updateStatus: async (bedId, status) => {
    const response = await api.patch(`/beds/${bedId}`, { status });
    return response.data;
  },
};

export const patientsApi = {
  list: async (params = {}) => {
    const response = await api.get('/patients', { params });
    return response.data;
  },
  listStaff: async (role) => {
    const response = await api.get('/patients/staff', {
      params: role ? { role } : {},
    });
    return response.data;
  },
  register: async (payload) => {
    const response = await api.post('/patients', payload);
    return response.data;
  },
  getDetail: async (patientId) => {
    const response = await api.get(`/patients/${patientId}`);
    return response.data;
  },
  assignBed: async (patientId, bedId) => {
    const response = await api.post(`/patients/${patientId}/assign-bed`, {
      bed_id: bedId,
    });
    return response.data;
  },
};

export const temperaturesApi = {
  listPending: async (params = {}) => {
    const response = await api.get('/temperatures/pending', { params });
    return response.data;
  },
  getPatientHistory: async (patientId) => {
    const response = await api.get(`/temperatures/patient/${patientId}`);
    return response.data;
  },
  record: async (payload) => {
    const response = await api.post('/temperatures', payload);
    return response.data;
  },
};

export const analyticsApi = {
  getOverview: async () => {
    const response = await api.get('/analytics/overview');
    return response.data;
  },
};

export default api;
