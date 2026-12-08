import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
});

let redirectingToLogin = false;

export function clearSessionStorage() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  localStorage.removeItem('kin_currency');
}

// Add a request interceptor to attach the JWT token to every request
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: handle expired/invalid sessions globally
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    const msg = String(error.response?.data?.message || '');

    const isAuthEndpoint = url.includes('/auth/login') || url.includes('/auth/register');
    const isUserNotFound404 = status === 404 && /user not found/i.test(msg);

    if (!isAuthEndpoint && (status === 401 || isUserNotFound404)) {
      clearSessionStorage();
      const onAuthPage =
        window.location.pathname.startsWith('/login') ||
        window.location.pathname.startsWith('/register');
      if (!onAuthPage && !redirectingToLogin) {
        redirectingToLogin = true;
        window.location.assign('/login?expired=1');
      }
    }

    return Promise.reject(error);
  }
);

export default api;
