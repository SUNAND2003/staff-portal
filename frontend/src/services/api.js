// ─── Real Backend API ─────────────────────────────────────────────────────────
// Resolves and normalizes the backend API URL.
// Accepts VITE_API_URL or VITE_API_BASE_URL.
// Ensures the resulting BASE_URL always ends in '/api' without double slashes:
//   "https://staff-portal-tool.onrender.com"     -> "https://staff-portal-tool.onrender.com/api"
//   "https://staff-portal-tool.onrender.com/"    -> "https://staff-portal-tool.onrender.com/api"
//   "https://staff-portal-tool.onrender.com/api" -> "https://staff-portal-tool.onrender.com/api"
export const getBaseApiUrl = () => {
  const envUrl = (
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    'http://localhost:5000/api'
  ).trim();

  const stripped = envUrl.replace(/\/+$/, '');
  return stripped.endsWith('/api') ? stripped : `${stripped}/api`;
};

const BASE_URL = getBaseApiUrl();

// Join the base URL and an endpoint path safely:
// Handles '/auth/login', 'auth/login', '/api/auth/login', etc.
const buildUrl = (path) => {
  let cleanPath = String(path)
    .trim()
    .replace(/^\/+/, '')      // no leading slash on the path
    .replace(/\/{2,}/g, '/'); // no doubled slashes inside it

  // If path already starts with 'api/', strip it because BASE_URL already ends with '/api'
  if (cleanPath.startsWith('api/')) {
    cleanPath = cleanPath.slice(4);
  }

  return `${BASE_URL}/${cleanPath}`;
};

// ─── HTTP Helper ──────────────────────────────────────────────────────────────

const getToken = () => {
  try {
    const state = JSON.parse(localStorage.getItem('auth-storage') || '{}');
    return state?.state?.token || null;
  } catch {
    return null;
  }
};

