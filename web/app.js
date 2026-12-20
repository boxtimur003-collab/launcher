// TimurCalls Web: друзья, чат, скины, ник и Modrinth в браузере (iOS, Android, Windows).
// Это концепт: игра запускается только в приложении для компьютера, остальное работает здесь.
import { firebaseConfig } from './config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  GoogleAuthProvider, signInWithPopup, signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore, doc, getDoc, writeBatch, setDoc, updateDoc, deleteDoc, addDoc, collection, query,
  where, orderBy, limit, onSnapshot, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {
  getDatabase, ref, get, set, remove, onValue,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const rtdb = getDatabase(app);

const $ = (sel, root = document) => root.querySelector(sel);
const root = $('#app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const NICK_RE = /^[A-Za-z0-9_]{3,16}$/;
const ANIMS = { none: 'Без анимации', rainbow: 'Радуга', pulse: 'Пульс', glow: 'Свечение', shimmer: 'Блик' };

const S = {
  user: null, name: '', tab: 'friends', friends: [], styles: {}, chatWith: null,
  stops: [], installEvt: null,
};
const stops = () => { S.stops.forEach((f) => f()); S.stops = []; };

function toast(kind, text) {
  const t = $('#toast');
  t.textContent = text;
  t.className = `show ${kind}`;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.className = ''), 4200);
}

function errText(e) {
  const code = e && e.code ? e.code : '';
  const map = {
    'auth/invalid-credential': 'Неверная почта или пароль.',
    'auth/invalid-email': 'Проверьте адрес почты.',
    'auth/email-already-in-use': 'Эта почта уже зарегистрирована.',
    'auth/weak-password': 'Пароль: минимум 6 символов.',
    'auth/too-many-requests': 'Слишком много попыток. Подождите немного.',
    'auth/network-request-failed': 'Нет связи с Firebase.',
    'auth/unauthorized-domain': 'Домен сайта не добавлен в Authentication → Settings → Authorized domains.',
    'auth/popup-closed-by-user': 'Окно входа закрыто.',
    'permission-denied': 'Firebase отклонил действие: опубликуйте правила из папки firebase/.',
    PERMISSION_DENIED: 'Firebase отклонил действие: опубликуйте правила из папки firebase/.',
  };
  return map[code] || (e && e.message) || String(e);
}

/* ---------- ник с цветом ---------- */
function nickHtml(uid, name) {
  const st = S.styles[uid];
  if (!st) return `<span class="nick">${esc(name)}</span>`;
  const cls = st.anim && st.anim !== 'none' ? ` anim-${st.anim}` : '';
  return `<span class="nick${cls}" style="color:${st.color};--nick:${st.color}">${esc(name)}</span>`;
}

/* ---------- вход ---------- */
function authScreen(mode = 'login') {
  stops();
  const reg = mode === 'register';
  root.innerHTML = `
    <form class="auth" id="authForm">
      <img src="icon-192.png" alt="" />
      <h1>TimurCalls</h1>
      <p class="muted small" style="text-align:center">Друзья, чат, скины и Modrinth. На любом устройстве.</p>
      ${reg ? '<input id="aNick" placeholder="Ник (3–16: латиница, цифры, _)" autocomplete="username" maxlength="16" />' : ''}
      <input id="aMail" type="email" placeholder="Почта" autocomplete="email" required />
      <input id="aPass" type="password" placeholder="Пароль" autocomplete="${reg ? 'new-password' : 'current-password'}" required />
      <button class="btn primary" type="submit">${reg ? 'Зарегистрироваться' : 'Войти'}</button>
      <button class="btn" type="button" id="aGoogle">Войти через Google</button>
      <button class="btn" type="button" id="aSwitch" style="background:none;border:0">${reg ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Регистрация'}</button>
    </form>`;
  $('#aSwitch').onclick = () => authScreen(reg ? 'login' : 'register');
  $('#aGoogle').onclick = () => signInWithPopup(auth, new GoogleAuthProvider()).catch((e) => toast('error', errText(e)));
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault();
    const mail = $('#aMail').value.trim();
    const pass = $('#aPass').value;
    try {
      if (reg) {
        const nick = $('#aNick').value.trim();
        if (!NICK_RE.test(nick)) return toast('error', 'Ник: 3–16 символов, латиница, цифры и _.');
        const cred = await createUserWithEmailAndPassword(auth, mail, pass);
        await claimNick(cred.user.uid, nick);
      } else {
        await signInWithEmailAndPassword(auth, mail, pass);
      }
    } catch (err) {
      toast('error', errText(err));
    }
  };
}

