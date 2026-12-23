import axios from 'axios';

export const TOKEN_KEY = 'loconet_token';
export const USER_KEY = 'loconet_user';
export const LOCATION_KEY = 'loconet_location';

const baseURL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');

const api = axios.create({
  baseURL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 60000, // Render free tier cold starts can take ~50s
});

// Public endpoints must NOT carry a (possibly stale) bearer token.
const isPublic = (url = '') =>
  url.includes('/api/auth/') || url.includes('/api/users/register');

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token && !isPublic(config.url)) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || '';
    if (status === 401 && !isPublic(url)) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem(LOCATION_KEY);
      if (window.location.pathname !== '/login') {
        window.location.assign('/login');
      }
    }
    return Promise.reject(error);
  }
);

export async function uploadToPresignedUrl(uploadUrl, file) {
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    body: file,
  });
  if (!res.ok) {
    throw new Error(`S3 upload failed (${res.status})`);
  }
}

export function getErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err?.response) {
    return err?.message || 'Cannot reach the server. Check your connection or VITE_API_BASE_URL.';
  }
  const data = err.response.data;
  if (typeof data === 'string' && data.trim()) return data;
  if (data?.message) return data.message;
  if (data && typeof data === 'object') {
    const vals = Object.values(data).filter((v) => typeof v === 'string' && v.trim());
    if (vals.length) return vals.join(' · ');
  }
  if (data?.error) return data.error;
  return fallback;
}

export default api;