import * as api from './api.js';
import * as st from './store.js';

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

let ytLang = 'hindi', ytQuery = '', ytResults = null, ytp = null, ytReadyP = null, ytTimer = 0, ytSecs = 0;
let tab = location.hash.slice(1) || 'home', cache = {}, queue = [], qi = -1, tracks = new Map(), moodView = null, srcFilter = 'all', query = '', results = null, sleepT = null;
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
  if (seek && !seek.dragging) { seek.max = d || 1; seek.value = c; }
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
  lrc = [];
  const box = () => document.getElementById('lyr');
  if (isYt(t) || (t.source === 'local' && !t.artist)) { return; }
  let r = lyrCache.get(key(t));
  if (!r) { try { r = await api.lyrics(t); } catch { r = { plain: '', synced: '' }; } lyrCache.set(key(t), r); }
  if (cur() !== t || !box()) return;
  if (r.synced) { lrc = parseLrc(r.synced); box().textContent = ''; }
  else if (r.plain) { box().innerHTML = '<div style="max-height:84px;overflow:auto;white-space:pre-line">' + esc(r.plain) + '</div>'; }
  else box().textContent = 'No lyrics found for this track';
}
function syncLyric() {
  if (!lrc.length) return;
  const b = document.getElementById('lyr'); if (!b) return;
  let i = lrc.findIndex((l) => l.t > audio.currentTime) - 1; if (i < 0) i = lrc.length - 1 === -1 ? 0 : (audio.currentTime < lrc[0].t ? -1 : lrc.length - 1);
  b.innerHTML = i < 0 ? '' : `<div style="color:#fff;font-weight:700;font-size:18px">${esc(lrc[i].s)}</div><div>${esc((lrc[i + 1] || {}).s || '')}</div>`;
}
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
  if (seek && !seek.dragging) { seek.max = d; seek.value = audio.currentTime; }
  syncLyric();
  const a = document.getElementById('tc'), b = document.getElementById('td');
  if (a) a.textContent = fmt(audio.currentTime);
  if (b) b.textContent = '-' + fmt(d - audio.currentTime);
  const bar = document.querySelector('.mini .bar i'); if (bar && d) bar.style.width = (audio.currentTime / d * 100) + '%';
});
audio.addEventListener('play', () => { if (isYt(cur())) return;  tick = setInterval(() => st.addSeconds(1), 1000); syncPlayBtns(); });
audio.addEventListener('pause', () => { clearInterval(tick); syncPlayBtns(); });
audio.addEventListener('error', () => { if (cur()) { toast('Track unavailable, skipping'); setTimeout(next, 600); } });
function syncPlayBtns() { document.querySelectorAll('[data-act=toggle]').forEach((b) => b.textContent = isPaused() ? '▶' : '⏸'); }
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

const rowHTML = (t, i) => `<button class="row" data-play="${esc(key(t))}" data-ctx="${i}"><div class="art" style="${artStyle(t, i)}"></div><div class="m"><b>${esc(t.title)}</b><span>${esc(t.artist)}${t.duration ? ' · ' + fmt(t.duration) : ''}</span></div><span class="src">${esc(t.source)}</span></button>`;
const cardHTML = (t, i) => `<button class="card" data-play="${esc(key(t))}" data-ctx="${i}"><div class="art" style="${artStyle(t, i)}"></div><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></button>`;

async function load(name, fn) {
  if (cache[name]) return cache[name];
  try { cache[name] = reg(await fn()); } catch { cache[name] = null; }
  return cache[name];
}

