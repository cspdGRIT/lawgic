import axios from 'axios';
import { Capacitor } from '@capacitor/core';
import type { AccessOffer, AccessRequest, Growth, Invite, ManagedUser, User } from '../types';

export const API_BASE = import.meta.env.VITE_API_URL || '';

// ── In-memory token store (immune to XSS) ─────────────────────────────────────
let _accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  _accessToken = token;
}

export function getAccessToken(): string | null {
  return _accessToken;
}

// ── Axios instance ─────────────────────────────────────────────────────────────
export const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true, // send httpOnly refresh cookie on every request
});

let _startup: Promise<unknown> = Promise.resolve();

/** Signs a returning visitor back in from their refresh cookie. Call once, at startup. */
export function restoreSession(): Promise<{ access_token: string; user: User }> {
  const session = api.post('/api/v1/auth/refresh').then((r) => r.data);
  _startup = session.catch(() => {});
  return session;
}

// Attach access token from memory
api.interceptors.request.use(async (config) => {
  // Pages show before the session is restored, so someone can sign in meanwhile. Wait, or
  // the restored session's reply could arrive last and replace the account just signed in.
  if (!config.url?.includes('/auth/refresh')) await _startup;
  if (_accessToken) config.headers.Authorization = `Bearer ${_accessToken}`;
  return config;
});

// ── Refresh-and-retry interceptor ─────────────────────────────────────────────
let _isRefreshing = false;
type Resolver = { resolve: (token: string) => void; reject: (err: unknown) => void };
let _refreshQueue: Resolver[] = [];

api.interceptors.response.use(
  (r) => r,
  async (error) => {
    // Paid actions (issue navigator, lawyer match, research search, document/case
    // unlock) return 402 with this shape once subscription quota AND credits are both
    // exhausted — send the user to the buy-credits/subscribe screen instead of a raw
    // error. Endpoints that stream via plain fetch() (not this axios instance) check
    // for this same shape inline.
    if (error.response?.status === 402 && error.response?.data?.detail?.error === 'payment_required') {
      window.dispatchEvent(new Event('lawgic:access-pending'));
      return Promise.reject(error);
    }

    // Pages render `detail` directly, and React crashes on FastAPI's 422 list of field
    // errors, so turn it into its message.
    if (Array.isArray(error.response?.data?.detail)) {
      error.response.data.detail = errorMessage(error, 'Please check what you entered and try again.');
      return Promise.reject(error);
    }

    // Same for this structured refusal.
    if (error.response?.status === 403 && error.response?.data?.detail?.error === 'feature_not_included') {
      error.response.data.detail = error.response.data.detail.message;
      return Promise.reject(error);
    }

    const original = error.config;

    // Only retry on 401; skip refresh endpoint itself to avoid infinite loops
    if (
      error.response?.status !== 401 ||
      original._retry ||
      original.url?.includes('/auth/refresh')
    ) {
      return Promise.reject(error);
    }

    original._retry = true;

    if (_isRefreshing) {
      // Queue this request until the in-flight refresh completes
      return new Promise<string>((resolve, reject) => {
        _refreshQueue.push({ resolve, reject });
      }).then((token) => {
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      });
    }

    _isRefreshing = true;

    try {
      const res = await axios.post(
        `${API_BASE}/api/v1/auth/refresh`,
        {},
        { withCredentials: true }
      );
      const newToken: string = res.data.access_token;
      setAccessToken(newToken);
      _refreshQueue.forEach((q) => q.resolve(newToken));
      _refreshQueue = [];
      original.headers.Authorization = `Bearer ${newToken}`;
      return api(original);
    } catch (refreshErr) {
      _refreshQueue.forEach((q) => q.reject(refreshErr));
      _refreshQueue = [];
      setAccessToken(null);
      window.dispatchEvent(new Event('lawgic:logout'));
      return Promise.reject(error);
    } finally {
      _isRefreshing = false;
    }
  }
);

/** Readable text from any API failure, including FastAPI's 422 list of field errors. */
export function errorMessage(err: unknown, fallback: string): string {
  const detail = (err as any)?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg.replace(/^Value error, /, '');
  return detail?.message || fallback;
}