async function claimNick(uid, name) {
  const lower = name.toLowerCase();
  const b = writeBatch(db);
  b.set(doc(db, 'usernames', lower), { uid });
  b.set(doc(db, 'users', uid), { name, lower });
  await b.commit();
}

function nickScreen() {
  stops();
  root.innerHTML = `
    <form class="auth" id="nickForm">
      <img src="icon-192.png" alt="" />
      <h1>Выберите ник</h1>
      <p class="muted small" style="text-align:center">Один аккаунт — один ник. Изменить его потом нельзя.</p>
      <input id="nNick" placeholder="Ник (3–16: латиница, цифры, _)" maxlength="16" />
      <button class="btn primary" type="submit">Продолжить</button>
      <button class="btn" type="button" id="nOut" style="background:none;border:0">Выйти</button>
    </form>`;
  $('#nOut').onclick = () => signOut(auth);
  $('#nickForm').onsubmit = async (e) => {
    e.preventDefault();
    const nick = $('#nNick').value.trim();
    if (!NICK_RE.test(nick)) return toast('error', 'Ник: 3–16 символов, латиница, цифры и _.');
    try {
      await claimNick(S.user.uid, nick);
      S.name = nick;
      shell();
    } catch (err) {
      toast('error', err.code === 'permission-denied' ? 'Этот ник занят или правила не опубликованы.' : errText(err));
    }
  };
}

/* ---------- каркас ---------- */
const TABS = [
  ['friends', 'Друзья', '👥'],
  ['modrinth', 'Modrinth', '🧩'],
  ['skin', 'Скин', '🧍'],
  ['me', 'Я', '⚙️'],
];

function shell() {
  stops();
  root.innerHTML = `
    <div class="shell">
      <nav class="side">
        <div class="brand"><img src="icon-192.png" alt="" /> TimurCalls</div>
        ${TABS.map(([id, label, ic]) => `<button class="tab${S.tab === id ? ' on' : ''}" data-tab="${id}"><span>${ic}</span>${label}</button>`).join('')}
        <div class="me small muted">${nickHtml(S.user.uid, S.name)}</div>
      </nav>
      <main class="main"><div class="page" id="page"></div></main>
    </div>`;
  root.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { S.tab = b.dataset.tab; S.chatWith = null; shell(); }));
  listenStyles();
  ({ friends: friendsPage, modrinth: modrinthPage, skin: skinPage, me: mePage })[S.tab]();
}