async function view() {
  const el = document.getElementById('screen');
  if (!el) return;
  if (tab === 'home') {
    el.innerHTML = `<div class="top"><div class="topbtn"><button data-hist>◷</button><button class="avatar" data-settings>S</button></div></div><h1>Home</h1>
      <div class="chips">${['all', 'audius', 'jamendo', 'local'].map((s) => `<button class="chip ${srcFilter === s ? 'on' : ''}" data-src="${s}">${s === 'all' ? 'All' : s === 'local' ? 'My files' : s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div>
      <div id="homebody"><p class="empty">Loading music…</p></div>`;
    if (srcFilter === 'local') { homeBody(await st.localTracks().then(reg), 'On this phone'); return; }
    const list = await load('trend:' + srcFilter, () => api.trending(srcFilter, 24));
    if (tab !== 'home') return;
    if (!list) { document.getElementById('homebody').innerHTML = '<p class="empty">Can\'t reach the music server. Check your connection.</p>'; return; }
    homeBody(list, 'Trending');
  } else if (tab === 'explore') {
    if (moodView) return moodScreen(el);
    el.innerHTML = `<div class="top"><div class="topbtn"><button class="avatar" data-settings>S</button></div></div><h1>Explore</h1><div class="tiles">${MOODS.map(([id, n, c, sub], i) => `<button class="tile" data-mood="${id}" style="background:${c}"><i style="background:linear-gradient(135deg,${grads[i % 6]});opacity:.55"></i><b>${n}</b><em>${sub}</em></button>`).join('')}</div>`;
  } else if (tab === 'radio') {
    const seeds = ['indie', 'lofi', 'electronic', 'acoustic', 'hip hop', 'ambient', 'jazz', 'rock'];
    el.innerHTML = `<div class="top"><div class="topbtn"><button class="avatar" data-settings>S</button></div></div><h1>Radio</h1><p style="color:#8a8a92;margin-bottom:14px">Endless mixes. Pick a station.</p><div class="tiles">${seeds.map((s, i) => `<button class="tile" data-radio="${s}" style="background:linear-gradient(135deg,${grads[i % 6]})"><b>${s[0].toUpperCase() + s.slice(1)}</b><em>Station</em></button>`).join('')}</div>`;
  } else if (tab === 'library') {
    const s = st.state(), local = await st.localTracks();
    reg(local);
    const d = new Date(s.since);
    el.innerHTML = `<div class="top"><div class="topbtn"><button class="avatar" data-settings>S</button></div></div><h1>Library</h1>
      <div class="stats"><small>YOUR LISTENING</small><div class="n">${Math.floor(s.seconds / 60).toLocaleString()}</div><small>MINUTES LISTENED</small>
      <div class="foot"><div><b style="letter-spacing:2px">SURTAL</b><br><span style="opacity:.7">${s.plays} plays · All time</span></div><div style="text-align:right;opacity:.8">MEMBER SINCE<br><b>${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}</b></div></div></div>
      <button class="link" data-lib="liked">♥<span>Liked Songs (${s.liked.length})</span>›</button>
      <button class="link" data-lib="downloads">⬇<span>Downloads (${dl.size})</span>›</button>
      <button class="link" data-lib="recents">◷<span>Recently played (${s.recents.length})</span>›</button>
      <button class="link" data-lib="local">▭<span>Local Music (${local.length})</span>›</button>
      <label class="link" style="cursor:pointer">＋<span>Add music from this phone</span><input id="pick" type="file" accept="audio/*" multiple hidden></label>
      <div id="libbody"></div>`;
    const p = document.getElementById('pick');
    p.onchange = async () => { await st.saveFiles(p.files); toast('Added ' + p.files.length + ' file(s)'); view(); };
  } else if (tab === 'youtube') {
    el.innerHTML = `<h1 style="margin-top:20px">YouTube</h1><div class="search">⌕<input id="yq" placeholder="Search songs on YouTube" value="${esc(ytQuery)}" enterkeyhint="search"></div>
      <div class="chips">${YT_LANGS.map(([id, n]) => `<button class="chip ${ytLang === id ? 'on' : ''}" data-ytlang="${id}">${n}</button>`).join('')}</div>
      <p class="note">Search results come from YouTube. Songs play in YouTube's official player. Nothing is downloaded.</p><div id="yres" class="list"></div>`;
    const q = document.getElementById('yq'); let to;
    q.oninput = () => { clearTimeout(to); to = setTimeout(() => ytSearch(q.value), 450); };
    ytSearch(ytQuery);
  } else if (tab === 'search') {
    el.innerHTML = `<h1 style="margin-top:20px">Search</h1><div class="search">⌕<input id="q" placeholder="Artists, songs and more" value="${esc(query)}" enterkeyhint="search"></div>
      <div class="chips">${['all', 'audius', 'jamendo'].map((s) => `<button class="chip ${srcFilter === s ? 'on' : ''}" data-src="${s}">${s === 'all' ? 'All' : s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div><div id="sres" class="list"></div>`;
    const q = document.getElementById('q'); let to;
    q.oninput = () => { clearTimeout(to); to = setTimeout(() => doSearch(q.value), 350); };
    if (results) showResults(); else document.getElementById('sres').innerHTML = '<p class="empty">Search free music from Audius and Jamendo.</p>';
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
function homeBody(list, title) {
  const b = document.getElementById('homebody'); if (!b) return;
  if (!list.length) { b.innerHTML = '<p class="empty">Nothing here yet.</p>'; return; }
  const rec = st.state().recents;
  b.innerHTML = `<div class="quick">${list.slice(0, 6).map((t, i) => `<button class="q" data-play="${esc(key(t))}" data-ctx="0"><div class="art" style="${artStyle(t, i)}"></div>${esc(t.title.slice(0, 40))}</button>`).join('')}</div>
    ${rec.length ? `<h2>Listen again</h2><div class="shelf">${reg(rec).map((t, i) => cardHTML(t, i)).join('')}</div>` : ''}
    <h2>${title}</h2><div class="shelf">${list.slice(6, 20).map((t, i) => cardHTML(t, i)).join('')}</div>`;
  ctxList = list;
}
let ctxList = [];
async function doSearch(q) {
  query = q.trim();
  const box = document.getElementById('sres'); if (!box) return;
  if (!query) { results = null; box.innerHTML = '<p class="empty">Search free music from Audius and Jamendo.</p>'; return; }
  box.innerHTML = '<p class="empty">Searching…</p>';
  try { results = reg(await api.search(query, srcFilter)); } catch { results = []; }
  showResults();
}
function showResults() {
  const box = document.getElementById('sres'); if (!box) return;
  box.innerHTML = results.length ? results.map(rowHTML).join('') : '<p class="empty">No results.</p>';
  ctxList = results;
}
async function moodScreen(el) {
  const m = MOODS.find((x) => x[0] === moodView);
  el.innerHTML = `<button data-back style="font-size:15px;margin:8px 0">‹ Explore</button><h1>${m[1]}</h1><div id="mb" class="list"><p class="empty">Loading…</p></div>`;
  const list = await load('mood:' + moodView, () => api.mood(moodView));
  const mb = document.getElementById('mb'); if (!mb) return;
  mb.innerHTML = list && list.length ? list.map(rowHTML).join('') : '<p class="empty">Could not load this mood.</p>';
  ctxList = list || [];
}

function renderMini() {
  let m = document.getElementById('mini');
  const t = cur();
  if (!t) { if (m) m.remove(); return; }
  if (!m) { m = document.createElement('div'); m.id = 'mini'; m.className = 'mini'; document.getElementById('nav').before(m); }
  m.innerHTML = `<div class="art" style="${artStyle(t)}" data-open></div><div class="m" data-open><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></div><button data-act="toggle">${isPaused() ? '▶' : '⏸'}</button><button data-act="next">⏭</button><div class="bar"><i></i></div>`;
}
function renderPlayer() {
  const p = document.getElementById('player'); const t = cur(); if (!p || !t) return;
  const img = t.art ? `url('${esc(t.art)}')` : `linear-gradient(135deg,${grads[(t.title.length) % grads.length]})`;
  const open = p.classList.contains('open');
  p.innerHTML = `<div class="hero" style="background-image:${img}"></div><div class="bg" style="background-image:${img};opacity:.0"></div>
    <div class="shade" style="background:linear-gradient(#0000 0,#0000 28%,rgba(20,10,6,.75) 52%,#120a08 90%)"></div>
    <div class="grab" data-close><i></i>${isYt(t) ? 'Playing via YouTube player' : 'Playing from ' + esc(t.source === 'local' ? 'your phone' : t.source[0].toUpperCase() + t.source.slice(1))}</div>
    <div class="body"><div class="pt"><div class="m"><b>${esc(t.title)}</b><span class="a">${esc(t.artist)}</span></div><button class="round ${st.isLiked(t) ? 'on' : ''}" data-act="like">★</button><button class="round" data-act="menu">⋯</button></div>
    <div id="lyr" class="lyr" style="min-height:44px">${isYt(t) ? 'Playing via YouTube\'s official player. Video belongs to its uploader.' : t.source === 'local' ? 'Local file' : 'Looking for lyrics…'}</div>
    <input id="seek" class="seek" type="range" min="0" max="${t.duration || 1}" value="0" step="0.5"><div class="times"><span id="tc">0:00</span><span id="td">-${fmt(t.duration)}</span></div>
    <div class="ctl"><button data-act="prev">⏪</button><button class="play" data-act="toggle">${isPaused() ? '▶' : '⏸'}</button><button data-act="next">⏩</button></div>
    <div class="vol">🔈<input id="vol" type="range" min="0" max="1" step="0.02" value="${audio.volume}">🔊</div>
    <div class="tools"><button data-act="queue">☰ Up next</button>${isYt(t) ? '' : `<button data-act="download">${dl.has(key(t)) ? '✓ Saved' : '⬇ Save'}</button>`}<button data-act="sleep">☾ Sleep ${sleepT ? 'on' : ''}</button><button data-act="share">↗ Share</button></div></div>
    <div id="queue" class="queue"><button data-act="queue" style="float:right;font-size:18px">✕</button><h2 style="margin-top:0">Up next</h2><div class="list">${queue.slice(qi + 1, qi + 30).map((q, i) => `<button class="row" data-jump="${qi + 1 + i}"><div class="art" style="${artStyle(q, i)}"></div><div class="m"><b>${esc(q.title)}</b><span>${esc(q.artist)}</span></div></button>`).join('') || '<p class="empty">Queue is empty</p>'}</div></div>`;
  if (open) p.classList.add('open');
  const seek = document.getElementById('seek');
  seek.oninput = () => { seek.dragging = true; };
  seek.onchange = () => { if (isYt(cur())) { try { ytp.seekTo(+seek.value, true); } catch {} } else audio.currentTime = +seek.value; seek.dragging = false; };
  document.getElementById('vol').oninput = (e) => { audio.volume = +e.target.value; if (ytp && ytp.setVolume) { try { ytp.setVolume(Math.round(+e.target.value * 100)); } catch {} } };
}

function sheet(html) {
  closeSheet();
  const d = document.createElement('div'); d.id = 'sheet';
  d.style.cssText = 'position:absolute;inset:0;z-index:40;background:#0008;display:flex;align-items:flex-end';
  d.innerHTML = `<div data-sheetclose style="position:absolute;inset:0"></div><div style="position:relative;width:100%;background:#1a1a1d;border-radius:24px 24px 0 0;padding:20px 20px 30px">${html}</div>`;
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
  app.innerHTML = `<div id="screen" class="screen"></div><nav id="nav">${[['home', 'Home', '⌂'], ['explore', 'Explore', '▦'], ['radio', 'Radio', '◉'], ['library', 'Library', '▤'], ['search', 'Search', '⌕'], ['youtube', 'YouTube', '▷']].map(([id, n, ic]) => `<button data-tab="${id}" class="${tab === id ? 'on' : ''}"><span>${ic}</span>${n}</button>`).join('')}</nav><div id="player" class="player"></div>`;
  view(); renderMini(); renderPlayer();
}

app.addEventListener('click', async (e) => {
  const g = (s) => e.target.closest(s);
  let el;
  if ((el = g('[data-tab]'))) { tab = el.dataset.tab; moodView = null; shell(); return; }
  if ((el = g('[data-src]'))) { srcFilter = el.dataset.src; if (tab === 'search' && query) { doSearch(query); document.querySelectorAll('[data-src]').forEach((b) => b.classList.toggle('on', b.dataset.src === srcFilter)); } else view(); return; }
  if ((el = g('[data-ytlang]'))) { ytLang = el.dataset.ytlang; document.querySelectorAll('[data-ytlang]').forEach((b) => b.classList.toggle('on', b === el)); ytSearch(ytQuery); return; }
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
  if ((el = g('[data-play]'))) {
    const t = tracks.get(el.dataset.play); if (!t) return;
    const list = ctxList.length && ctxList.some((x) => key(x) === key(t)) ? ctxList : [t];
    play(list, list.findIndex((x) => key(x) === key(t))); return;
  }
  if (g('[data-hist]')) { tab = 'library'; shell(); setTimeout(() => document.querySelector('[data-lib=recents]')?.click(), 50); return; }
  if (g('[data-settings]')) { sheet(`<h2 style="margin-top:0">Settings</h2><button class="link" data-do="clearstats"><span>Reset listening stats</span></button><button class="link" data-do="cleardl"><span>Delete downloads and local files</span></button><p class="empty" style="text-align:left;margin-top:16px">Surtal 0.1 · music from Audius and Jamendo, YouTube search with playback in YouTube's official player, plus files on your phone.</p>`); return; }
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
    else if (a === 'sleep') { if (sleepT) { clearTimeout(sleepT); sleepT = null; toast('Sleep timer off'); } else { sleepT = setTimeout(() => { audio.pause(); try { if (ytp && ytp.pauseVideo) ytp.pauseVideo(); } catch {} sleepT = null; }, 30 * 60000); toast('Pausing in 30 min'); } renderPlayer(); document.getElementById('player').classList.add('open'); }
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