// ── API modules ────────────────────────────────────────────────────────────────

export const authAPI = {
  register: (data: unknown) => api.post('/api/v1/auth/register', data).then((r) => r.data),
  explore: (data: { email: string; phone: string }) => api.post('/api/v1/auth/explore', data).then((r) => r.data),
  login: (data: unknown) => api.post('/api/v1/auth/login', data).then((r) => r.data),
  me: () => api.get('/api/v1/auth/me').then((r) => r.data),
  googleAuth: (token: string) => api.post('/api/v1/auth/google', { token }).then((r) => r.data),
  requestOtp: (phone: string) => api.post('/api/v1/auth/otp/request', { phone }).then((r) => r.data),
  verifyOtp: (phone: string, otp: string, full_name?: string) =>
    api.post('/api/v1/auth/otp/verify', { phone, otp, full_name }).then((r) => r.data),
  // withCredentials already set on instance — cookie auto-sent
  logout: () => api.post('/api/v1/auth/logout').then((r) => r.data),
};

export const accessAPI = {
  status: () => api.get('/api/v1/access/status').then((r) => r.data),
  packs: () => api.get('/api/v1/access/packs').then((r) => r.data),
  paymentInfo: (pack = 'starter') => api.get(`/api/v1/access/payment-info?pack=${pack}`).then((r) => r.data),
  submitRequest: (data: {
    kind: 'payment' | 'access'; pack?: string; interest?: string; utr_reference?: string; note?: string;
    full_name?: string; password?: string;
  }) =>
    api.post('/api/v1/access/requests', data).then((r) => r.data),
  adminListRequests: (status = 'pending'): Promise<AccessRequest[]> =>
    api.get(`/api/v1/access/admin/requests?status=${status}`).then((r) => r.data),
  /** An access request needs an offer; a payment just adds the credits that were bought. */
  adminApprove: (id: number, offer?: AccessOffer) =>
    api.post(`/api/v1/access/admin/requests/${id}/approve`, offer).then((r) => r.data),
  adminReject: (id: number) => api.post(`/api/v1/access/admin/requests/${id}/reject`).then((r) => r.data),
  adminGrowth: (days: string): Promise<Growth> =>
    api.get(`/api/v1/access/admin/growth?days=${days}`).then((r) => r.data),
  adminListUsers: (): Promise<ManagedUser[]> => api.get('/api/v1/access/admin/users').then((r) => r.data),
  adminCreateUser: (
    data: AccessOffer & { login: string; full_name: string; password: string | null }
  ): Promise<ManagedUser & { password: string }> => api.post('/api/v1/access/admin/users', data).then((r) => r.data),
  adminChangeAccess: (id: number, data: AccessOffer): Promise<ManagedUser> =>
    api.put(`/api/v1/access/admin/users/${id}/access`, data).then((r) => r.data),
  adminSetUserActive: (id: number, active: boolean): Promise<ManagedUser> =>
    api.post(`/api/v1/access/admin/users/${id}/${active ? 'activate' : 'deactivate'}`).then((r) => r.data),
  adminListInvites: (): Promise<Invite[]> => api.get('/api/v1/access/admin/invites').then((r) => r.data),
  adminCreateInvite: (
    data: AccessOffer & { note: string | null; max_uses: number; expires_in_days: number }
  ): Promise<Invite & { token: string }> => api.post('/api/v1/access/admin/invites', data).then((r) => r.data),
  adminRevokeInvite: (id: number): Promise<Invite> =>
    api.post(`/api/v1/access/admin/invites/${id}/revoke`).then((r) => r.data),
};

export const inviteAPI = {
  lookup: (token: string) => api.post('/api/v1/access/invites/lookup', { token }).then((r) => r.data),
  accept: (data: { token: string; full_name: string; email: string; password: string }) =>
    api.post('/api/v1/access/invites/accept', data).then((r) => r.data),
};

// In the mobile apps the page origin is a local shell address, useless in a shared link.
export const inviteUrl = (token: string) =>
  `${Capacitor.isNativePlatform() ? 'https://lawgic-dusky.vercel.app' : window.location.origin}/join#${token}`;

