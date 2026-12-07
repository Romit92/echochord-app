const BASE = import.meta.env.VITE_API_URL || 'https://surtal-api.onrender.com';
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