function listenStyles() {
  const off = onValue(ref(rtdb, 'nickStyles'), (snap) => {
    const v = snap.val() || {};
    const next = {};
    for (const [uid, st] of Object.entries(v)) {
      if (st && /^#[0-9a-fA-F]{6}$/.test(st.color || '')) next[uid] = { color: st.color, anim: st.anim in ANIMS ? st.anim : 'none' };
    }
    S.styles = next;
    const names = document.querySelectorAll('[data-nick-uid]');
    names.forEach((n) => (n.innerHTML = nickHtml(n.dataset.nickUid, n.dataset.nickName)));
  }, () => undefined);
  S.stops.push(off);
}

/* ---------- друзья и чат ---------- */
function friendsPage() {
  const page = $('#page');
  page.innerHTML = `
    <h2>Друзья</h2>
    <form class="row" id="addForm"><input id="addNick" placeholder="Ник друга" maxlength="16" /><button class="btn primary" type="submit">Добавить</button></form>
    <ul class="list" id="fList"><li class="muted">Загрузка…</li></ul>`;
  $('#addForm').onsubmit = async (e) => {
    e.preventDefault();
    const n = $('#addNick').value.trim();
    if (!NICK_RE.test(n)) return toast('error', 'Ник: 3–16 символов, латиница, цифры и _.');
    try {
      const u = await getDoc(doc(db, 'usernames', n.toLowerCase()));
      if (!u.exists()) return toast('error', 'Игрок с таким ником не найден.');
      const other = u.data().uid;
      if (other === S.user.uid) return toast('error', 'Это вы.');
      const o = await getDoc(doc(db, 'users', other));
      const users = [S.user.uid, other].sort();
      const names = { [S.user.uid]: S.name, [other]: o.data().name };
      await setDoc(doc(db, 'friendships', users.join('_')), { users, from: S.user.uid, status: 'pending', names });
      $('#addNick').value = '';
      toast('success', 'Заявка отправлена.');
    } catch (err) {
      toast('error', errText(err));
    }
  };
  const off = onSnapshot(
    query(collection(db, 'friendships'), where('users', 'array-contains', S.user.uid)),
    (snap) => {
      S.friends = snap.docs.map((d) => {
        const v = d.data();
        const other = v.users.find((x) => x !== S.user.uid);
        return { id: d.id, other, name: (v.names || {})[other] || '?', status: v.status, incoming: v.from !== S.user.uid };
      });
      renderFriends();
    },
    (e) => ($('#fList').innerHTML = `<li class="muted">${esc(errText(e))}</li>`),
  );
  S.stops.push(off);
}

function renderFriends() {
  const el = $('#fList');
  if (!el) return;
  if (!S.friends.length) return (el.innerHTML = '<li class="muted">Пока никого. Добавьте друга по нику.</li>');
  el.innerHTML = S.friends
    .sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'pending' ? -1 : 1))
    .map((f) => `
      <li class="item" data-id="${f.id}">
        <div class="grow"><b data-nick-uid="${f.other}" data-nick-name="${esc(f.name)}">${nickHtml(f.other, f.name)}</b>
          <div class="muted small">${f.status === 'accepted' ? 'Друг' : f.incoming ? 'Хочет дружить' : 'Заявка отправлена'}</div></div>
        ${f.status === 'accepted' ? '<button class="btn primary" data-act="chat">Чат</button>' : f.incoming ? '<button class="btn primary" data-act="ok">Принять</button>' : ''}
        <button class="btn" data-act="del" title="Удалить">✕</button>
      </li>`).join('');
  el.querySelectorAll('li[data-id]').forEach((li) => {
    const f = S.friends.find((x) => x.id === li.dataset.id);
    li.querySelectorAll('[data-act]').forEach((b) => (b.onclick = async () => {
      try {
        if (b.dataset.act === 'chat') return chatPage(f);
        if (b.dataset.act === 'ok') await updateDoc(doc(db, 'friendships', f.id), { status: 'accepted' });
        if (b.dataset.act === 'del' && confirm(`Удалить ${f.name}?`)) await deleteDoc(doc(db, 'friendships', f.id));
      } catch (err) { toast('error', errText(err)); }
    }));
  });
}