const request = async (method, path, body = null, isFormData = false) => {
  const token = getToken();

  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (!isFormData) headers['Content-Type'] = 'application/json';

  const options = {
    method,
    headers,
    ...(body && { body: isFormData ? body : JSON.stringify(body) }),
  };

  try {
    const res = await fetch(buildUrl(path), options);
    const data = await res.json().catch(() => ({}));

    // Handle authentication errors (401)
    if (res.status === 401) {
      if (token) {
        // An authenticated request was rejected -> the session really expired.
        // Clear auth and send the user back to the login screen.
        localStorage.removeItem('auth-storage');
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        sessionStorage.clear();
        if (typeof window !== 'undefined') {
          window.location.href = '/login';
        }
        throw new Error(data.message || 'Session expired. Please login again.');
      }

      // No token was sent, so this is an unauthenticated call — failed login attempt.
      throw new Error(data.message || 'Invalid username or password.');
    }

    // Handle authorization errors (403)
    if (res.status === 403) {
      const err = new Error(data.message || 'Access denied. You do not have permission.');
      err.code = data.code;
      err.status = 403;
      err.data = data;
      throw err;
    }

    // Handle service unavailable / database not connected (503)
    if (res.status === 503) {
      throw new Error(data.message || 'Database is connecting. Please retry in a moment.');
    }

    // Handle route not found (404)
    if (res.status === 404) {
      throw new Error(data.message || 'Requested API endpoint was not found.');
    }

    // Handle other error responses
    if (!res.ok) {
      const err = new Error(data.message || `Request failed with status ${res.status}`);
      err.code = data.code;
      err.status = res.status;
      err.data = data;
      throw err;
    }

    return data;
  } catch (error) {
    // A TypeError from fetch means the request never got a response: the server
    // was unreachable, the URL is wrong, or the response was blocked by CORS.
    if (
      error instanceof TypeError &&
      /fetch|network|load failed/i.test(error.message || '')
    ) {
      const host = BASE_URL.replace(/^https?:\/\//, '').split('/')[0];
      console.error(`API request failed: ${method} ${buildUrl(path)}`, error);
      throw new Error(
        `Network error: the server at ${host} could not be reached. ` +
          'Please check your connection and try again.',
        { cause: error }
      );
    }
    throw error;
  }
};

const get    = (path)         => request('GET',    path);
const post   = (path, body)   => request('POST',   path, body);
const patch  = (path, body)   => request('PATCH',  path, body);
const del    = (path)         => request('DELETE', path);
const upload = (path, form)   => request('POST',   path, form, true);

export { get, post, patch, del, upload };

// ─── Keep mock data exports so existing imports don't break ───────────────────
export { generateId, mockDelay } from '../utils/helpers';

export const generateWeeklyData  = () => [];
export const generateMonthlyData = () => [];

// ─── Auth API ─────────────────────────────────────────────────────────────────

export const authAPI = {
  // credentials: { username, password, role? }
  login: (credentials) => post('/auth/login', credentials),

  logout: () => post('/auth/logout'),

  getMe: () => get('/auth/me'),

  forgotPassword: (email) => post('/auth/forgot-password', { email }),

  changePassword: (currentPassword, newPassword) =>
    patch('/auth/change-password', { currentPassword, newPassword }),
};

// ─── Punch API ────────────────────────────────────────────────────────────────
export const punchAPI = {
  // Check live network access status for punching
  getNetworkStatus: () => get('/attendance/network-status'),

  // Record a punch event
  recordPunch: (data) => post('/attendance/punch', data),

  // Get today's punches for current user
  getTodayPunches: () => get('/attendance/punches/today'),

  // Get all punches for current user
  getMyPunches: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/attendance/punches/my${params ? '?' + params : ''}`);
  },

  // Get all live punches for today (admin/manager)
  getLivePunches: (limit = 50, skip = 0) => 
    get(`/attendance/punches/live?limit=${limit}&skip=${skip}`),

  // Get punches for specific employee (admin/manager)
  getEmployeePunches: (employeeId, date = null) => {
    const dateParam = date ? `&date=${date}` : '';
    return get(`/attendance/punches/employee/${employeeId}?limit=50${dateParam}`);
  },

  // Get all punches with pagination (admin/manager)
  getAllPunches: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/attendance/punches/all${params ? '?' + params : ''}`);
  },
};

// ─── Attendance API ───────────────────────────────────────────────────────────

