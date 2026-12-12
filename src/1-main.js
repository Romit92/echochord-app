import * as api from './api.js';
import * as st from './store.js';
import { APP_NAME } from './config.js';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/jetbrains-mono/500.css';

const app = document.getElementById('app');
const MOODS = [
  ['chill', 'Chill', '#7d9be8', 'Coffee Shop Blend'], ['commute', 'Commute', '#e0a800', 'Feel-Good Mix'],
  ['energize', 'Energize', '#d8c25a', 'Pump-up Pop'], ['feelgood', 'Feel good', '#6fd98a', 'Sunshine Indie'],
  ['focus', 'Focus', '#aaaaaa', 'Lofi Loft'], ['gaming', 'Gaming', '#777', 'Gaming Hits'],
  ['party', 'Party', '#9a6be0', 'Dance Floor'], ['romance', 'Romance', '#b02a1a', 'Love Songs'],
  ['sad', 'Sad', '#666', 'Melancholy'], ['devotional', 'Devotional', '#e07a1a', 'Bhakti Hits'],
];
const grads = ['#ff5f6d,#ffc371', '#36d1dc,#5b86e5', '#a18cd1,#fbc2eb', '#11998e,#38ef7d', '#f857a6,#ff5858', '#f7971e,#ffd200'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const artStyle = (t, i = 0) => t.art ? `background-image:url('${esc(t.art)}')` : `background:linear-gradient(135deg,${grads[(i + (t.title || '').length) % grads.length]})`;
const fmt = (n) => { n = Math.max(0, Math.floor(n || 0)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); };

let lyrOn = false, ytLang = 'hindi', ytQuery = '', ytResults = null, ytp = null, ytReadyP = null, ytTimer = 0, ytSecs = 0;
let tab = location.hash.slice(1) || 'home', cache = {}, queue = [], qi = -1, tracks = new Map(), moodView = null, srcFilter = 'all', query = '', results = null, sleepT = null, sleepEnd = 0, playlistId = null, ctxPl = null;
const audio = new Audio();
audio.preload = 'auto';
let tick = 0;
const dl = new Map(); // key -> offline url
const lyrCache = new Map();
let lrc = [];
st.downloaded().then((l) => { l.forEach((t) => { dl.set(key(t), t.url); }); });

const reg = (list) => { list.forEach((t) => tracks.set(t.source + ':' + t.id, t)); return list; };
const key = (t) => t.source + ':' + t.id;


const YT_LANGS = [['hindi', 'Hindi'], ['english', 'English'], ['punjabi', 'Punjabi'], ['haryanvi', 'Haryanvi'], ['marathi', 'Marathi']];
const ytHost = document.createElement('div');
ytHost.id = 'ythost';
ytHost.innerHTML = '<div id="ytmount"></div>';
document.body.appendChild(ytHost);
const isYt = (t) => !!t && t.source === 'youtube';
function ytLoad() {
  if (ytReadyP) return ytReadyP;
  ytReadyP = new Promise((res, rej) => {
    window.onYouTubeIframeAPIReady = () => {
      ytp = new window.YT.Player('ytmount', {
        width: '100%', height: '100%',
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1, controls: 1 },
        events: { onReady: () => res(ytp), onStateChange: ytState, onError: ytErr },
      });
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytReadyP = null; rej(new Error('yt')); };
    document.head.appendChild(s);
  });
  return ytReadyP;
}
function ytState(e) {
  if (!isYt(cur())) return;
  if (e.data === 1) { clearInterval(ytSecs); ytSecs = setInterval(() => st.addSeconds(1), 1000); }
  else { clearInterval(ytSecs); }
  if (e.data === 0) next();
  syncPlayBtns();
}
function ytErr() { if (isYt(cur())) { toast('This video can\'t be played here, skipping'); setTimeout(next, 800); } }
function ytPaused() { return !(ytp && ytp.getPlayerState && ytp.getPlayerState() === 1); }
const isPaused = () => (isYt(cur()) ? ytPaused() : audio.paused);
function stopYt() {
  clearInterval(ytTimer); clearInterval(ytSecs);
  if (ytp && ytp.stopVideo) { try { ytp.stopVideo(); } catch {} }
  syncYtHost();
}
function syncYtHost() {
  const p = document.getElementById('player');
  const show = isYt(cur()) && p && p.classList.contains('open');
  ytHost.classList.toggle('vis', !!show);
}
function playYt(t) {
  clearInterval(ytTimer);
  ytLoad().then((p) => {
    if (cur() !== t) return;
    p.loadVideoById(t.id);
    ytTimer = setInterval(ytUi, 500);
  }).catch(() => toast('Could not load the YouTube player'));
}
function ytUi() {
  if (!ytp || !ytp.getCurrentTime || !isYt(cur())) return;
  const c = ytp.getCurrentTime() || 0, d = ytp.getDuration() || 0;
  const seek = document.getElementById('seek');
  if (seek && !seek.dragging) { seek.max = d || 1; seek.value = c; setP(seek); }
  const a = document.getElementById('tc'), b = document.getElementById('td');
  if (a) a.textContent = fmt(c);
  if (b) b.textContent = '-' + fmt(d - c);
  const bar = document.querySelector('.mini .bar i'); if (bar && d) bar.style.width = (c / d * 100) + '%';
}