export const casesAPI = {
  // Trailing slash matters — the backend router is mounted at "/" with
  // redirect_slashes=False, so a bare "/api/v1/cases" 404s instead of redirecting.
  list: (page = 1, limit = 20) =>
    api.get(`/api/v1/cases/?skip=${(page - 1) * limit}&limit=${limit}`).then((r) => r.data),
  create: (data: unknown) => api.post('/api/v1/cases/', data).then((r) => r.data),
  get: (id: number) => api.get(`/api/v1/cases/${id}`).then((r) => r.data),
  update: (id: number, data: unknown) => api.put(`/api/v1/cases/${id}`, data).then((r) => r.data),
  delete: (id: number) => api.delete(`/api/v1/cases/${id}`),
  unlock: (id: number) => api.post(`/api/v1/cases/${id}/unlock`).then((r) => r.data),
};

export const documentsAPI = {
  list: () => api.get('/api/v1/documents/').then((r) => r.data),
  get: (id: number) => api.get(`/api/v1/documents/${id}`).then((r) => r.data),
  delete: (id: number) => api.delete(`/api/v1/documents/${id}`),
  getTemplates: () => api.get('/api/v1/documents/templates').then((r) => r.data),
  getTemplate: (id: string) => api.get(`/api/v1/documents/templates/${id}`).then((r) => r.data),
  unlock: (id: number) => api.post(`/api/v1/documents/${id}/unlock`).then((r) => r.data),
};

export const lawyersAPI = {
  list: (params?: unknown) => api.get('/api/v1/lawyers/', { params }).then((r) => r.data),
  get: (id: number) => api.get(`/api/v1/lawyers/${id}`).then((r) => r.data),
  match: (data: unknown) => api.post('/api/v1/lawyers/match', data).then((r) => r.data),
};

export const researchAPI = {
  search: (data: unknown) => api.post('/api/v1/research/search', data).then((r) => r.data),
};

export const legalAidAPI = {
  checkEligibility: (data: unknown) => api.post('/api/v1/legal-aid/check-eligibility', data).then((r) => r.data),
};

export const educationAPI = {
  getCourses: () => api.get('/api/v1/education/courses').then((r) => r.data),
  getCourse: (id: string) => api.get(`/api/v1/education/courses/${id}`).then((r) => r.data),
  submitQuiz: (id: string, answers: number[]) =>
    api.post(`/api/v1/education/courses/${id}/quiz/submit`, { answers }).then((r) => r.data),
};

export interface StudySource {
  subject: string;
  title: string;
  unit: number;
  unit_title: string;
}

export const studyAPI = {
  ask: (data: {
    question: string; subject?: string; history: { role: string; content: string }[]; use_credit: boolean;
  }): Promise<{ answer: string; sources: StudySource[] }> => api.post('/api/v1/study/ask', data).then((r) => r.data),
};

export const chatAPI = {
  message: (data: unknown) => api.post('/api/v1/chat/message', data).then((r) => r.data),
  history: (sessionId: string) => api.get(`/api/v1/chat/history/${sessionId}`).then((r) => r.data),
};

export const paymentsAPI = {
  plans: () => api.get('/api/v1/payments/plans').then((r) => r.data),
  subscription: () => api.get('/api/v1/payments/subscription').then((r) => r.data),
  createOrder: (plan: string) => api.post('/api/v1/payments/create-order', { plan }).then((r) => r.data),
  verify: (data: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
    api.post('/api/v1/payments/verify', data).then((r) => r.data),
  cancel: () => api.post('/api/v1/payments/cancel').then((r) => r.data),
};

export const generateSessionId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

export const getSSEUrl = (path: string) => `${API_BASE}${path}`;

export const getWSUrl = (sessionId: string, token: string) => {
  // In dev, API_BASE is empty so fall back to window.location.host (proxied by Vite).
  // In production, API_BASE is the Render backend URL (https://…); convert to wss://.
  if (API_BASE) {
    const wsBase = API_BASE.replace(/^https?/, (p: string) => (p === 'https' ? 'wss' : 'ws'));
    return `${wsBase}/api/v1/chat/ws/${sessionId}?token=${token}`;
  }
  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${window.location.host}/api/v1/chat/ws/${sessionId}?token=${token}`;
};
