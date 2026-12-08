const BASE = import.meta.env.VITE_API_URL || 'https://echochord-api.onrender.com';
const get = async (p) => {
  const r = await fetch(BASE + p);
  if (!r.ok) throw new Error('api ' + r.status);
  return (await r.json()).tracks || [];
};
export const trending = (source = 'all', limit = 20) => get(`/api/trending?source=${source}&limit=${limit}`);
export const search = (q, source = 'all') => get(`/api/search?q=${encodeURIComponent(q)}&source=${source}&limit=25`);
export const mood = (m) => get(`/api/mood/${m}?limit=25`);
export const radio = (seed) => get(`/api/radio?seed=${encodeURIComponent(seed)}&limit=25`);
export const lyrics = async (t) => {
  const r = await fetch(`${BASE}/api/lyrics?title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.artist)}`);
  return r.ok ? r.json() : { plain: '', synced: '' };
};
export const yt = async (q, lang) => {
  const r = await fetch(`${BASE}/api/yt/search?q=${encodeURIComponent(q)}&lang=${encodeURIComponent(lang)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'yt');
  return j.tracks || [];
};
export const universal = async (q) => {
  const r = await fetch(`${BASE}/api/yt/search?kind=mixed&lang=all&q=${encodeURIComponent(q)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'yt');
  return j;
};