function play(list, i) {
  queue = list; qi = i;
  const t = queue[qi];
  if (!t) return;
  if (isYt(t)) { audio.pause(); audio.removeAttribute('src'); playYt(t); }
  else { stopYt(); audio.src = dl.get(key(t)) || t.url; audio.play().catch(() => toast('Could not play this track')); }
  st.addRecent(t);
  mediaSession(t);
  renderPlayer(); renderMini(); loadLyrics(t); syncYtHost();
}
const cur = () => queue[qi];
function parseLrc(txt) {
  return txt.split('\n').map((l) => { const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/); return m ? { t: +m[1] * 60 + +m[2], s: m[3].trim() } : null; }).filter((x) => x && x.s);
}
async function loadLyrics(t) {
  lrc = []; lyrIdx = -2;
  const box = () => document.getElementById('lyr');
  if (isYt(t) || (t.source === 'local' && !t.artist)) { if (box()) box().innerHTML = '<p class="nol">Lyrics are not available for this track.</p>'; return; }
  let r = lyrCache.get(key(t));
  if (!r) { try { r = await api.lyrics(t); } catch { r = { plain: '', synced: '' }; } lyrCache.set(key(t), r); }
  if (cur() !== t || !box()) return;
  if (r.synced) { lrc = parseLrc(r.synced); box().innerHTML = lrc.map((l, i) => `<p data-ln="${i}">${esc(l.s)}</p>`).join(''); }
  else if (r.plain) box().innerHTML = r.plain.split('\n').map((l) => `<p class="pl">${esc(l) || '&nbsp;'}</p>`).join('');
  else box().innerHTML = '<p class="nol">No lyrics found for this track.</p>';
}
let lyrIdx = -2;
function syncLyric() {
  if (!lrc.length) return;
  const b = document.getElementById('lyr'); if (!b) return;
  const ct = audio.currentTime;
  let i = lrc.findIndex((l) => l.t > ct) - 1; if (i === -2) i = lrc.length - 1;
  if (i === lyrIdx) return; lyrIdx = i;
  b.querySelectorAll('p.on').forEach((p) => p.classList.remove('on'));
  const p = b.querySelector(`[data-ln="${i}"]`);
  if (p) { p.classList.add('on'); const box = document.getElementById('lyrbox'); if (box) box.scrollTo({ top: p.offsetTop - box.clientHeight * 0.3, behavior: 'smooth' }); }
}
const setP = (el) => { el.style.setProperty('--p', (el.max > 0 ? (el.value / el.max) * 100 : 0) + '%'); };
const next = () => { if (qi < queue.length - 1) play(queue, qi + 1); else if (queue.length) { if (isYt(cur())) { try { ytp.pauseVideo(); } catch {} } else audio.pause(); } };
const prev = () => {
  const c = isYt(cur()) ? (ytp && ytp.getCurrentTime ? ytp.getCurrentTime() : 0) : audio.currentTime;
  if (c > 4 || qi === 0) { if (isYt(cur())) { try { ytp.seekTo(0, true); } catch {} } else audio.currentTime = 0; } else play(queue, qi - 1);
};
audio.addEventListener('ended', next);
audio.addEventListener('timeupdate', () => {
  const t = cur(); if (!t || isYt(t)) return;
  const d = audio.duration || t.duration || 0;
  const seek = document.getElementById('seek');
  if (seek && !seek.dragging) { seek.max = d; seek.value = audio.currentTime; setP(seek); }
  syncLyric();
  const a = document.getElementById('tc'), b = document.getElementById('td');
  if (a) a.textContent = fmt(audio.currentTime);
  if (b) b.textContent = '-' + fmt(d - audio.currentTime);
  const bar = document.querySelector('.mini .bar i'); if (bar && d) bar.style.width = (audio.currentTime / d * 100) + '%';
});
audio.addEventListener('play', () => { if (isYt(cur())) return;  tick = setInterval(() => st.addSeconds(1), 1000); syncPlayBtns(); });
audio.addEventListener('pause', () => { clearInterval(tick); syncPlayBtns(); });
audio.addEventListener('error', () => { if (cur()) { toast('Track unavailable, skipping'); setTimeout(next, 600); } });
function syncPlayBtns() { document.querySelectorAll('[data-act=toggle]').forEach((b) => { b.innerHTML = isPaused() ? I.play : I.pause; }); document.getElementById('artbox')?.classList.toggle('small', isPaused()); }
function mediaSession(t) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, artwork: t.art ? [{ src: t.art, sizes: '480x480' }] : [] });
  navigator.mediaSession.setActionHandler('play', () => (isYt(cur()) ? ytp.playVideo() : audio.play()));
  navigator.mediaSession.setActionHandler('pause', () => (isYt(cur()) ? ytp.pauseVideo() : audio.pause()));
  navigator.mediaSession.setActionHandler('nexttrack', next);
  navigator.mediaSession.setActionHandler('previoustrack', prev);
}
function toast(m) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = m; app.appendChild(d); setTimeout(() => d.remove(), 2200);
}

