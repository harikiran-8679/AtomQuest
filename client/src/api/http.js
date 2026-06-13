import axios from 'axios';

const http = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

// Inject JWT token
http.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle auth errors
http.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const code = error.response.data?.code;
      if (code === 'TOKEN_EXPIRED') {
        localStorage.removeItem('token');
        window.location.href = '/login?reason=expired';
      }
    }
    return Promise.reject(error);
  }
);

export default http;