function chatPage(f) {
  S.chatWith = f;
  const page = $('#page');
  page.innerHTML = `
    <div class="chat-head"><button class="btn" id="back" aria-label="Назад">←</button><h2 style="margin:0">${nickHtml(f.other, f.name)}</h2><button class="btn call-start" id="callBtn" aria-label="Позвонить" title="Позвонить">${ICON.phone}</button></div>
    <div class="chat"><div class="msgs" id="msgs"></div>
      <form class="row" id="sendForm"><input id="msgText" placeholder="Сообщение" maxlength="1000" autocomplete="off" /><button class="btn primary" type="submit">➤</button></form></div>`;
  $('#back').onclick = () => { stops(); shell(); };
  $('#callBtn').onclick = () => callScreen(f);
  $('#sendForm').onsubmit = async (e) => {
    e.preventDefault();
    const text = $('#msgText').value.trim();
    if (!text) return;
    $('#msgText').value = '';
    try {
      await addDoc(collection(db, 'chats', f.id, 'messages'), { from: S.user.uid, text, at: serverTimestamp() });
    } catch (err) { toast('error', errText(err)); }
  };
  const off = onSnapshot(
    query(collection(db, 'chats', f.id, 'messages'), orderBy('at', 'desc'), limit(100)),
    (snap) => {
      const box = $('#msgs');
      if (!box) return;
      box.innerHTML = snap.docs.reverse().map((d) => {
        const m = d.data();
        return `<div class="msg${m.from === S.user.uid ? ' mine' : ''}">${esc(m.text)}</div>`;
      }).join('');
      box.scrollTop = box.scrollHeight;
    },
    (e) => toast('error', errText(e)),
  );
  S.stops.push(off);
}

/* ---------- экран звонка ---------- */
// Макет: на сайте звонков пока нет, но экран сделан в том же стиле, что в приложении,
// чтобы потом подключить к нему WebRTC без переделки вёрстки.
const ICON = {
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>',
  hang: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.7 13.3a16 16 0 0 1-2.6-3.4l1.3-1.3a2 2 0 0 0 .5-2.1c-.3-.9-.6-1.8-.7-2.8A2 2 0 0 0 7.2 2.1h-3A2 2 0 0 0 2.1 4.3a19.8 19.8 0 0 0 3.1 8.6M16.5 16.5l1.1-1.1a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2v3M22 2 2 22"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg>',
  micOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2l20 20M9 9v2a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.4 5.4M19 11a7 7 0 0 1-.6 2.8M12 18v4"/></svg>',
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 8-6 4 6 4V8z"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>',
  camOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2l20 20M16 16v1a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5 0h3a2 2 0 0 1 2 2v3.5l6-4v11"/></svg>',
  spk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
  screen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4M12 13V8m-3 3 3-3 3 3"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
};

function callScreen(f) {
  stops();
  const st = { mic: true, cam: false, spk: true, scr: false };
  const initial = esc((f.name || '?').slice(0, 1).toUpperCase());
  const ctl = (id, label) => `<div class="callscr-ctl"><button class="callscr-round" data-ctl="${id}" aria-label="${label}"></button><span data-label="${id}">${label}</span></div>`;
  root.innerHTML = `
    <section class="callscr" role="dialog" aria-label="Звонок">
      <header class="callscr-top">
        <button class="callscr-icon" id="cBack" aria-label="Свернуть">${ICON.down}</button>
        <span class="callscr-grab" aria-hidden="true"></span><span class="callscr-gap"></span>
      </header>
      <div class="callscr-body">
        <div class="callscr-hero">
          <span class="callscr-avatar" aria-hidden="true">${initial}</span>
          <h1>${nickHtml(f.other, f.name)}</h1>
          <p class="callscr-status">Вызов<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></p>
        </div>
        <p class="callscr-note">Это макет экрана: звонки в браузере пока не работают. Позвонить можно из приложения TimurCalls для Windows или Android.</p>
      </div>
      <div class="callscr-actions">
        <div class="callscr-row">${ctl('spk', 'Динамик')}${ctl('cam', 'Видео')}${ctl('scr', 'Экран')}${ctl('mic', 'Микрофон')}</div>
        <button class="callscr-end" id="cEnd">${ICON.hang}<span>Завершить</span></button>
      </div>
    </section>`;
  const paint = () => {
    const set = (id, icon, label, on) => {
      const b = $(`[data-ctl="${id}"]`);
      b.innerHTML = icon;
      b.classList.toggle('white', on);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', label);
      $(`[data-label="${id}"]`).textContent = label;
    };
    set('spk', ICON.spk, 'Динамик', st.spk);
    set('cam', st.cam ? ICON.cam : ICON.camOff, st.cam ? 'Выкл. видео' : 'Вкл. видео', st.cam);
    set('scr', ICON.screen, st.scr ? 'Не показывать' : 'Экран', st.scr);
    set('mic', st.mic ? ICON.mic : ICON.micOff, st.mic ? 'Выкл. звук' : 'Вкл. звук', !st.mic);
  };
  root.querySelectorAll('[data-ctl]').forEach((b) => (b.onclick = () => { st[b.dataset.ctl] = !st[b.dataset.ctl]; paint(); }));
  paint();
  const leave = () => { stops(); shell(); chatPage(f); };
  $('#cEnd').onclick = leave;
  $('#cBack').onclick = leave;
  const onKey = (e) => { if (e.key === 'Escape') leave(); };
  globalThis.addEventListener('keydown', onKey);
  S.stops.push(() => globalThis.removeEventListener('keydown', onKey));
}

