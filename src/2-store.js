const K = 'echochord.v1';
const def = { liked: [], recents: [], plays: 0, seconds: 0, since: Date.now(), downloads: [], playlists: [], name: 'Romit Raj' };
let s = { ...def, ...(JSON.parse(localStorage.getItem(K) || 'null') || {}) };
const save = () => localStorage.setItem(K, JSON.stringify(s));
export const state = () => s;
export const isLiked = (t) => s.liked.some((x) => x.id === t.id && x.source === t.source);
export function toggleLike(t) {
  if (isLiked(t)) s.liked = s.liked.filter((x) => !(x.id === t.id && x.source === t.source));
  else s.liked.unshift(t);
  save();
}
export function addRecent(t) {
  s.recents = [t, ...s.recents.filter((x) => !(x.id === t.id && x.source === t.source))].slice(0, 30);
  s.plays++;
  save();
}
export function addSeconds(n) { s.seconds += n; save(); }
export function setName(n) { s.name = String(n || '').trim().slice(0, 40) || def.name; save(); }

// playlists, local only
const pk = (t) => t.source + ':' + t.id;
export const playlists = () => s.playlists;
export const playlist = (id) => s.playlists.find((p) => p.id === id) || null;
export function createPlaylist(name) {
  const p = { id: 'p' + Date.now().toString(36), name: String(name || '').trim().slice(0, 40) || 'New playlist', tracks: [], created: Date.now() };
  s.playlists.unshift(p);
  save();
  return p;
}
export function addToPlaylist(id, t) {
  const p = playlist(id);
  if (!p || !t) return false;
  if (p.tracks.some((x) => pk(x) === pk(t))) return false;
  p.tracks.push(t);
  save();
  return true;
}
export function removeFromPlaylist(id, t) {
  const p = playlist(id);
  if (!p || !t) return false;
  const before = p.tracks.length;
  p.tracks = p.tracks.filter((x) => pk(x) !== pk(t));
  save();
  return p.tracks.length !== before;
}
export function deletePlaylist(id) {
  s.playlists = s.playlists.filter((p) => p.id !== id);
  save();
}

// local files, kept in IndexedDB
const db = () => new Promise((res, rej) => {
  const r = indexedDB.open('echochord-files', 2);
  r.onupgradeneeded = () => {
    if (!r.result.objectStoreNames.contains('f')) r.result.createObjectStore('f', { keyPath: 'id', autoIncrement: true });
    if (!r.result.objectStoreNames.contains('d')) r.result.createObjectStore('d', { keyPath: 'key' });
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
export async function saveFiles(files) {
  const d = await db();
  await Promise.all([...files].map((f) => new Promise((res) => {
    const tx = d.transaction('f', 'readwrite');
    tx.objectStore('f').add({ name: f.name, type: f.type, blob: f });
    tx.oncomplete = res;
  })));
}
export async function localTracks() {
  const d = await db();
  const all = await new Promise((res) => { const q = d.transaction('f').objectStore('f').getAll(); q.onsuccess = () => res(q.result); });
  return all.map((f) => ({
    id: 'L' + f.id, source: 'local', title: f.name.replace(/\.[^.]+$/, ''), artist: 'On this phone',
    art: '', duration: 0, url: URL.createObjectURL(f.blob),
  }));
}

// offline downloads
export async function downloadTrack(t, onProgress) {
  const r = await fetch(t.url);
  if (!r.ok) throw new Error('download failed');
  const blob = await r.blob();
  const d = await db();
  await new Promise((res, rej) => {
    const tx = d.transaction('d', 'readwrite');
    tx.objectStore('d').put({ key: t.source + ':' + t.id, track: { ...t, url: '' }, blob });
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
}
export async function downloaded() {
  const d = await db();
  const all = await new Promise((res) => { const q = d.transaction('d').objectStore('d').getAll(); q.onsuccess = () => res(q.result); });
  return all.map((x) => ({ ...x.track, offline: true, bytes: x.blob ? x.blob.size : 0, url: URL.createObjectURL(x.blob) }));
}
export async function removeDownload(t) {
  const d = await db();
  await new Promise((res) => { const tx = d.transaction('d', 'readwrite'); tx.objectStore('d').delete(t.source + ':' + t.id); tx.oncomplete = res; });
}
export async function clearAll() {
  const d = await db();
  await new Promise((res) => { const tx = d.transaction(['d', 'f'], 'readwrite'); tx.objectStore('d').clear(); tx.objectStore('f').clear(); tx.oncomplete = res; });
  localStorage.removeItem(K);
  s = { ...def, since: Date.now() };
}
export async function removeLocal(id) {
  const d = await db();
  await new Promise((res) => { const tx = d.transaction('f', 'readwrite'); tx.objectStore('f').delete(+id.slice(1)); tx.oncomplete = res; });
}