export const attendanceAPI = {
  checkIn: () => post('/attendance/checkin'),

  checkOut: () => post('/attendance/checkout'),

  breakIn:  () => post('/attendance/break/start'),
  breakOut: () => post('/attendance/break/end'),

  // alias used in some components
  breakStart: () => post('/attendance/break/start'),
  breakEnd:   () => post('/attendance/break/end'),

  getToday: () => get('/attendance/today'),

  // filter: { month, year } or { from, to }
  getMyAttendance: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/attendance/my${params ? '?' + params : ''}`);
  },

  // Admin/Manager — filter: { date, department }
  getAllAttendance: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/attendance/all${params ? '?' + params : ''}`);
  },

  // filter: { month, year, employeeId }
  getReport: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/attendance/report${params ? '?' + params : ''}`);
  },

  // Admin/Manager update
  updateAttendance: (id, data) => patch(`/attendance/${id}`, data),
};

// ─── Task API ─────────────────────────────────────────────────────────────────

export const taskAPI = {
  // filter: { status, priority }
  getMyTasks: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/tasks/my${params ? '?' + params : ''}`);
  },

  // Admin/Manager — filter: { status, priority, assignedTo, department }
  getAllTasks: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/tasks/all${params ? '?' + params : ''}`);
  },

  getById: (id) => get(`/tasks/${id}`),

  // data: { title, description, assignedTo, priority, dueDate, tags }
  createTask: (data) => post('/tasks', data),

  // data: { status, progress, title, description, priority, dueDate }
  updateTask: (id, data) => patch(`/tasks/${id}`, data),

  deleteTask: (id) => del(`/tasks/${id}`),
};

// ─── Leave API ────────────────────────────────────────────────────────────────

export const leaveAPI = {
  // filter: { status, type }
  getMyLeaves: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/leaves/my${params ? '?' + params : ''}`);
  },

  getLeaveBalance: () => get('/leaves/balance'),

  // Admin/Manager — filter: { status, type, department }
  getAllLeaves: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/leaves/all${params ? '?' + params : ''}`);
  },

  getById: (id) => get(`/leaves/${id}`),

  // data: { type, startDate, endDate, reason }
  applyLeave: (data) => post('/leaves', data),

  cancelLeave: (id) => patch(`/leaves/${id}/cancel`),

  // note is optional
  approveLeave: (id, note = '') => patch(`/leaves/${id}/approve`, { note }),

  rejectLeave: (id, note = '') => patch(`/leaves/${id}/reject`, { note }),
};

// ─── Employee API ─────────────────────────────────────────────────────────────

export const employeeAPI = {
  // filter: { department, role, status, search }
  getAll: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/employees${params ? '?' + params : ''}`);
  },

  getById: (id) => get(`/employees/${id}`),

  // data: { username, password, name, department, role, email, designation, phone }
  create: (data) => post('/employees', data),

  // data: any updatable fields
  update: (id, data) => patch(`/employees/${id}`, data),

  toggleStatus: (id) => patch(`/employees/${id}/toggle-status`),

  resetPassword: (id, newPassword) => patch(`/employees/${id}/reset-password`, { newPassword }),

  delete: (id) => del(`/employees/${id}`),

  // filter: { month, year }
  getAttendanceSummary: (id, filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/employees/${id}/attendance-summary${params ? '?' + params : ''}`);
  },
};

// ─── Work Log API ─────────────────────────────────────────────────────────────

export const workLogAPI = {
  getToday: () => get('/worklogs/today'),

  // filter: { from, to, date }
  getMyLogs: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/worklogs${params ? '?' + params : ''}`);
  },

  // Admin/Manager
  getAllLogs: (filter = {}) => {
    const params = new URLSearchParams(filter).toString();
    return get(`/worklogs/all${params ? '?' + params : ''}`);
  },

  // data: { title, description, tags }
  addLog: (data) => post('/worklogs', data),

  pauseLog: (id) => patch(`/worklogs/${id}/pause`),

  resumeLog: (id) => patch(`/worklogs/${id}/resume`),

  endLog: (id) => patch(`/worklogs/${id}/end`),

  deleteLog: (id) => del(`/worklogs/${id}`),
};

// ─── Reports API ──────────────────────────────────────────────────────────────

export const reportsAPI = {
  // filter: 'today' | 'week' | 'month' | 'custom'
  // params: { filter, from, to, employeeId }
  get: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return get(`/reports${query ? '?' + query : ''}`);
  },

  // Admin dashboard stats
  getAdminStats: () => get('/reports/admin'),
};

// ─── Profile API ──────────────────────────────────────────────────────────────

export const profileAPI = {
  get: () => get('/profile'),

  // data: { name, email, phone, address, bio, designation, skills, emergencyContact }
  update: (data) => patch('/profile', data),

  // avatarFile: File object
  uploadAvatar: (avatarFile) => {
    const form = new FormData();
    form.append('avatar', avatarFile);
    return upload('/profile/avatar', form);
  },

  deleteAvatar: () => del('/profile/avatar'),
};

// ─── Config API ───────────────────────────────────────────────────────────────

export const configAPI = {
  getWorkingHours: () => get('/config/working-hours'),

  // data: { punchInTime, punchOutTime, lateThresholdMinutes, breakDurationMinutes, notes }
  updateWorkingHours: (data) => patch('/config/working-hours', data),
};

// ─── Keep MOCK exports so any component that imports them doesn't crash ────────
export const MOCK_USER      = {};
export const MOCK_EMPLOYEES = [];
export const MOCK_TASKS     = [];
export const MOCK_LEAVES    = [];
export const MOCK_WORK_LOGS = [];