/* ---------- Modrinth ---------- */
const KINDS = { mod: 'Моды', modpack: 'Модпаки', resourcepack: 'Ресурспаки', shader: 'Шейдеры' };
let mrKind = 'mod';

function modrinthPage() {
  $('#page').innerHTML = `
    <h2>Modrinth</h2>
    <div class="row wrap">${Object.entries(KINDS).map(([k, l]) => `<button class="btn${k === mrKind ? ' primary' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
    <form class="row" id="mrForm"><input id="mrQ" placeholder="Поиск" /><button class="btn primary" type="submit">Найти</button></form>
    <ul class="list" id="mrList"></ul>
    <p class="muted small">Установка в игру делается в приложении TimurCalls для Windows: там у модов видна отметка «Установлено». Здесь можно искать и сохранять в избранное.</p>`;
  document.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { mrKind = b.dataset.k; modrinthPage(); }));
  $('#mrForm').onsubmit = (e) => { e.preventDefault(); mrSearch(); };
  mrSearch();
}

const favs = () => { try { return JSON.parse(localStorage.getItem('timor.fav') || '[]'); } catch { return []; } };

async function mrSearch() {
  const el = $('#mrList');
  el.innerHTML = '<li class="muted">Загрузка…</li>';
  try {
    const q = encodeURIComponent($('#mrQ').value.trim());
    const facets = encodeURIComponent(JSON.stringify([[`project_type:${mrKind}`]]));
    const r = await fetch(`https://api.modrinth.com/v2/search?query=${q}&limit=20&facets=${facets}`);
    if (!r.ok) throw new Error(`Modrinth ответил ${r.status}`);
    const { hits } = await r.json();
    const saved = new Set(favs());
    el.innerHTML = hits.length ? hits.map((h) => `
      <li class="item">
        ${h.icon_url ? `<img src="${esc(h.icon_url)}" alt="" loading="lazy" />` : '<img alt="" />'}
        <div class="grow"><b>${esc(h.title)}</b>${saved.has(h.project_id) ? '<span class="badge">В избранном</span>' : ''}
          <div class="muted small">${esc(h.description)}</div>
          <div class="muted small">${esc(h.author)} · ${h.downloads.toLocaleString('ru-RU')} загрузок</div></div>
        <div style="display:grid;gap:6px">
          <a class="btn" href="https://modrinth.com/${esc(h.project_type)}/${esc(h.slug)}" target="_blank" rel="noopener">Открыть</a>
          <button class="btn" data-fav="${esc(h.project_id)}">${saved.has(h.project_id) ? '★' : '☆'}</button></div>
      </li>`).join('') : '<li class="muted">Ничего не найдено.</li>';
    el.querySelectorAll('[data-fav]').forEach((b) => (b.onclick = () => {
      const s = new Set(favs());
      s.has(b.dataset.fav) ? s.delete(b.dataset.fav) : s.add(b.dataset.fav);
      try { localStorage.setItem('timor.fav', JSON.stringify([...s])); } catch { /* без хранилища отметка не сохранится */ }
      mrSearch();
    }));
  } catch (e) {
    el.innerHTML = `<li class="muted">${esc(errText(e))}</li>`;
  }
}