const I = {
  listen: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 8.2v7.6l6.2-3.8z"/></svg>',
  browse: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/></svg>',
  video: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="3" height="16" rx="1.5"/><rect x="8.5" y="8" width="3" height="12" rx="1.5"/><rect x="14" y="2" width="3" height="18" rx="1.5"/><rect x="19.5" y="9" width="2" height="8" rx="1"/></svg>',
  library: '<svg viewBox="0 0 24 24"><path d="M9 17.5V6.5l10-2v11" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="6.5" cy="17.5" r="2.6"/><circle cx="16.5" cy="15.5" r="2.6"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.3" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15.4 15.4 20.5 20.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><rect x="5.5" y="4.5" width="4.5" height="15" rx="1.2"/><rect x="14" y="4.5" width="4.5" height="15" rx="1.2"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M3.5 5.5v13l9-6.5zM12.5 5.5v13l9-6.5z"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M20.5 5.5v13l-9-6.5zM11.5 5.5v13l-9-6.5z"/></svg>',
  queue: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="2.4" rx="1.2"/><rect x="3" y="10.8" width="18" height="2.4" rx="1.2"/><rect x="3" y="16.6" width="11" height="2.4" rx="1.2"/></svg>',
  lyrics: '<svg viewBox="0 0 24 24"><path d="M4 4h16a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 20 17h-9l-5 4v-4H4a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 4 4z"/><path d="M7 8.5h10M7 12h6" stroke="var(--bg)" stroke-width="1.6" stroke-linecap="round"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.7 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  chevron: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  person: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.2" r="4.1" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4.4 20c1.5-3.7 4.2-5.4 7.6-5.4s6.1 1.7 7.6 5.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5V12l3.4 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>',
  sliders: '<svg viewBox="0 0 24 24"><path d="M4 8h9M17 8h3M4 16h3M11 16h9" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><circle cx="15" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="16" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 3v11m0 0-4-4m4 4 4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
const srcLabel = (t) => (t.source === 'youtube' ? 'YouTube' : t.source === 'audius' ? 'Audius' : t.source === 'jamendo' ? 'Jamendo' : 'On this phone');
const rowHTML = (t, i) => `<button class="row" data-play="${esc(key(t))}" data-ctx="${i}"><div class="art" style="${artStyle(t, i)}"></div><div class="m"><b>${esc(t.title)}</b><span>${esc(t.artist)}${t.duration ? ' · ' + fmt(t.duration) : ''}</span></div><span class="src">${srcLabel(t)}</span><span class="more" data-more="${esc(key(t))}">${I.more}</span></button>`;
const cardHTML = (t, i) => `<button class="card" data-play="${esc(key(t))}" data-ctx="${i}"><div class="art" style="${artStyle(t, i)}"></div><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></button>`;
const bigHTML = (t, i, label) => `<button class="big" data-play="${esc(key(t))}" data-ctx="${i}"><small>${label}</small><b>${esc(t.title)}</b><span>${esc(t.artist)}</span><div class="art" style="${artStyle(t, i)}"></div></button>`;
const head = (title) => `<div class="head"><h1>${title}</h1><button class="avatar" data-settings>${esc(profName().charAt(0).toUpperCase())}</button></div>`;

async function load(name, fn) {
  if (cache[name]) return cache[name];
  try { cache[name] = reg(await fn()); } catch { cache[name] = null; }
  return cache[name];
}

async function view() {
  const el = document.getElementById('screen');
  if (!el) return;
  ctxPl = null;
  if (tab === 'home') {
    el.innerHTML = head('Listen Now') + '<div id="homebody"><p class="empty">Loading music…</p></div>';
    const list = await load('trend:all', () => api.trending('all', 30));
    if (tab !== 'home') return;
    if (!list) { document.getElementById('homebody').innerHTML = '<p class="empty">Can\'t reach the music server. Check your connection.</p>'; return; }
    homeBody(list, 'Trending Now');
  } else if (tab === 'explore') {
    if (moodView) return moodScreen(el);
    const seeds = ['indie', 'lofi', 'electronic', 'acoustic', 'hip hop', 'ambient', 'jazz', 'rock'];
    el.innerHTML = head('Browse') + `<h2>Moods</h2><div class="tiles">${MOODS.map(([id, n, c, sub], i) => `<button class="tile" data-mood="${id}" style="background:linear-gradient(145deg,${c},#000a)"><b>${n}</b><em>${sub}</em></button>`).join('')}</div>
      <h2>Radio stations</h2><div class="tiles">${seeds.map((s, i) => `<button class="tile" data-radio="${s}" style="background:linear-gradient(145deg,${grads[i % 6]})"><b>${s[0].toUpperCase() + s.slice(1)}</b><em>Station</em></button>`).join('')}</div>`;
  } else if (tab === 'library') {
    const s = st.state(), local = await st.localTracks();
    reg(local);
    const d = new Date(s.since);
    el.innerHTML = head('Library') + `
      <div class="stats"><small>LISTENING</small><div class="n">${Math.floor(s.seconds / 60).toLocaleString()}</div><small>MINUTES · ${s.plays} PLAYS · SINCE ${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}</small></div>
      <div class="group">
      <button class="link" data-lib="liked"><i>${I.star}</i><span>Liked Songs</span><em>${s.liked.length}</em>${I.chevron}</button>
      <button class="link" data-lib="downloads"><i>${I.queue}</i><span>Downloaded</span><em>${dl.size}</em>${I.chevron}</button>
      <button class="link" data-lib="recents"><i>${I.listen}</i><span>Recently Played</span><em>${s.recents.length}</em>${I.chevron}</button>
      <button class="link" data-lib="local"><i>${I.library}</i><span>Local Music</span><em>${local.length}</em>${I.chevron}</button>
      </div>
      <label class="addfiles">Add music from this phone<input id="pick" type="file" accept="audio/*" multiple hidden></label>
      <div id="libbody"></div>`;
    const p = document.getElementById('pick');
    p.onchange = async () => { await st.saveFiles(p.files); toast('Added ' + p.files.length + ' file(s)'); view(); };
  } else if (tab === 'radio') {
    const LS = [['hindi', 'Hindi Hits', '#fa2d48,#ff8a5c'], ['english', 'English Hits', '#5b86e5,#36d1dc'], ['punjabi', 'Punjabi Beats', '#f7971e,#ffd200'], ['haryanvi', 'Haryanvi Beats', '#11998e,#38ef7d'], ['marathi', 'Marathi Hits', '#a18cd1,#fbc2eb']];
    const seeds = ['indie', 'lofi', 'electronic', 'acoustic', 'hip hop', 'ambient', 'jazz', 'rock'];
    el.innerHTML = head('Radio') + `<h2 class="first">Featured stations</h2><div class="shelf snap">${LS.map(([id, n, g]) => `<button class="big st" data-ytradio="${id}"><small>LIVE STATION</small><b>${n}</b><span>${APP_NAME} Radio</span><div class="art" style="background:linear-gradient(135deg,${g})"><i>${I.video}</i></div></button>`).join('')}</div>
      <h2>Genre stations</h2><div class="tiles">${seeds.map((x, i) => `<button class="tile" data-radio="${x}" style="background:linear-gradient(145deg,${grads[i % 6]})"><b>${x[0].toUpperCase() + x.slice(1)}</b><em>Station</em></button>`).join('')}</div>`;
  } else if (tab === 'profile') {
    if (playlistId) return playlistScreen(el);
    await profileScreen(el);
  } else if (tab === 'search') {
    el.innerHTML = head('Search') + `<div class="search">${I.search}<input id="q" placeholder="Artists, songs, lyrics and more" value="${esc(query)}" enterkeyhint="search" autocomplete="off"></div>
      <div class="seg">${['all', 'youtube', 'audius', 'jamendo'].map((x) => `<button class="${srcFilter === x ? 'on' : ''}" data-src="${x}">${x === 'all' ? 'All' : x === 'youtube' ? 'YouTube' : x[0].toUpperCase() + x.slice(1)}</button>`).join('')}</div><div id="sres"></div>`;
    const q = document.getElementById('q'); let to;
    q.oninput = () => { clearTimeout(to); to = setTimeout(() => doSearch(q.value), 450); };
    if (results) showResults(); else document.getElementById('sres').innerHTML = '<p class="empty">Search any song, artist or playlist, in any language.<br>Results come from YouTube, Audius and Jamendo.</p>';
  }
}
async function ytSearch(q) {
  ytQuery = q.trim();
  const box = document.getElementById('yres'); if (!box) return;
  box.innerHTML = '<p class="empty">Searching…</p>';
  const ck = 'yt:' + ytLang + ':' + ytQuery;
  try {
    const list = cache[ck] || (cache[ck] = reg(await api.yt(ytQuery, ytLang)));
    if (tab !== 'youtube') return;
    ytResults = list;
    box.innerHTML = list.length ? list.map(rowHTML).join('') : '<p class="empty">No results.</p>';
    ctxList = list;
  } catch (e) {
    const b = document.getElementById('yres'); if (!b) return;
    b.innerHTML = '<p class="empty">' + (e.message === 'not_configured' ? 'YouTube search is not switched on yet.' : e.message === 'quota' ? 'Daily YouTube search limit reached. Try again tomorrow.' : 'Could not search YouTube right now.') + '</p>';
  }
}
async function homeBody(list, title) {
  const b = document.getElementById('homebody'); if (!b) return;
  if (!list.length) { b.innerHTML = '<p class="empty">Nothing here yet.</p>'; return; }
  const rec = st.state().recents;
  const picks = list.slice(0, 5);
  b.innerHTML = `<h2 class="first">Top Picks</h2><div class="shelf snap">${picks.map((t, i) => bigHTML(t, i, ['MADE FOR YOU', 'NEW MUSIC', 'FRESH', 'TRENDING', 'FOR YOU'][i])).join('')}</div>
    ${rec.length ? `<h2>Recently Played</h2><div class="shelf">${reg(rec).map((t, i) => cardHTML(t, i)).join('')}</div>` : ''}
    <h2>${title}</h2><div class="shelf">${list.slice(5, 20).map((t, i) => cardHTML(t, i)).join('')}</div>
    <h2>More to Explore</h2><div class="list">${list.slice(20, 30).map(rowHTML).join('')}</div>`;
  ctxList = list;
}
let ctxList = [], ctxT = null;
const nonLatin = (t) => (/[\u0900-\u097F]/.test(t) || !/[^\u0000-\u024F\u2000-\u206F\u2190-\u2BFF\u{1F000}-\u{1FFFF}]/u.test(t) ? 0 : 1);
const rankHome = (l) => l.map((t, i) => [nonLatin(t.title + t.artist), i, t]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
async function doSearch(q) {
  query = q.trim();
  const box = document.getElementById('sres'); if (!box) return;
  if (!query) { results = null; box.innerHTML = '<p class="empty">Search any song, artist or playlist, in any language.<br>Results come from YouTube, Audius and Jamendo.</p>'; return; }
  box.innerHTML = '<p class="empty">Searching…</p>';
  const my = query;
  const [oth, yt] = await Promise.all([
    api.search(my, 'all').catch(() => []),
    api.universal(my).catch(() => ({ tracks: [], artists: [], playlists: [], err: true })),
  ]);
  if (my !== query) return;
  const ytT = yt.tracks || [];
  const songs = reg(rankHome(ytT.concat(oth.filter((t) => t.source !== 'youtube'))));
  const seen = new Set(); const artists = [];
  (yt.artists || []).forEach((a) => { seen.add(a.name.toLowerCase()); artists.push({ name: a.name, art: a.art }); });
  songs.forEach((t) => { const k = (t.artist || '').toLowerCase(); if (k && !seen.has(k) && artists.length < 12) { seen.add(k); artists.push({ name: t.artist, art: t.art }); } });
  results = { songs, artists, playlists: yt.playlists || [], err: !!yt.err };
  showResults();
}
function showResults() {
  const box = document.getElementById('sres'); if (!box || !results) return;
  const songs = results.songs.filter((t) => srcFilter === 'all' || t.source === srcFilter);
  if (!songs.length && !results.artists.length) { box.innerHTML = '<p class="empty">No results for "' + esc(query) + '".</p>'; return; }
  const top = songs[0];
  box.innerHTML = (top ? `<h2 class="first">Top Result</h2><button class="top" data-play="${esc(key(top))}" data-ctx="0"><div class="art" style="${artStyle(top)}"></div><div class="m"><b>${esc(top.title)}</b><span>Song · ${esc(top.artist)}</span></div></button>` : '')
    + (songs.length > 1 ? `<h2>Songs</h2><div class="list">${songs.slice(1, 12).map((t, i) => rowHTML(t, i + 1)).join('')}</div>` : '')
    + (srcFilter === 'all' && results.artists.length ? `<h2>Artists</h2><div class="shelf">${results.artists.map((a) => `<button class="card artist" data-q="${esc(a.name)}"><div class="art" style="${a.art ? `background-image:url('${esc(a.art)}')` : ''}"></div><b>${esc(a.name)}</b><span>Artist</span></button>`).join('')}</div>` : '')
    + (srcFilter === 'all' && results.playlists.length ? `<h2>Playlists</h2><div class="shelf">${results.playlists.map((p) => `<button class="card" data-q="${esc(p.name)}"><div class="art" style="${p.art ? `background-image:url('${esc(p.art)}')` : ''}"></div><b>${esc(p.name)}</b><span>${esc(p.by)}</span></button>`).join('')}</div>` : '');
  ctxList = songs;
}
async function moodScreen(el) {
  const m = MOODS.find((x) => x[0] === moodView);
  el.innerHTML = `<button class="back" data-back>${I.chevron}Browse</button><div class="head"><h1>${m[1]}</h1></div><div id="mb" class="list"><p class="empty">Loading…</p></div>`;
  const list = await load('mood:' + moodView, () => api.mood(moodView));
  const mb = document.getElementById('mb'); if (!mb) return;
  mb.innerHTML = list && list.length ? list.map(rowHTML).join('') : '<p class="empty">Could not load this mood.</p>';
  ctxList = list || [];
}

/* ---------- profile ---------- */
const fmtBytes = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : b >= 1048576 ? Math.round(b / 1048576) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const profName = () => st.state().name || 'Romit Raj';
const sleepLeft = () => (sleepEnd ? Math.max(1, Math.round((sleepEnd - Date.now()) / 60000)) : 0);
const nSongs = (n) => n + ' song' + (n === 1 ? '' : 's');
function toggleSleep() {
  if (sleepEnd) { clearTimeout(sleepT); sleepT = null; sleepEnd = 0; toast('Sleep timer off'); return; }
  sleepEnd = Date.now() + 30 * 60000;
  sleepT = setTimeout(() => { audio.pause(); try { if (ytp && ytp.pauseVideo) ytp.pauseVideo(); } catch {} sleepT = null; sleepEnd = 0; }, 30 * 60000);
  toast('Pausing in 30 min');
}
const tileHTML = (k, lbl, icon, n, hint, cls) => `<button class="t ${cls || ''}" data-tile="${k}">${cls === 'hot' ? '<span class="glow"></span>' : ''}<div class="th"><span class="lbl">${lbl}</span><i>${icon}</i></div><div><div class="n">${n}</div><div class="hint">${hint}</div></div></button>`;

async function profileScreen(el) {
  const s = st.state();
  const local = await st.localTracks(); reg(local);
  const dls = await st.downloaded(); dls.forEach((t) => dl.set(key(t), t.url));
  if (tab !== 'profile' || playlistId) return;
  const rec = s.recents; ctxList = reg(rec);
  const bytes = dls.reduce((a, t) => a + (t.bytes || 0), 0);
  const songs = s.playlists.reduce((a, p) => a + p.tracks.length, 0);
  const sm = sleepLeft(), last = rec[0], nm = profName();
  el.innerHTML = `<div class="prow"><div class="pav">${esc(nm.charAt(0).toUpperCase())}</div><div class="m"><b>${esc(nm)}</b><span>${Math.floor(s.seconds / 60).toLocaleString()} MIN · ${s.plays} PLAYS</span></div><button class="edit" data-edit>Edit</button></div>
    <div class="bento">
    ${tileHTML('downloads', 'Downloaded', I.download, dls.length, dls.length ? fmtBytes(bytes) + ' on this phone' : 'Nothing saved yet', 'hot')}
    ${tileHTML('playlists', 'Playlists', I.queue, s.playlists.length, s.playlists.length ? nSongs(songs) : 'None yet')}
    ${tileHTML('liked', 'Liked songs', I.star, s.liked.length, 'Across all sources')}
    ${tileHTML('history', 'History', I.clock, s.plays, last ? 'Last ' + esc(last.title) : 'No plays yet')}
    ${tileHTML('sleep', 'Sleep timer', I.moon, sm ? sm + ' min' : 'Off', sm ? 'Fades out' : 'Tap to set', 'txt')}
    ${tileHTML('quality', 'Audio quality', I.sliders, 'Auto', 'Source bitrate', 'txt')}
    </div>
    <h2>Your playlists</h2>
    <div class="shelf pshelf" id="shelf"><button class="card new" data-newpl=""><div class="art">${I.plus}</div><b>New playlist</b><span>Build one</span></button>${s.playlists.map((p, i) => `<button class="card" data-pl="${p.id}"><div class="art" style="background:linear-gradient(135deg,${grads[(i + p.name.length) % grads.length]})"></div><b>${esc(p.name)}</b><span>${nSongs(p.tracks.length)}</span></button>`).join('')}</div>
    <h2>Recently played</h2>
    ${rec.length ? `<div class="list">${rec.slice(0, 2).map((t, i) => rowHTML(t, i)).join('')}</div>` : '<p class="empty">Nothing played yet.</p>'}
    <button class="pfoot" data-settings>${esc(APP_NAME)} 0.1 · Audius · Jamendo · YouTube</button>`;
}

async function playlistScreen(el) {
  const p = st.playlist(playlistId);
  if (!p) { playlistId = null; return profileScreen(el); }
  const list = reg(p.tracks); ctxList = list; ctxPl = p.id;
  const tot = list.reduce((a, t) => a + (t.duration || 0), 0);
  el.innerHTML = `<button class="back" data-plback>${I.chevron}Profile</button>
    <div class="head"><h1>${esc(p.name)}</h1><button class="plmore" data-plmenu aria-label="Playlist options">${I.more}</button></div>
    <p class="note">${nSongs(list.length)}${tot ? ' · ' + Math.round(tot / 60) + ' min' : ''}</p>
    ${list.length ? `<button class="pill playall" data-plplayall>${I.play}Play all</button><div class="list">${list.map((t, i) => rowHTML(t, i)).join('')}</div>` : '<p class="empty">No songs yet. Open any song\'s ••• menu and choose Add to playlist.</p>'}`;
}

function plCreate(tkey) {
  sheet(`<h2 style="margin-top:0">New playlist</h2><input id="plname" class="plname" placeholder="Playlist name" maxlength="40" autocomplete="off"><button class="pill" id="plgo" style="margin-top:14px">Create</button>`);
  const inp = document.getElementById('plname');
  inp.focus();
  const go = () => {
    const p = st.createPlaylist(inp.value);
    if (tkey) { const t = tracks.get(tkey); if (t && st.addToPlaylist(p.id, t)) toast('Added to ' + p.name); }
    closeSheet();
    if (tab === 'profile') view(); else toast('Created "' + p.name + '"');
  };
  document.getElementById('plgo').onclick = go;
  inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
}

function plPicker(t) {
  const list = st.playlists();
  sheet(`<h2 style="margin-top:0">Add to playlist</h2><button class="link" data-newpl="${esc(key(t))}"><span>New playlist</span></button>${list.map((p) => `<button class="link" data-pladd="${p.id}"><span>${esc(p.name)}</span><em>${p.tracks.length}</em></button>`).join('')}${list.length ? '' : '<p class="empty" style="text-align:left">No playlists yet.</p>'}`);
}

function plMenu() {
  const p = st.playlist(ctxPl);
  if (!p) return;
  sheet(`<h2 style="margin-top:0">${esc(p.name)}</h2><button class="link" data-plplayall2><span>Play all</span></button><button class="link" data-pldel><span>Delete playlist</span></button>`);
}

function editSheet() {
  sheet(`<h2 style="margin-top:0">Your name</h2><p class="note" style="margin-bottom:10px">Shown on the Profile screen.</p><input id="pname" class="plname" value="${esc(profName())}" maxlength="40" autocomplete="off"><button class="pill" id="pngo" style="margin-top:14px">Save</button>`);
  const inp = document.getElementById('pname');
  inp.focus();
  const go = () => { st.setName(inp.value); closeSheet(); view(); };
  document.getElementById('pngo').onclick = go;
  inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
}

function renderMini() {
  let m = document.getElementById('mini');
  const t = cur();
  if (!t) { if (m) m.remove(); return; }
  if (!m) { m = document.createElement('div'); m.id = 'mini'; m.className = 'mini'; document.getElementById('nav').before(m); }
  m.innerHTML = `<div class="art" style="${artStyle(t)}" data-open></div><div class="m" data-open><b>${esc(t.title)}</b></div><button data-act="toggle" aria-label="Play or pause">${isPaused() ? I.play : I.pause}</button><button data-act="next" aria-label="Next">${I.next}</button><div class="bar"><i></i></div>`;
}
function renderPlayer() {
  const p = document.getElementById('player'); const t = cur(); if (!p || !t) return;
  const img = t.art ? `url('${esc(t.art)}')` : `linear-gradient(135deg,${grads[(t.title.length) % grads.length]})`;
  const open = p.classList.contains('open');
  const yt = isYt(t);
  p.innerHTML = `<div class="bg" style="background-image:${img}"></div><div class="veil"></div>
    <div class="grab" data-close><i></i></div>
    <div class="pbody">
      <div class="phead"><div class="art" style="background:${img};background-size:cover"></div><div class="m"><b>${esc(t.title)}</b><span class="a">${esc(t.artist)}</span></div><button class="round ${st.isLiked(t) ? 'on' : ''}" data-act="like" aria-label="Like">${I.star}</button><button class="round" data-act="menu" aria-label="More">${I.more}</button></div>
      <div class="artbox ${isPaused() ? 'small' : ''}" id="artbox">${yt ? '' : `<div class="bigart" style="background:${img};background-size:cover;background-position:center"></div>`}</div>
      <div class="lyrbox" id="lyrbox"><div id="lyr" class="lyr">${yt ? '<p class="nol">Playing in the official YouTube player. Video belongs to its uploader.</p>' : t.source === 'local' ? '<p class="nol">Local file</p>' : '<p class="nol">Looking for lyrics…</p>'}</div></div>
      <div class="pt"><div class="m"><b>${esc(t.title)}</b><span class="a">${esc(t.artist)}</span></div><button class="round ${st.isLiked(t) ? 'on' : ''}" data-act="like" aria-label="Like">${I.star}</button><button class="round" data-act="menu" aria-label="More">${I.more}</button></div>
      <div class="scrub"><input id="seek" class="seek" type="range" min="0" max="${t.duration || 1}" value="0" step="0.5"><div class="times"><span id="tc">0:00</span><span id="td">-${fmt(t.duration)}</span></div></div>
      <div class="ctl"><button data-act="prev" aria-label="Previous">${I.prev}</button><button class="play" data-act="toggle" aria-label="Play or pause">${isPaused() ? I.play : I.pause}</button><button data-act="next" aria-label="Next">${I.next}</button></div>
      <div class="vol"><svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5l5 4v-13l-5 4z"/></svg><input id="vol" class="seek" type="range" min="0" max="1" step="0.02" value="${audio.volume}"><svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5l5 4v-13l-5 4zM15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div>
      <div class="tools"><button data-act="lyricsview" class="${lyrOn ? 'on' : ''}" aria-label="Lyrics">${I.lyrics}</button><button data-act="sleep" aria-label="Sleep timer"><svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg></button>${yt ? '' : `<button data-act="download" aria-label="Save offline"><svg viewBox="0 0 24 24"><path d="M12 3v11m0 0-4-4m4 4 4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`}<button data-act="queue" aria-label="Up next">${I.queue}</button></div>
    </div>
    <div id="queue" class="queue"><button data-act="queue" class="qx">Done</button><h2 style="margin-top:0">Up Next</h2><div class="list">${queue.slice(qi + 1, qi + 30).map((q, i) => `<button class="row" data-jump="${qi + 1 + i}"><div class="art" style="${artStyle(q, i)}"></div><div class="m"><b>${esc(q.title)}</b><span>${esc(q.artist)}</span></div></button>`).join('') || '<p class="empty">Queue is empty</p>'}</div></div>`;
  if (open) p.classList.add('open');
  p.classList.toggle('lyron', lyrOn);
  const seek = document.getElementById('seek');
  seek.oninput = () => { seek.dragging = true; setP(seek); }; setP(seek);
  seek.onchange = () => { if (isYt(cur())) { try { ytp.seekTo(+seek.value, true); } catch {} } else audio.currentTime = +seek.value; seek.dragging = false; };
  document.getElementById('vol').oninput = (e) => { setP(e.target); audio.volume = +e.target.value; if (ytp && ytp.setVolume) { try { ytp.setVolume(Math.round(+e.target.value * 100)); } catch {} } };
}

function sheet(html) {
  closeSheet();
  const d = document.createElement('div'); d.id = 'sheet';
  d.style.cssText = 'position:absolute;inset:0;z-index:40;background:#0006;display:flex;align-items:flex-end';
  d.innerHTML = `<div data-sheetclose style="position:absolute;inset:0"></div><div class="glass sheetbox">${html}</div>`;
  app.appendChild(d);
}
function closeSheet() { document.getElementById('sheet')?.remove(); }
function renderPlayerKeep() { const o = document.getElementById('player').classList.contains('open'); renderPlayer(); if (o) document.getElementById('player').classList.add('open'); loadLyrics(cur()); }
async function doDownload(t, btn) {
  const k = key(t);
  if (dl.has(k)) { await st.removeDownload(t); dl.delete(k); toast('Download removed'); }
  else {
    if (t.source === 'local') { toast('Already on your phone'); closeSheet(); return; }
    if (isYt(t)) { toast('YouTube songs can\'t be saved offline'); closeSheet(); return; }
    toast('Downloading…');
    try { await st.downloadTrack(t); const l = await st.downloaded(); l.forEach((x) => dl.set(key(x), x.url)); toast('Saved for offline'); }
    catch { toast('Download failed'); }
  }
  closeSheet(); renderPlayerKeep();
}

function shell() {
  const tabs = [['home', 'Listen Now', I.listen], ['explore', 'Browse', I.browse], ['radio', 'Radio', I.video], ['library', 'Library', I.library], ['profile', 'Profile', I.person], ['search', 'Search', I.search]];
  app.innerHTML = `<div id="screen" class="screen"></div><nav id="nav"><div class="npill">${tabs.filter((x) => x[0] !== 'search').map(([id, n, ic]) => `<button data-tab="${id}" class="${tab === id ? 'on' : ''}">${ic}<span>${n}</span></button>`).join('')}</div>${tabs.filter((x) => x[0] === 'search').map(([id, n, ic]) => `<button data-tab="${id}" class="nsearch ${tab === id ? 'on' : ''}" aria-label="Search">${ic}</button>`).join('')}</nav><div id="player" class="player"></div>`;
  view(); renderMini(); renderPlayer();
}

app.addEventListener('click', async (e) => {
  const g = (s) => e.target.closest(s);
  let el;
  if ((el = g('[data-tab]'))) { tab = el.dataset.tab; moodView = null; shell(); return; }
  if ((el = g('[data-more]'))) { e.stopPropagation(); const t = tracks.get(el.dataset.more); if (!t) return; ctxT = t; sheet(`<h2 style="margin-top:0">${esc(t.title)}</h2><button class="link" data-cx="play"><span>Play</span></button><button class="link" data-cx="next"><span>Play Next</span></button><button class="link" data-cx="later"><span>Play Later</span></button><button class="link" data-cx="like"><span>${st.isLiked(t) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}</span></button><button class="link" data-cx="addpl"><span>Add to playlist</span></button>${ctxPl ? '<button class="link" data-cx="rmpl"><span>Remove from playlist</span></button>' : ''}<button class="link" data-cx="share"><span>Share</span></button>`); return; }
  if ((el = g('[data-cx]'))) { const t = ctxT, a = el.dataset.cx; closeSheet(); if (!t) return;
    if (a === 'play') play([t], 0);
    else if (a === 'next' || a === 'later') { if (qi < 0) { play([t], 0); } else { a === 'next' ? queue.splice(qi + 1, 0, t) : queue.push(t); toast(a === 'next' ? 'Playing next' : 'Added to queue'); renderPlayerKeep(); } }
    else if (a === 'like') { st.toggleLike(t); toast(st.isLiked(t) ? 'Added to Liked Songs' : 'Removed'); }
    else if (a === 'addpl') { plPicker(t); return; }
    else if (a === 'rmpl') { if (ctxPl) toast(st.removeFromPlaylist(ctxPl, t) ? 'Removed from playlist' : 'Not in this playlist'); if (playlistId) view(); return; }
    else if (a === 'share') { if (navigator.share && t.source !== 'local') navigator.share({ title: t.title, text: t.artist + ' - ' + t.title, ...(isYt(t) ? { url: 'https://www.youtube.com/watch?v=' + t.id } : {}) }).catch(() => {}); else toast('Sharing is not available here'); }
    return; }
  if ((el = g('[data-q]'))) { query = el.dataset.q; results = null; srcFilter = 'all'; view().then(() => doSearch(query)); return; }
  if ((el = g('[data-ytradio]'))) { toast('Starting station…'); try { const l = reg(await api.yt('top', el.dataset.ytradio)); if (l.length) play(l, 0); else toast('Station is empty'); } catch { toast('Could not start station'); } return; }
  if ((el = g('[data-src]'))) { srcFilter = el.dataset.src; document.querySelectorAll('[data-src]').forEach((b) => b.classList.toggle('on', b.dataset.src === srcFilter)); if (results) showResults(); return; }
  if (false && (el = g('[data-ytlang]'))) { ytLang = el.dataset.ytlang; document.querySelectorAll('[data-ytlang]').forEach((b) => b.classList.toggle('on', b === el)); ytSearch(ytQuery); return; }
  if ((el = g('[data-mood]'))) { moodView = el.dataset.mood; view(); return; }
  if (g('[data-back]')) { moodView = null; view(); return; }
  if ((el = g('[data-radio]'))) {
    toast('Starting station…');
    try { const l = reg(await api.radio(el.dataset.radio)); if (l.length) { play(l, 0); } else toast('Station is empty'); } catch { toast('Could not start station'); }
    return;
  }
  if ((el = g('[data-lib]'))) {
    const s = st.state(); const local = await st.localTracks(); reg(local);
    const dls = await st.downloaded(); dls.forEach((t) => dl.set(key(t), t.url));
    const l = el.dataset.lib === 'liked' ? s.liked : el.dataset.lib === 'recents' ? s.recents : el.dataset.lib === 'downloads' ? dls : local;
    reg(l); ctxList = l;
    document.getElementById('libbody').innerHTML = l.length ? `<div class="list">${l.map(rowHTML).join('')}</div>` : '<p class="empty">Nothing here yet.</p>';
    return;
  }
  if ((el = g('[data-tile]'))) {
    const k = el.dataset.tile;
    if (k === 'sleep') { toggleSleep(); view(); return; }
    if (k === 'playlists') { document.getElementById('shelf')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (k === 'quality') { sheet(`<h2 style="margin-top:0">Audio quality</h2><p class="note" style="line-height:1.5">${esc(APP_NAME)} plays each stream at the bitrate its source gives it (Audius, Jamendo or YouTube), and saved files keep their original quality. Nothing is re-encoded, so there is no quality to pick.</p><button class="link" data-sheetclose><span>Got it</span></button>`); return; }
    tab = 'library'; shell();
    setTimeout(() => document.querySelector(k === 'downloads' ? '[data-lib=downloads]' : k === 'liked' ? '[data-lib=liked]' : '[data-lib=recents]')?.click(), 60);
    return;
  }
  if (g('[data-plback]')) { playlistId = null; view(); return; }
  if ((el = g('[data-pl]'))) { playlistId = el.dataset.pl; view(); return; }
  if ((el = g('[data-newpl]'))) { plCreate(el.dataset.newpl || ''); return; }
  if ((el = g('[data-pladd]'))) { const p = st.playlist(el.dataset.pladd); const t = ctxT; if (p && t) toast(st.addToPlaylist(p.id, t) ? 'Added to ' + p.name : 'Already in ' + p.name); closeSheet(); return; }
  if (g('[data-plplayall]') || g('[data-plplayall2]')) { if (ctxList.length) { closeSheet(); play(ctxList, 0); } return; }
  if (g('[data-plmenu]')) { plMenu(); return; }
  if (g('[data-pldel]')) { const p = st.playlist(ctxPl); closeSheet(); if (p) { st.deletePlaylist(p.id); playlistId = null; toast('Playlist deleted'); view(); } return; }
  if (g('[data-edit]')) { editSheet(); return; }
  if ((el = g('[data-play]'))) {
    const t = tracks.get(el.dataset.play); if (!t) return;
    const list = ctxList.length && ctxList.some((x) => key(x) === key(t)) ? ctxList : [t];
    play(list, list.findIndex((x) => key(x) === key(t))); return;
  }
  if (g('[data-hist]')) { tab = 'library'; shell(); setTimeout(() => document.querySelector('[data-lib=recents]')?.click(), 50); return; }
  if (g('[data-settings]')) { sheet(`<h2 style="margin-top:0">Settings</h2><button class="link" data-do="clearstats"><span>Reset listening stats</span></button><button class="link" data-do="cleardl"><span>Delete downloads and local files</span></button><p class="empty" style="text-align:left;margin-top:16px">${APP_NAME} 0.1 · music from Audius and Jamendo, YouTube search with playback in YouTube's official player, plus files on your phone.</p>`); return; }
  if ((el = g('[data-do]'))) {
    if (el.dataset.do === 'clearstats') { await st.clearAll(); dl.clear(); toast('Cleared'); }
    if (el.dataset.do === 'cleardl') { await st.clearAll(); dl.clear(); toast('Deleted'); }
    if (el.dataset.do === 'next') { const t = cur(); if (t) { queue.splice(qi + 1, 0, t); toast('Playing next'); } }
    closeSheet(); if (tab === 'library') view(); return;
  }
  if (g('[data-sheetclose]')) { closeSheet(); return; }
  if ((el = g('[data-jump]'))) { play(queue, +el.dataset.jump); return; }
  if ((el = g('[data-act]'))) {
    const a = el.dataset.act;
    if (a === 'toggle') { if (isYt(cur())) { ytPaused() ? ytp.playVideo() : ytp.pauseVideo(); setTimeout(syncPlayBtns, 300); } else audio.paused ? audio.play() : audio.pause(); }
    else if (a === 'next') next();
    else if (a === 'prev') prev();
    else if (a === 'like') { st.toggleLike(cur()); el.classList.toggle('on'); toast(st.isLiked(cur()) ? 'Added to Liked Songs' : 'Removed'); }
    else if (a === 'queue') document.getElementById('queue').classList.toggle('open');
    else if (a === 'lyricsview') { lyrOn = !lyrOn; el.classList.toggle('on', lyrOn); document.getElementById('player').classList.toggle('lyron', lyrOn); }
    else if (a === 'sleep') { toggleSleep(); renderPlayer(); document.getElementById('player').classList.add('open'); }
    else if (a === 'download') await doDownload(cur(), el);
    else if (a === 'menu') {
      const t = cur();
      sheet(`<h2 style="margin-top:0">${esc(t.title)}</h2><button class="link" data-act="addq"><span>Add to queue</span></button><button class="link" data-act="like2"><span>${st.isLiked(t) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}</span></button><button class="link" data-act="download"><span>${dl.has(key(t)) ? 'Remove download' : 'Download for offline'}</span></button><button class="link" data-act="share"><span>Share</span></button>`);
    }
    else if (a === 'addq') { queue.push(cur()); toast('Added to queue'); closeSheet(); renderPlayerKeep(); }
    else if (a === 'like2') { st.toggleLike(cur()); toast(st.isLiked(cur()) ? 'Added to Liked Songs' : 'Removed'); closeSheet(); renderPlayerKeep(); }
    else if (a === 'share') { closeSheet(); const t = cur(); if (navigator.share && t.source !== 'local') navigator.share({ title: t.title, text: t.artist + ' - ' + t.title, ...(isYt(t) ? { url: 'https://www.youtube.com/watch?v=' + t.id } : {}) }).catch(() => {}); else toast('Sharing is not available here'); }
    return;
  }
  if (g('[data-open]')) { document.getElementById('player').classList.add('open'); syncYtHost(); return; }
  if (g('[data-close]')) { document.getElementById('player').classList.remove('open'); syncYtHost(); return; }
});

shell();

// update prompt: compares the published APK build with the one seen last time
const APK = 'https://github.com/Romit92/echochord-app/releases/download/latest/echochord.apk';
function showUpdate() {
  closeSheet();
  const d = document.createElement('div'); d.id = 'sheet';
  d.style.cssText = 'position:absolute;inset:0;z-index:60;background:#0008;display:flex;align-items:flex-end';
  d.innerHTML = `<div data-sheetclose style="position:absolute;inset:0"></div><div class="glass sheetbox upd"><div class="uicon">${I.listen}</div><h3>Update available</h3><p>A new version of ${APP_NAME} is ready with fixes and new features.</p><a class="pill" href="${APK}">${'<svg viewBox="0 0 24 24"><path d="M12 3v11m0 0-4-4m4 4 4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'}Download now</a><button class="later" data-sheetclose>Later</button></div>`;
  app.appendChild(d);
}
async function checkUpdate() {
  if (location.hash === '#update-preview') { showUpdate(); return; }
  if (!window.Capacitor) return;
  try {
    const r = await fetch('https://api.github.com/repos/Romit92/echochord-app/releases/tags/latest');
    if (!r.ok) return;
    const j = await r.json(); const stamp = (j.assets && j.assets[0] && j.assets[0].updated_at) || j.published_at;
    const seen = localStorage.getItem('echochord.build');
    if (!seen) localStorage.setItem('echochord.build', stamp);
    else if (seen !== stamp) { localStorage.setItem('echochord.build', stamp); showUpdate(); }
  } catch {}
}
checkUpdate();
