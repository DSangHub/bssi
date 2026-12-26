'use strict';

const API_BASE = localStorage.getItem('bssi_api_base') || 'http://localhost:8080';

const state = {
  token: localStorage.getItem('bssi_token') || null,
  user: safeJSON(localStorage.getItem('bssi_user')),
  businesses: [],
  campaigns: [],
  ads: [],
  voiceActive: false,
  lang: localStorage.getItem('bssi_lang') || 'en',
};

function safeJSON(s) { try { return JSON.parse(s); } catch { return null; } }const I18N = {
  en: {
    brand: 'Boss Intelligence',
    tagline: 'AI for everyday tasks — one command does it all.',
    // ...
  },
  hi: { ... },
  sw: { ... },
  ar: { ... },
  ur: { ... },
};async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(API_BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
} function route() {
  const hash = location.hash.replace(/^#\/?/, '') || (state.token ? 'home' : 'onboarding');
  render(hash);
}

window.addEventListener('hashchange', route); const screens = {
  onboarding: renderOnboarding,
  home: renderHome,
  business: renderBusiness,
  ads: renderAds,
  profile: renderProfile,
};