/* ---------- скин ---------- */
const skinKey = () => `timor.skin.${S.name.toLowerCase()}`;

function drawSkin(canvas, b64) {
  const img = new Image();
  img.onload = () => {
    const sc = 10;
    canvas.width = 16 * sc; canvas.height = 32 * sc;
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    const modern = img.height === 64;
    const part = (sx, sy, w, h, dx, dy, flip) => {
      g.save();
      if (flip) { g.translate((dx + w) * sc, dy * sc); g.scale(-1, 1); g.drawImage(img, sx, sy, w, h, 0, 0, w * sc, h * sc); }
      else g.drawImage(img, sx, sy, w, h, dx * sc, dy * sc, w * sc, h * sc);
      g.restore();
    };
    part(8, 8, 8, 8, 4, 0);
    part(20, 20, 8, 12, 4, 8);
    part(44, 20, 4, 12, 0, 8);
    modern ? part(36, 52, 4, 12, 12, 8) : part(44, 20, 4, 12, 12, 8, true);
    part(4, 20, 4, 12, 4, 20);
    modern ? part(20, 52, 4, 12, 8, 20) : part(4, 20, 4, 12, 8, 20, true);
    part(40, 8, 8, 8, 4, 0); // второй слой головы
  };
  img.src = `data:image/png;base64,${b64}`;
}

function skinPage() {
  const nick = S.name.toLowerCase();
  $('#page').innerHTML = `
    <h2>Скин</h2>
    <div class="card skin-view">
      <canvas class="skin" id="skinCv" width="160" height="320" style="width:160px;height:320px"></canvas>
      <div class="grow" style="display:grid;gap:10px;min-width:220px">
        <p class="muted small">Скин привязан к нику <b>${esc(S.name)}</b> и виден в игре у всех друзей с лаунчером. PNG 64×64 или 64×32.</p>
        <label class="btn">Загрузить скин<input id="skinFile" type="file" accept="image/png" hidden /></label>
        <label class="btn">Загрузить плащ (64×32)<input id="capeFile" type="file" accept="image/png" hidden /></label>
        <button class="btn" id="skinRefresh">Обновить из базы</button>
        <button class="btn primary" id="skinSave" disabled>Сохранить</button>
      </div>
    </div>`;
  let cur = { png: null, cape: null, dirty: false };
  const cv = $('#skinCv');
  const apply = (v) => { cur = { ...cur, ...v }; if (cur.png) drawSkin(cv, cur.png); };
  // сначала то, что уже сохранено на устройстве: в базу ходим только по кнопке или если кэша нет
  try { const c = JSON.parse(localStorage.getItem(skinKey()) || 'null'); if (c && c.png) apply(c); } catch { /* пусто */ }
  const load = async () => {
    try {
      const v = (await get(ref(rtdb, `skins/${nick}`))).val();
      if (v && v.png) {
        apply({ png: v.png, cape: v.cape || null, dirty: false });
        try { localStorage.setItem(skinKey(), JSON.stringify({ png: v.png, cape: v.cape || null })); } catch { /* ok */ }
      } else toast('info', 'Скин ещё не загружен.');
    } catch (e) { toast('error', errText(e)); }
  };
  if (!cur.png) load();
  $('#skinRefresh').onclick = load;

  const read = (file, want) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      if (img.width !== 64 || !want.includes(img.height)) return rej(new Error(`Нужен PNG 64×${want.join(' или 64×')}.`));
      const c = document.createElement('canvas'); c.width = 64; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      const b64 = c.toDataURL('image/png').split(',')[1];
      b64.length >= 30000 ? rej(new Error('Файл слишком тяжёлый.')) : res(b64);
    };
    img.onerror = () => rej(new Error('Не удалось прочитать картинку.'));
    img.src = URL.createObjectURL(file);
  });
  $('#skinFile').onchange = async (e) => { try { apply({ png: await read(e.target.files[0], [64, 32]), dirty: true }); $('#skinSave').disabled = false; } catch (er) { toast('error', er.message); } };
  $('#capeFile').onchange = async (e) => { try { apply({ cape: await read(e.target.files[0], [32]), dirty: true }); $('#skinSave').disabled = false; } catch (er) { toast('error', er.message); } };
  $('#skinSave').onclick = async () => {
    try {
      await set(ref(rtdb, `skins/${nick}`), cur.cape ? { uid: S.user.uid, png: cur.png, cape: cur.cape } : { uid: S.user.uid, png: cur.png });
      try { localStorage.setItem(skinKey(), JSON.stringify({ png: cur.png, cape: cur.cape })); } catch { /* ok */ }
      $('#skinSave').disabled = true;
      toast('success', 'Скин сохранён.');
    } catch (e) { toast('error', e.code === 'PERMISSION_DENIED' ? 'Ник занят другим игроком или правила не опубликованы.' : errText(e)); }
  };
}

/* ---------- профиль ---------- */
function mePage() {
  const cur = S.styles[S.user.uid] || { color: '#ffc94d', anim: 'none' };
  const ua = navigator.userAgent;
  const hint = /iPhone|iPad|iPod/.test(ua) ? 'iPhone и iPad: Safari → «Поделиться» → «На экран Домой».'
    : /Android/.test(ua) ? 'Android: меню браузера → «Установить приложение».'
    : 'Windows: Edge или Chrome → значок установки в адресной строке.';
  $('#page').innerHTML = `
    <h2>${nickHtml(S.user.uid, S.name)}</h2>
    <div class="card" style="display:grid;gap:10px">
      <h3>Мой ник</h3>
      <div class="row wrap"><input id="nColor" type="color" value="${cur.color}" />
        <select id="nAnim" style="width:auto">${Object.entries(ANIMS).map(([k, l]) => `<option value="${k}"${k === cur.anim ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <span id="nPrev">${nickHtml(S.user.uid, S.name)}</span></div>
      <div class="row"><button class="btn primary" id="nApply">Применить</button><button class="btn" id="nReset">Сбросить</button></div>
    </div>
    <div class="card" style="display:grid;gap:10px">
      <h3>Установить как приложение</h3>
      <p class="muted small">${hint}</p>
      ${S.installEvt ? '<button class="btn primary" id="inst">Установить</button>' : ''}
    </div>
    <button class="btn" id="out">Выйти</button>`;
  const prev = () => {
    const c = $('#nColor').value, a = $('#nAnim').value;
    $('#nPrev').innerHTML = `<span class="nick${a !== 'none' ? ` anim-${a}` : ''}" style="color:${c};--nick:${c}">${esc(S.name)}</span>`;
  };
  $('#nColor').oninput = prev; $('#nAnim').onchange = prev;
  $('#nApply').onclick = async () => {
    try { await set(ref(rtdb, `nickStyles/${S.user.uid}`), { color: $('#nColor').value, anim: $('#nAnim').value }); toast('success', 'Ник обновлён: его увидят все.'); }
    catch (e) { toast('error', errText(e)); }
  };
  $('#nReset').onclick = async () => { try { await remove(ref(rtdb, `nickStyles/${S.user.uid}`)); toast('success', 'Стиль сброшен.'); } catch (e) { toast('error', errText(e)); } };
  if (S.installEvt) $('#inst').onclick = () => { S.installEvt.prompt(); S.installEvt = null; };
  $('#out').onclick = () => signOut(auth);
}

/* ---------- запуск ---------- */
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvt = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => undefined);

onAuthStateChanged(auth, async (u) => {
  S.user = u;
  if (!u) { S.name = ''; return authScreen(); }
  try {
    const p = await getDoc(doc(db, 'users', u.uid));
    if (!p.exists()) return nickScreen();
    S.name = p.data().name;
    shell();
  } catch (e) {
    authScreen();
    toast('error', errText(e));
  }
});
