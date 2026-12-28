'use strict';

/* Inkbound — a personal journal for Sirius.
   Everything lives on-device in localStorage under "inkbound_v2":
   { entries, expeditions, places, settings }.
   Native bridge (when present): window.DiaryNative with
   setReminder(enabled,hour,minute), exportPdf(), exportBackup(json),
   importBackup(), requestLocation(). Callbacks:
   window.onBackupImported(text), window.onBackupError(msg),
   window.onNativeLocation(lat,lng), window.onLocationError(msg),
   window.onMicPermissionDenied(msg). Voice notes live on entries as
   voiceNotes: [{src (audio data URL), duration (seconds), created}],
   stored and backed up exactly like photos.
   Every bridge call is guarded; in a plain browser we fall back to
   blob download / file input / navigator.geolocation. */

var STORE_KEY = 'inkbound_v2';
var MOODS = ['⚡', '✨', '🌙', '🦉', '☕'];
var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
var WEEKDAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
var CHAPTER_WORDS = ['One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve',
  'Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen','Twenty'];
var MAX_PHOTOS = 12;
var MAX_VOICE_NOTES = 12;
var MAX_VOICE_SECONDS = 300; /* 5 minutes per note; keeps localStorage sane */
var BIN_DAYS = 30;
var STATUSES = { dreaming: 'Dreaming', planning: 'Planning', ready: 'Ready', done: 'Done' };
/* Drawn line icons (no emoji anywhere in the UI).
   Mood values stay as their historic glyph keys in stored data;
   they are only ever rendered through moodIcon(). */
var ICON_PATHS = {
  bolt: '<path class="fill" d="M13 2 4.5 13.5H11L9.8 22 19 10h-6.5L13 2Z"/>',
  sparkles: '<path class="fill" d="M11 3l1.7 5.3L18 10l-5.3 1.7L11 17l-1.7-5.3L4 10l5.3-1.7L11 3Z"/><path class="fill" d="M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/>',
  owl: '<path d="M5 5.5C4 9 4.5 14 7 17.5c1.4 2 3.2 3 5 3s3.6-1 5-3C19.5 14 20 9 19 5.5c-1.8 1.2-4.2 1.8-7 1.8S6.8 6.7 5 5.5Z"/><circle cx="9" cy="11" r="1.7"/><circle cx="15" cy="11" r="1.7"/><path d="M12 13.2 10.9 15h2.2L12 13.2Z"/>',
  cup: '<path d="M5 10h11v5.5A4.5 4.5 0 0 1 11.5 20h-2A4.5 4.5 0 0 1 5 15.5V10Z"/><path d="M16 11.5h1.2a2.8 2.8 0 0 1 0 5.6H16"/><path d="M8.5 6.5c0-1.2 1-1.4 1-2.6M12.5 6.5c0-1.2 1-1.4 1-2.6"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><circle cx="12" cy="15.2" r="1.4"/>',
  unlock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.9-.8"/><circle cx="12" cy="15.2" r="1.4"/>',
  bookmark: '<path d="M6.5 3.5h11V21L12 16.8 6.5 21V3.5Z"/>',
  pin: '<path d="M12 21s-6.5-5.4-6.5-10.4A6.5 6.5 0 0 1 12 4a6.5 6.5 0 0 1 6.5 6.6C18.5 15.6 12 21 12 21Z"/><circle cx="12" cy="10.5" r="2.3"/>',
  camera: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8.5 7 10 4.5h4L15.5 7"/><circle cx="12" cy="13.5" r="3.4"/>',
  flame: '<path d="M12 3c.6 3.2-.8 4.8-2.2 6.4C8.3 11.1 7 12.6 7 15a5 5 0 0 0 10 0c0-1.8-.8-3.2-1.8-4.6-.4 1-1 1.7-2 2.2.4-3-.2-6.6-1.2-9.6Z"/>',
  candle: '<path d="M9.5 11h5v9h-5z"/><path d="M9.5 14.5c1.6 1 3.4 1 5 0"/><path d="M12 3c1.2 1.6 1.8 2.7 1.8 3.9A1.9 1.9 0 0 1 12 8.8a1.9 1.9 0 0 1-1.8-1.9C10.2 5.7 10.8 4.6 12 3Z"/>',
  trash: '<path d="M4.5 6.5h15M9.5 6V4h5v2M6.5 6.5l.8 13a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-13"/><path d="M10 10.5v6M14 10.5v6"/>',
  flag: '<path class="fill" d="M6 21V4"/><path class="fill" d="M6 4.5c3.5-1.8 7 1.6 11 0v7c-4 1.6-7.5-1.8-11 0V4.5Z"/>',
  star: '<path class="fill" d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.9l-5.4 2.9 1.1-6L3.2 9.6l6.1-.8L12 3.2Z"/>',
  compass: '<circle cx="12" cy="12" r="8.8"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
  globe: '<circle cx="12" cy="12" r="8.8"/><path d="M3.2 12h17.6M12 3.2c2.4 2.3 3.6 5.3 3.6 8.8s-1.2 6.5-3.6 8.8c-2.4-2.3-3.6-5.3-3.6-8.8s1.2-6.5 3.6-8.8Z"/>',
  calendar: '<rect x="3.5" y="5.5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3.5v4M16 3.5v4"/>',
  pencil: '<path d="M16.8 4.2a2.1 2.1 0 0 1 3 3L8.5 18.5 4 20l1.5-4.5L16.8 4.2Z"/>',
  map: '<path d="M8.5 4 3 6v14l5.5-2 7 2 5.5-2V4l-5.5 2-7-2Z"/><path d="M8.5 4v14M15.5 6v14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  mic: '<rect x="9" y="2.8" width="6" height="11.4" rx="3"/><path d="M5.2 11a6.8 6.8 0 0 0 13.6 0M12 17.8V21M8.5 21h7"/>',
  play: '<path class="fill" d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10-6.8c.6-.4.6-1.4 0-1.8l-10-6.8C8.9 3.9 8 4.4 8 5.2Z"/>',
  pause: '<path class="fill" d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/>',
  stop: '<rect class="fill" x="6.5" y="6.5" width="11" height="11" rx="1.6"/>'
};
function icon(name, cls) {
  return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' +
    (ICON_PATHS[name] || '') + '</svg>';
}
var MOOD_ICON = { '⚡': 'bolt', '✨': 'sparkles', '🌙': 'moon', '🦉': 'owl', '☕': 'cup' };
var MOOD_LABEL = { '⚡': 'Electric', '✨': 'Bright', '🌙': 'Quiet', '🦉': 'Wise', '☕': 'Cosy' };
function moodIcon(mood, cls) { return icon(MOOD_ICON[mood] || 'moon', cls); }
function moodLabel(mood) { return MOOD_LABEL[mood] || 'Quiet'; }
/* Fill static [data-icon] placeholders in index.html. */
function hydrateIcons(root) {
  (root || document).querySelectorAll('[data-icon]').forEach(function (el) {
    el.innerHTML = icon(el.getAttribute('data-icon'));
  });
}


/* Original in-world lines for the cover, one per day (date-seeded). */
var QUOTES = [
  'The ink remembers what the heart cannot say aloud.',
  'Every page kept is a small spell against forgetting.',
  'Write it down, and the day can never fully leave you.',
  'A journal is a lantern you carry into your own past.',
  'Some doors only open for the one who kept the key in writing.',
  'The moon keeps her diary in tides; you keep yours in ink.',
  'What is written in candlelight is read by the soul at dawn.',
  'Guard your pages well — they know where the treasure is buried.',
  'A blank page is not empty. It is listening.',
  'The bravest sentence is the first one of the day.',
  'Ink is just starlight that learned to sit still.',
  'Your future self is already turning these pages, grateful.',
  'Let the quill wander; the truth knows the way home.',
  'Sealed with wax, kept with honour, opened with courage.',
  'Even the smallest day deserves a chapter of its own.',
  'The library of you grows one honest page at a time.',
  'Write before the owl flies; memory is a swift bird.',
  'A diary is proof that ordinary days were quietly extraordinary.',
  'The parchment forgives every crossed-out beginning.',
  'Keep the flame low and the sentences true.',
  'Somewhere between the lines, you are becoming.',
  'The map is not the journey — but oh, what a map you are drawing.',
  'Inkbound hearts do not lose their way for long.',
  'Tell the page what you could not tell the world.',
  'A year from now, this page will read like a letter from a friend.',
  'The stars take notes too. Tonight, so do you.',
  'Courage, in a journal, looks like an unedited sentence.',
  'Every expedition begins as a line in a notebook.',
  'The cover is leather; the magic is what you put inside.',
  'Write the storm down and it becomes weather you survived.',
  'Patience, keeper. The story is still unfolding.',
  'A page a day keeps the forgetting at bay.',
  'What the heart whispers, the hand must not delay.',
  'Your handwriting is the sound of your thoughts arriving.',
  'Close the book gently. It will keep your secrets until morning.',
  'Begin anywhere. The ink will find the thread.'
];

/* Original daily writing prompts, one per day (date-seeded). */
var PROMPTS = [
  'What small thing today deserves to be remembered a year from now?',
  'Write a letter to yourself one year from today. What do you hope has changed?',
  'Describe the sky exactly as it looked at the best moment of today.',
  'What is one fear you can shrink by naming it on this page?',
  'If today were a chapter title, what would it be — and why?',
  'Write about a place you have never been but already miss.',
  'What did you learn today that no classroom could teach?',
  'Describe your ideal ordinary day, hour by hour.',
  'Who made your life better recently, and have you told them?',
  'What would you attempt if you knew the first try could not fail?',
  'Write the opening scene of the adventure you want to live next.',
  'What is weighing on you, and what is the smallest next step?',
  'List five things within arm\'s reach and the story of one of them.',
  'What does home mean to you right now, honestly?',
  'Describe a sound, a smell, and a taste from today.',
  'If your life had a map, where is the X — and what is buried there?',
  'Write about a mistake that quietly taught you something useful.',
  'What are you proud of that nobody applauded?',
  'Imagine your diary is found in a hundred years. What should it say about you?',
  'What question do you wish someone would ask you?',
  'Describe the bravest version of yourself. What is he doing this week?',
  'What did today ask of you, and how did you answer?',
  'Write about a door that closed — and the window it revealed.',
  'What is one thing you want to be true by your next birthday?',
  'Capture a conversation from today as faithfully as you can.',
  'What would you pack for a journey with no destination?',
  'Write a page beginning with: “Nobody knows this about me, but…”',
  'What season does your life feel like right now, and why?',
  'Describe a moment today when time seemed to slow down.',
  'What are you carrying that you could set down for a while?',
  'If you could send one sentence back to yourself a year ago, what would it be?',
  'Write about the last time you felt truly at peace.',
  'What does your perfect expedition look like, from first step to last?',
  'Name three things you are grateful for that cost nothing.',
  'What is the next brave thing, however small, on your horizon?',
  'End the day well: write tomorrow\'s first hopeful line.'
];

/* ---------------- state ---------------- */
function defaultSettings() {
  return {
    theme: 'gryffindor', dark: false, fontSize: 'm',
    reminder: false, reminderTime: '21:00',
    nameStyle: 'script', crest: 'moon', ownerName: 'Sirius',
    motto: 'The ink remembers what the heart cannot say.'
  };
}
var state = loadState();
var entries = state.entries;
var expeditions = state.expeditions;
var places = state.places;
var settings = state.settings;
function ownerName() {
  var n = (settings.ownerName || '').trim();
  return n || 'Sirius';
}

function loadState() {
  var fallback = { entries: [], expeditions: [], places: [], settings: defaultSettings() };
  try {
    var raw = localStorage.getItem(STORE_KEY);
    if (!raw) return fallback;
    var parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      entries: Array.isArray(parsed.entries) ? parsed.entries.map(normaliseEntry) : [],
      expeditions: Array.isArray(parsed.expeditions) ? parsed.expeditions.map(normalisePlan) : [],
      places: Array.isArray(parsed.places) ? parsed.places.map(normalisePlace) : [],
      settings: Object.assign(defaultSettings(), parsed.settings || {})
    };
  } catch (e) { return fallback; }
}
function normaliseEntry(e) {
  e = e || {};
  return {
    id: e.id || uid(), date: e.date || isoDate(new Date()),
    title: e.title || '', body: e.body || '', mood: MOODS.indexOf(e.mood) >= 0 ? e.mood : '🌙',
    tags: Array.isArray(e.tags) ? e.tags : [], location: e.location || '',
    photos: Array.isArray(e.photos) ? e.photos.filter(function (p) { return p && p.src; })
      .map(function (p) { return { src: p.src, caption: p.caption || '' }; }) : [],
    voiceNotes: Array.isArray(e.voiceNotes) ? e.voiceNotes.filter(function (v) { return v && v.src; })
      .map(function (v) {
        return {
          src: v.src,
          duration: typeof v.duration === 'number' && v.duration > 0 ? v.duration : 0,
          created: v.created || e.created || Date.now()
        };
      }) : [],
    bookmark: !!e.bookmark, locked: !!e.locked,
    passHash: e.passHash || null, salt: e.salt || null,
    burnedAt: e.burnedAt || null,
    created: e.created || Date.now(), updated: e.updated || e.created || Date.now()
  };
}
function normalisePlan(p) {
  p = p || {};
  return {
    id: p.id || uid(), title: p.title || '', place: p.place || '', window: p.window || '',
    status: STATUSES[p.status] ? p.status : 'dreaming', notes: p.notes || '',
    checklist: Array.isArray(p.checklist) ? p.checklist.map(function (c) {
      return { text: (c && c.text) || '', done: !!(c && c.done) };
    }) : [],
    tag: p.tag || '',
    photos: Array.isArray(p.photos) ? p.photos.filter(function (x) { return x && x.src; })
      .map(function (x) { return { src: x.src, caption: x.caption || '' }; }) : [],
    created: p.created || Date.now(), updated: p.updated || p.created || Date.now()
  };
}
function normalisePlace(p) {
  p = p || {};
  return {
    id: p.id || uid(), name: p.name || 'Unnamed place',
    lat: typeof p.lat === 'number' ? p.lat : parseFloat(p.lat) || 0,
    lng: typeof p.lng === 'number' ? p.lng : parseFloat(p.lng) || 0,
    kind: p.kind === 'want' ? 'want' : 'visited',
    dateVisited: p.dateVisited || '', note: p.note || '',
    photo: p.photo && p.photo.src ? { src: p.photo.src, caption: p.photo.caption || '' } : null,
    tag: p.tag || '', expeditionId: p.expeditionId || '',
    created: p.created || Date.now(), updated: p.updated || p.created || Date.now()
  };
}
function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      entries: entries, expeditions: expeditions, places: places, settings: settings
    }));
    return true;
  } catch (e) {
    toast('Storage is full — export a backup, then remove some photos or voice notes');
    return false;
  }
}

/* ---------------- small utilities ---------------- */
function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function pad(n) { return (n < 10 ? '0' : '') + n; }
function isoDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function todayISO() { return isoDate(new Date()); }
function parseISO(s) { var p = String(s).split('-'); return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1); }
function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
function longDate(s) {
  var d = parseISO(s);
  return WEEKDAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
}
function shortDate(s) {
  var d = parseISO(s);
  return d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear();
}
function season(month) { return month === 11 || month <= 1 ? 'WINTER' : month <= 4 ? 'SPRING' : month <= 7 ? 'SUMMER' : 'AUTUMN'; }
function wordCount(text) { var t = (text || '').trim(); return t ? t.split(/\s+/).length : 0; }
function daySeed(d) { return d.getFullYear() * 372 + (d.getMonth() + 1) * 31 + d.getDate(); }
function native() { return (window.DiaryNative && typeof window.DiaryNative === 'object') ? window.DiaryNative : null; }

var toastTimer = null;
function toast(msg) {
  var el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.hidden = true; }, 2600);
}

/* ---------------- themed modal ----------------
   showModal({title, text, html, buttons:[{label, kind, value}], input:{type,placeholder,value}})
   Resolves with the button value, or {value, input} when an input is present,
   or null when dismissed via backdrop. */
var modalResolve = null;
function showModal(opts) {
  closeModal(null);
  return new Promise(function (resolve) {
    modalResolve = resolve;
    var root = $('modal-root');
    var btns = (opts.buttons || [{ label: 'Close', value: 'close' }]).map(function (b, i) {
      var cls = b.kind === 'danger' ? 'btn-danger' : b.kind === 'primary' ? 'btn-wide' : 'btn-ghost';
      return '<button class="' + cls + '" data-modal-btn="' + i + '">' + esc(b.label) + '</button>';
    }).join('');
    root.innerHTML =
      '<div class="modal-backdrop" id="modal-backdrop"><div class="modal-box" role="dialog" aria-modal="true">' +
      (opts.title ? '<div class="modal-title">' + esc(opts.title) + '</div>' : '') +
      (opts.text ? '<p class="modal-text">' + esc(opts.text) + '</p>' : '') +
      (opts.html || '') +
      (opts.input
        ? '<input id="modal-input" class="text-input" type="' + esc(opts.input.type || 'text') + '"' +
          ' placeholder="' + esc(opts.input.placeholder || '') + '" value="' + esc(opts.input.value || '') + '"' +
          ' autocomplete="off">'
        : '') +
      '<div class="modal-btns">' + btns + '</div></div></div>';
    var backdrop = $('modal-backdrop');
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) closeModal(null);
    });
    backdrop.querySelectorAll('[data-modal-btn]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var b = (opts.buttons || [{ value: 'close' }])[+btn.dataset.modalBtn];
        var inputEl = $('modal-input');
        var result = inputEl ? { value: b.value, input: inputEl.value } : b.value;
        closeModal(result);
      });
    });
    var inputEl = $('modal-input');
    if (inputEl) {
      setTimeout(function () { inputEl.focus(); }, 60);
      inputEl.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          var first = backdrop.querySelector('[data-modal-btn="0"]');
          if (first) first.click();
        }
      });
    }
  });
}
function closeModal(result) {
  var root = $('modal-root');
  if (root) root.innerHTML = '';
  if (modalResolve) {
    var r = modalResolve;
    modalResolve = null;
    r(result);
  }
}
function confirmModal(title, text, confirmLabel, danger) {
  return showModal({
    title: title, text: text,
    buttons: [
      { label: confirmLabel, value: 'yes', kind: danger ? 'danger' : 'primary' },
      { label: 'Keep it', value: 'no' }
    ]
  }).then(function (v) { return v === 'yes'; });
}

/* ---------------- navigation ---------------- */
var currentPage = 'entries';
var currentScreen = 'screen-cover';
/* Full-screen edge to edge: cover = navy leather bars + light icons;
   every inner screen = parchment bars + dark icons (candlelight dark
   mode = its near-black, light icons), so no strip shows top/bottom.
   #F4E9D3 is the sampled dominant colour of img/parchment.webp. */
function syncBars() {
  var onCover = currentScreen === 'screen-cover';
  document.body.classList.toggle('on-cover', onCover);
  var hex = onCover ? '#1C1D34' : (settings.dark ? '#0C0906' : '#F4E9D3');
  var darkIcons = !onCover && !settings.dark;
  document.documentElement.style.background = hex;
  var n = native();
  if (n && n.setBarColor) n.setBarColor(hex, darkIcons);
}
/* Directional screen/page transitions. Only transform/opacity
   animate; the outgoing screen is pointer-events:none while it
   fades under the incoming one and is removed right after, so
   nothing invisible can eat touches (map included). */
var SCREEN_DEPTH = { 'screen-cover': 0, 'screen-main': 1, 'screen-editor': 2, 'screen-plan': 2, 'screen-reading': 2 };
var PAGE_ORDER = ['entries', 'calendar', 'reflect', 'expedition', 'profile'];
var navTimer = null, leavingScreen = null, lastScreenNavAt = 0;
function reducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
function animateIn(el, cls, ms) {
  if (!el || reducedMotion()) return;
  el.classList.remove('seg-in', 'seg-fade', 'turn-next', 'turn-prev', 'nav-in');
  void el.offsetWidth; /* restart the animation cleanly */
  el.classList.add(cls);
  clearTimeout(el._animTimer);
  el._animTimer = setTimeout(function () { el.classList.remove(cls); }, ms || 300);
}
function showScreen(id) {
  if (id === currentScreen && $(id).classList.contains('active')) {
    syncBars(); updateFab(); return;
  }
  var from = currentScreen, dir = (SCREEN_DEPTH[id] >= SCREEN_DEPTH[from]) ? 'forward' : 'back';
  currentScreen = id;
  lastScreenNavAt = Date.now();
  /* Cancel any half-finished transition instantly. */
  clearTimeout(navTimer);
  if (leavingScreen) { leavingScreen.classList.remove('leaving'); leavingScreen = null; }
  var outgoing = $(from), incoming = $(id);
  if (document.activeElement && outgoing && outgoing.contains(document.activeElement)) {
    document.activeElement.blur(); /* keyboard down with the old screen */
  }
  ['screen-cover', 'screen-main', 'screen-editor', 'screen-plan', 'screen-reading'].forEach(function (s) {
    if (s !== from && s !== id) $(s).classList.remove('active', 'leaving', 'nav-in');
  });
  incoming.dataset.nav = dir;
  incoming.classList.add('active');
  if (outgoing && outgoing !== incoming && !reducedMotion()) {
    outgoing.dataset.nav = dir;
    outgoing.classList.remove('active', 'nav-in');
    outgoing.classList.add('leaving');
    leavingScreen = outgoing;
    animateIn(incoming, 'nav-in', 320);
    navTimer = setTimeout(function () {
      outgoing.classList.remove('leaving');
      if (leavingScreen === outgoing) leavingScreen = null;
    }, 300);
  } else {
    if (outgoing) outgoing.classList.remove('active', 'leaving', 'nav-in');
    animateIn(incoming, 'nav-in', 320);
  }
  syncBars();
  updateFab();
}
function showPage(page) {
  var prevPage = currentPage;
  currentPage = page;
  document.querySelectorAll('.page').forEach(function (p) {
    p.classList.toggle('active', p.id === 'page-' + page);
  });
  document.querySelectorAll('.tab').forEach(function (t) {
    t.classList.toggle('active', t.dataset.page === page);
  });
  /* Slide in the direction of travel along the tab bar; skip when
     this call rides on a screen transition (e.g. closing the
     editor) so the two animations don't compound. */
  if (prevPage !== page && Date.now() - lastScreenNavAt > 60) {
    var el = $('page-' + page);
    el.dataset.nav = PAGE_ORDER.indexOf(page) > PAGE_ORDER.indexOf(prevPage) ? 'right' : 'left';
    /* The World Map page fades only: transforming the Leaflet
       container's ancestor can offset its touch coordinates. */
    if (page === 'expedition' && expView === 'map') animateIn(el, 'seg-fade', 300);
    else animateIn(el, 'nav-in', 300);
  }
  if (page === 'entries') renderEntries();
  if (page === 'calendar') renderCalendar();
  if (page === 'reflect') renderReflect();
  if (page === 'expedition') renderExpedition();
  if (page === 'profile') renderProfile();
  updateFab();
}
function updateFab() {
  $('fab-new').hidden = !($('screen-main').classList.contains('active') && currentPage === 'entries');
}
window.handleBack = function () {
  if ($('modal-root').innerHTML) { closeModal(null); return true; }
  if ($('screen-reading').classList.contains('active')) { exitReading(); return true; }
  if ($('screen-plan').classList.contains('active')) { closePlan(); return true; }
  if ($('screen-editor').classList.contains('active')) { closeEditor(); return true; }
  if ($('screen-main').classList.contains('active')) { renderCover(); showScreen('screen-cover'); return true; }
  return false;
};

/* ---------------- page passwords ----------------
   Salted SHA-256 via crypto.subtle when available; if the WebView
   lacks it (non-secure context), a simple iterated FNV-1a style hash
   is used instead. Either way only salt + hash are stored, never the
   password itself. */
function makeSalt() {
  var s = '';
  var chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  if (window.crypto && crypto.getRandomValues) {
    var buf = new Uint8Array(16);
    crypto.getRandomValues(buf);
    buf.forEach(function (b) { s += chars[b % chars.length]; });
  } else {
    for (var i = 0; i < 16; i++) s += chars[Math.floor(Math.random() * chars.length)];
  }
  return s;
}
function hashPassword(password, salt) {
  var material = salt + '::' + password;
  if (window.crypto && crypto.subtle && crypto.subtle.digest && window.TextEncoder) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(material)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    }).catch(function () { return simpleHash(material); });
  }
  return Promise.resolve(simpleHash(material));
}
function simpleHash(str) {
  var h1 = 0x811c9dc5, h2 = 0x01000193;
  for (var round = 0; round < 64; round++) {
    for (var i = 0; i < str.length; i++) {
      h1 ^= str.charCodeAt(i);
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (h1 & 0xff), 0x85ebca6b) >>> 0;
    }
  }
  return 'fnv' + h1.toString(16) + h2.toString(16);
}
function verifyPassword(entry, password) {
  if (!entry.passHash || !entry.salt) return Promise.resolve(false);
  return hashPassword(password, entry.salt).then(function (h) { return h === entry.passHash; });
}
/* Entries unlocked during this session (id -> true). A sealed page
   asks for its password again on every fresh open after relaunch. */
var sessionUnlocked = {};
function promptPassword(title, text) {
  return showModal({
    title: title, text: text,
    input: { type: 'password', placeholder: 'Password' },
    buttons: [
      { label: 'Unlock', value: 'ok', kind: 'primary' },
      { label: 'Not now', value: 'cancel' }
    ]
  }).then(function (r) {
    if (!r || r.value !== 'ok') return null;
    return r.input;
  });
}
function unlockEntry(entry) {
  if (!entry.locked || sessionUnlocked[entry.id]) return Promise.resolve(true);
  return promptPassword('Sealed page', 'This page is sealed with a password. Enter it to open the page.')
    .then(function (pw) {
      if (pw == null) return false;
      return verifyPassword(entry, pw).then(function (ok) {
        if (ok) sessionUnlocked[entry.id] = true;
        else toast('That password does not fit the seal');
        return ok;
      });
    });
}

/* ---------------- cover ---------------- */
var CREST_SRC = { moon: 'img/crest.webp', phoenix: 'img/crest-phoenix.webp', owl: 'img/crest-owl.webp' };
function crestHTML(small) {
  var src = CREST_SRC[settings.crest] || CREST_SRC.moon;
  if (small && settings.crest === 'moon') src = 'img/crest-small.webp';
  return '<img class="' + (small ? 'profile-crest' : 'cover-crest') + '" src="' + src + '" alt="">';
}
function syncTopCrest() {
  var el = $('top-crest');
  if (el) el.src = settings.crest === 'moon' ? 'img/crest-small.webp' : (CREST_SRC[settings.crest] || CREST_SRC.moon);
}
function relativeAgo(entryDate) {
  var then = parseISO(entryDate), now = new Date();
  var months = (now.getFullYear() - then.getFullYear()) * 12 + (now.getMonth() - then.getMonth());
  if (months >= 12 && months % 12 === 0) {
    var y = months / 12;
    return y + (y === 1 ? ' year' : ' years') + ' ago today';
  }
  if (months >= 1) return months + (months === 1 ? ' month' : ' months') + ' ago today';
  return 'Earlier today in your story';
}
function anniversaryEntry() {
  var today = todayISO();
  var md = today.slice(5);
  var matches = liveEntries().filter(function (e) {
    return e.date < today && e.date.slice(5) === md;
  }).sort(function (a, b) { return b.date.localeCompare(a.date); });
  return matches[0] || null;
}
function renderCover() {
  var streak = streakEndingAt(new Date());
  var sp = $('cover-streak');
  if (streak > 0) {
    sp.hidden = false;
    sp.innerHTML = icon('flame', 'ic') + '<span>' + streak + '-day writing streak</span>';
  } else { sp.hidden = true; sp.innerHTML = ''; }
  $('cover-crest').innerHTML = crestHTML(false);
  var title = $('cover-title');
  title.className = 'cover-title name-' + settings.nameStyle;
  $('cover-motto').textContent = settings.motto || '';
  $('cover-quote').textContent = '“' + QUOTES[daySeed(new Date()) % QUOTES.length] + '”';
  var ann = anniversaryEntry();
  var btn = $('cover-anniversary');
  if (ann) {
    btn.hidden = false;
    btn.textContent = relativeAgo(ann.date) + ' you wrote a page — tap to revisit' +
      (ann.locked ? ' (sealed)' : '');
    btn.onclick = function (ev) {
      ev.stopPropagation();
      showScreen('screen-main');
      showPage('entries');
      openEntry(ann.id);
    };
  } else {
    btn.hidden = true;
    btn.onclick = null;
  }
}
function openDiary() {
  showScreen('screen-main');
  showPage('entries');
}

/* ---------------- entries: list, filters, gallery ---------------- */
function liveEntries() { return entries.filter(function (e) { return !e.burnedAt; }); }
function sortedEntries(list) {
  return (list || liveEntries()).slice().sort(function (a, b) {
    return b.date.localeCompare(a.date) || (b.updated || 0) - (a.updated || 0);
  });
}
function chapterNumber(monthKey) {
  var keys = liveEntries().map(function (e) { return e.date.slice(0, 7); }).sort();
  var first = keys.length ? keys[0] : todayISO().slice(0, 7);
  var a = first.split('-'), b = monthKey.split('-');
  var n = (+b[0] - +a[0]) * 12 + (+b[1] - +a[1]) + 1;
  return CHAPTER_WORDS[n - 1] || String(n);
}
var filters = { moods: {}, photos: false, tagged: false };
var entriesView = 'pages';

function renderFilterChips() {
  var html = MOODS.map(function (m) {
    return '<button class="chip chip-mood' + (filters.moods[m] ? ' on' : '') + '" data-filter-mood="' + m + '" aria-label="Filter ' + moodLabel(m) + '" title="' + moodLabel(m) + '">' + moodIcon(m) + '</button>';
  }).join('');
  html += '<button class="chip' + (filters.photos ? ' on' : '') + '" data-filter="photos">' + icon('camera','ic-sm') + ' Photos</button>';
  html += '<button class="chip' + (filters.tagged ? ' on' : '') + '" data-filter="tagged"># Tagged</button>';
  var box = $('filter-chips');
  box.innerHTML = html;
  box.querySelectorAll('[data-filter-mood]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var m = btn.dataset.filterMood;
      filters.moods[m] = !filters.moods[m];
      renderEntries();
    });
  });
  box.querySelectorAll('[data-filter]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      filters[btn.dataset.filter] = !filters[btn.dataset.filter];
      renderEntries();
    });
  });
}
function filteredEntries() {
  var q = $('search').value.trim().toLowerCase().replace(/^#/, '');
  var activeMoods = MOODS.filter(function (m) { return filters.moods[m]; });
  return sortedEntries().filter(function (e) {
    if (activeMoods.length && activeMoods.indexOf(e.mood) === -1) return false;
    if (filters.photos && (e.locked || !e.photos.length)) return false;
    if (filters.tagged && (e.locked || !e.tags.length)) return false;
    if (q) {
      if (e.locked) return false; /* sealed pages never leak into search */
      var hay = ((e.title || '') + ' ' + (e.body || '') + ' ' + (e.location || '') + ' ' +
        e.tags.join(' ') + ' ' + e.photos.map(function (p) { return p.caption; }).join(' ')).toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });
}
function entryCard(e) {
  var today = e.date === todayISO();
  if (e.locked) {
    return '<article class="entry-card sealed-card' + (today ? ' today' : '') + '" data-open="' + e.id + '" tabindex="0">' +
      '<span class="entry-main">' +
        '<span class="entry-date">' + esc(longDate(e.date)) + '</span>' +
        '<span class="entry-title">Sealed page</span>' +
        '<span class="entry-preview">Sealed with a password. Tap to unlock.</span>' +
      '</span>' +
      '<span class="mood-stamp">' + icon('lock') + '</span>' +
      '<span class="entry-chev">›</span></article>';
  }
  var title = e.title && e.title.trim() ? e.title : 'Untitled page';
  var preview = (e.body || '').trim().replace(/\s+/g, ' ');
  var thumbs = e.photos.length ? photoFrameHTML(e.photos, { compact: true }) : '';
  var tags = e.tags.length
    ? '<span class="tag-row">' + e.tags.map(function (t) {
        return '<button class="tag-chip" data-tag="' + esc(t) + '">#' + esc(t) + '</button>';
      }).join('') + '</span>'
    : '';
  return '<article class="entry-card' + (today ? ' today' : '') + '" data-open="' + e.id + '" tabindex="0">' +
    '<span class="entry-main">' +
      '<span class="entry-date">' + esc(longDate(e.date)) + (e.bookmark ? ' ' + icon('bookmark','ic-sm bookmark-ic') : '') + '</span>' +
      '<span class="entry-title">' + esc(title) + '</span>' +
      '<span class="entry-preview">' + esc(preview || 'A quiet page…') + '</span>' +
      (e.location ? '<span class="entry-location">' + icon('pin','ic-sm') + ' ' + esc(e.location) + '</span>' : '') +
      (e.voiceNotes.length ? '<span class="entry-location">' + icon('mic','ic-sm') + ' ' +
        e.voiceNotes.length + (e.voiceNotes.length === 1 ? ' voice note' : ' voice notes') + '</span>' : '') +
      tags + thumbs +
    '</span>' +
    '<span class="mood-stamp' + (MOODS.indexOf(e.mood) % 2 ? ' gold' : '') + '">' + moodIcon(e.mood) + '</span>' +
    '<span class="entry-chev">›</span></article>';
}
function wireCards(container) {
  container.querySelectorAll('[data-open]').forEach(function (card) {
    card.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-tag]')) return;
      openEntry(card.dataset.open);
    });
  });
  container.querySelectorAll('[data-tag]').forEach(function (btn) {
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      $('search').value = btn.dataset.tag;
      showPage('entries');
    });
  });
}
function renderEntries() {
  renderFilterChips();
  $('view-pages').classList.toggle('active', entriesView === 'pages');
  $('view-gallery').classList.toggle('active', entriesView === 'gallery');
  var listBox = $('entries-list');
  var galleryBox = $('gallery-grid');
  if (entriesView === 'gallery') {
    listBox.hidden = true;
    galleryBox.hidden = false;
    renderGallery(galleryBox);
    return;
  }
  galleryBox.hidden = true;
  listBox.hidden = false;
  var list = filteredEntries();
  var anyFilter = $('search').value.trim() || filters.photos || filters.tagged ||
    MOODS.some(function (m) { return filters.moods[m]; });
  if (!list.length) {
    listBox.innerHTML = '<div class="empty"><img src="img/sprig.webp" alt="">' +
      (anyFilter
        ? '<h3>No page matches that</h3><p>Try another word, or loosen the filters above.</p>'
        : '<h3>Your diary awaits, ' + esc(ownerName()) + '</h3><p>Every great journal begins with a single honest page. Ink your first one.</p>' +
          '<button class="btn-wide" id="empty-first">Write your first page</button>') +
      '</div>';
    var first = $('empty-first');
    if (first) first.addEventListener('click', function () { openEditor(null); });
    return;
  }
  var html = '', lastMonth = '';
  list.forEach(function (e) {
    var mk = e.date.slice(0, 7);
    if (mk !== lastMonth) {
      lastMonth = mk;
      var d = parseISO(e.date);
      html += '<div class="chapter"><div class="chapter-month">' + MONTHS[d.getMonth()] +
        ' <small>' + d.getFullYear() + '</small></div>' +
        '<div class="chapter-sub">CHAPTER ' + chapterNumber(mk).toUpperCase() + ' • ' + season(d.getMonth()) + '</div>' +
        '<div class="cover-rule"><span></span><i>✦</i><span></span></div></div>';
    }
    html += entryCard(e);
  });
  listBox.innerHTML = html;
  wireCards(listBox);
}
function renderGallery(box) {
  var cells = [];
  sortedEntries().forEach(function (e) {
    if (e.locked) return; /* sealed photos stay out of the gallery */
    e.photos.forEach(function (p) {
      cells.push({ entry: e, photo: p });
    });
  });
  if (!cells.length) {
    box.innerHTML = '<div class="empty"><img src="img/sprig.webp" alt="">' +
      '<h3>No photographs yet</h3><p>Attach a photo to a page and it will be kept here like a pressed flower.</p></div>';
    return;
  }
  box.innerHTML = '<div class="gallery-grid">' + cells.map(function (c, i) {
    return '<button class="gallery-cell" data-gallery="' + i + '">' +
      '<img src="' + esc(c.photo.src) + '" alt="">' +
      '<span class="gallery-cap">' + esc(c.photo.caption || '') +
      '<span class="g-date">' + esc(shortDate(c.entry.date)) + '</span></span></button>';
  }).join('') + '</div>';
  box.querySelectorAll('[data-gallery]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      openEntry(cells[+btn.dataset.gallery].entry.id);
    });
  });
}
function openEntry(id) {
  var e = entries.find(function (x) { return x.id === id; });
  if (!e) return;
  unlockEntry(e).then(function (ok) {
    if (ok) openEditor(e.id);
  });
}

/* ---------------- photos ----------------
   Downscale to max 900px on the long edge before storing, so
   localStorage stays sane. Resolves to a JPEG data URL or null. */
function downscalePhoto(file) {
  return new Promise(function (resolve) {
    if (!file) { resolve(null); return; }
    var done = false;
    function finish(v) { if (!done) { done = true; resolve(v); } }
    setTimeout(function () { finish(null); }, 20000);
    var reader = new FileReader();
    reader.onerror = function () { finish(null); };
    reader.onload = function () {
      var img = new Image();
      img.onerror = function () { finish(null); };
      img.onload = function () {
        try {
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          var max = 1400;
          var scale = Math.min(1, max / Math.max(w, h));
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#f7ecd4';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          finish(canvas.toDataURL('image/jpeg', 0.8));
        } catch (e) { finish(null); }
      };
      img.src = reader.result;
    };
    try { reader.readAsDataURL(file); } catch (e) { finish(null); }
  });
}
function addPhotosTo(list, files, onDone) {
  /* Copy the FileList FIRST: it is live, and clearing the input's
     value empties it — that was why uploads silently did nothing. */
  var chosen = Array.prototype.slice.call(files || []);
  if (!chosen.length) { onDone(); return; }
  var room = MAX_PHOTOS - list.length;
  if (room <= 0) { toast('A page holds at most ' + MAX_PHOTOS + ' photos'); onDone(); return; }
  if (chosen.length > room) toast('Only the first ' + room + ' photo(s) fit on this page');
  chosen = chosen.slice(0, room);
  toast(chosen.length === 1 ? 'Adding your photo…' : 'Adding ' + chosen.length + ' photos…');
  var added = 0, failed = 0;
  var chain = Promise.resolve();
  chosen.forEach(function (file) {
    chain = chain.then(function () {
      return downscalePhoto(file).then(function (src) {
        if (src) { list.push({ src: src, caption: '' }); added++; }
        else failed++;
      });
    });
  });
  chain.then(function () {
    if (added && !failed) toast(added === 1 ? 'Photo added' : added + ' photos added');
    else if (added && failed) toast(added + ' added, ' + failed + ' could not be read');
    else toast('That photo could not be read — try a JPG or PNG from your gallery');
    onDone();
  });
}
/* Framed collage for an entry's photos. Layout adapts to count:
   1 full, 2 side by side, 3 = 1 large + 2 stacked, 4 = 2x2,
   5+ = grid of 4 with a +N veil on the last cell. */
function photoFrameHTML(photos, opts) {
  opts = opts || {};
  var n = photos.length;
  if (!n) return '';
  var shown = photos.slice(0, n > 4 ? 4 : n);
  var cells = shown.map(function (p, i) {
    var veil = (n > 4 && i === 3)
      ? '<span class="frame-more">+' + (n - 4) + ' more</span>' : '';
    var cap = (!opts.compact && p.caption)
      ? '<span class="frame-cap">' + esc(p.caption) + '</span>' : '';
    return '<span class="frame-cell" data-frame-photo="' + i + '">' +
      '<img src="' + esc(p.src) + '" alt="">' + veil + cap + '</span>';
  }).join('');
  return '<span class="photo-frame frame-' + Math.min(n, 5) +
    (opts.compact ? ' frame-compact' : '') + '">' + cells + '</span>';
}
function wirePhotoFrame(container, photos) {
  if (!container) return;
  container.querySelectorAll('[data-frame-photo]').forEach(function (cell) {
    cell.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openPhotoViewer(photos, +cell.dataset.framePhoto);
    });
  });
}
/* Full-screen photo viewer with captions and prev/next. */
function openPhotoViewer(photos, index) {
  var old = document.getElementById('photo-viewer');
  if (old) old.remove();
  var i = Math.max(0, Math.min(index || 0, photos.length - 1));
  var box = document.createElement('div');
  box.id = 'photo-viewer';
  box.className = 'photo-viewer';
  function draw() {
    var p = photos[i];
    box.innerHTML =
      '<button class="viewer-close" aria-label="Close photo">' + icon('x') + '</button>' +
      '<figure class="viewer-figure"><img src="' + esc(p.src) + '" alt="">' +
      (p.caption ? '<figcaption>' + esc(p.caption) + '</figcaption>' : '') + '</figure>' +
      (photos.length > 1
        ? '<div class="viewer-nav"><button class="viewer-prev" aria-label="Previous photo">‹</button>' +
          '<span class="viewer-count">' + (i + 1) + ' of ' + photos.length + '</span>' +
          '<button class="viewer-next" aria-label="Next photo">›</button></div>'
        : '');
    box.querySelector('.viewer-close').addEventListener('click', close);
    var prev = box.querySelector('.viewer-prev');
    var next = box.querySelector('.viewer-next');
    if (prev) prev.addEventListener('click', function (ev) {
      ev.stopPropagation(); i = (i - 1 + photos.length) % photos.length; draw();
    });
    if (next) next.addEventListener('click', function (ev) {
      ev.stopPropagation(); i = (i + 1) % photos.length; draw();
    });
  }
  function close() { box.remove(); }
  box.addEventListener('click', function (ev) { if (ev.target === box) close(); });
  draw();
  document.body.appendChild(box);
}
function photoGridHTML(photos, kind) {
  return photos.map(function (p, i) {
    return '<div class="photo-cell">' +
      '<span class="photo-cell-frame" data-frame-photo="' + i + '">' +
      '<img src="' + esc(p.src) + '" alt=""></span>' +
      '<input type="text" placeholder="Caption…" value="' + esc(p.caption) + '" ' +
        'data-caption="' + kind + ':' + i + '" autocomplete="off">' +
      '<button class="photo-remove" data-remove-photo="' + kind + ':' + i + '">Remove photo</button>' +
      '</div>';
  }).join('');
}


/* ---------------- voice notes ----------------
   Recorded with getUserMedia + MediaRecorder, stored on the entry
   as {src: audio data URL, duration: seconds, created: timestamp} —
   the same pattern as photos, so backup/restore carries them and
   sealed pages keep them hidden until unlocked. */
function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  var m = Math.floor(sec / 60), s = sec % 60;
  return m + ':' + pad(s);
}
function voiceWhen(ts) {
  if (!ts) return '';
  var d = new Date(ts);
  var h = d.getHours(), ampm = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3) + ' · ' +
    h + ':' + pad(d.getMinutes()) + ' ' + ampm;
}
function voiceNotesHTML(notes, editable) {
  return notes.map(function (v, i) {
    return '<div class="voice-note" data-voice-note="' + i + '">' +
      '<button type="button" class="voice-play" data-voice-play="' + i + '" ' +
        'aria-label="Play voice note ' + (i + 1) + '">' + icon('play') + '</button>' +
      '<div class="voice-main">' +
        '<div class="voice-title">Voice note ' + (i + 1) +
          (v.created ? ' <span class="voice-when">' + esc(voiceWhen(v.created)) + '</span>' : '') +
        '</div>' +
        '<div class="voice-track"><span class="voice-progress"></span></div>' +
        '<div class="voice-time"><span data-voice-elapsed>0:00</span> / ' +
          fmtDuration(v.duration) + '</div>' +
      '</div>' +
      (editable
        ? '<button type="button" class="voice-remove" data-remove-voice="' + i + '" ' +
            'aria-label="Remove voice note ' + (i + 1) + '">' + icon('trash','ic-sm') +
            '<span>Remove</span></button>'
        : '') +
      '<audio class="voice-audio" preload="auto" src="' + esc(v.src) + '"></audio>' +
      '</div>';
  }).join('');
}
function stopAllVoicePlayback() {
  document.querySelectorAll('audio.voice-audio').forEach(function (a) {
    if (!a.paused) a.pause();
  });
}
/* Wire play/pause + progress for every voice note inside container. */
function wireVoiceNotes(container) {
  if (!container) return;
  container.querySelectorAll('[data-voice-note]').forEach(function (row) {
    var btn = row.querySelector('[data-voice-play]');
    var audio = row.querySelector('audio.voice-audio');
    var elapsed = row.querySelector('[data-voice-elapsed]');
    var progress = row.querySelector('.voice-progress');
    if (!btn || !audio) return;
    function draw() {
      var playing = !audio.paused && !audio.ended;
      btn.innerHTML = icon(playing ? 'pause' : 'play');
      btn.setAttribute('aria-label', (playing ? 'Pause' : 'Play') + ' voice note');
      row.classList.toggle('playing', playing);
      if (elapsed) elapsed.textContent = fmtDuration(audio.currentTime || 0);
      if (progress) {
        var total = audio.duration && isFinite(audio.duration) ? audio.duration : 0;
        progress.style.width = total ? Math.min(100, audio.currentTime / total * 100) + '%' : '0%';
      }
    }
    var playAttempted = false;
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (audio.paused || audio.ended) {
        playAttempted = true;
        stopAllVoicePlayback();
        if (audio.ended) audio.currentTime = 0;
        var p = audio.play();
        if (p && p.catch) p.catch(function () { toast('That voice note could not be played'); draw(); });
      } else {
        audio.pause();
      }
      draw();
    });
    audio.addEventListener('error', function () {
      if (playAttempted) { playAttempted = false; toast('That voice note could not be played'); }
      draw();
    });
    audio.addEventListener('play', draw);
    audio.addEventListener('pause', draw);
    audio.addEventListener('ended', draw);
    audio.addEventListener('timeupdate', draw);
    draw();
  });
}

/* Recording state. One recording at a time, in the entry editor. */
var voiceRec = null; /* {recorder, stream, chunks, startedAt, timer} */
var voiceStarting = false; /* mic opening; blocks double-tap duplicate recorders */
var voiceSaving = false; /* stop -> data URL conversion; blocks leaving mid-attach */
function isRecordingVoice() { return !!voiceRec; }
function isVoiceBusy() { return voiceStarting || voiceSaving; }
function recordingElapsed() {
  return voiceRec ? (Date.now() - voiceRec.startedAt) / 1000 : 0;
}
function updateRecordingUI() {
  var label = fmtDuration(recordingElapsed());
  document.querySelectorAll('[data-voice-rec-time]').forEach(function (el) {
    el.textContent = label;
  });
  var barBtn = $('btn-voice-record');
  if (barBtn) {
    barBtn.classList.toggle('recording', isRecordingVoice());
    barBtn.innerHTML = icon(isRecordingVoice() ? 'stop' : 'mic');
    barBtn.setAttribute('aria-label', isRecordingVoice()
      ? 'Stop recording voice note' : 'Record a voice note');
  }
}
function renderEditorVoice() {
  var box = $('editor-voice');
  if (!box || !ed) return;
  var html = '<div class="voice-head"><span class="voice-head-title">' +
    icon('mic','ic-sm') + ' Voice notes</span>' +
    (voiceStarting
      ? '<button type="button" class="voice-record-btn" disabled>' +
          icon('mic','ic-sm') + ' Opening microphone…</button>'
      : isRecordingVoice()
      ? '<button type="button" class="voice-record-btn recording" data-voice-toggle>' +
          icon('stop','ic-sm') + ' Stop · <span data-voice-rec-time>' +
          fmtDuration(recordingElapsed()) + '</span></button>'
      : '<button type="button" class="voice-record-btn" data-voice-toggle>' +
          icon('mic','ic-sm') + ' Record</button>') +
    '</div>';
  if (isRecordingVoice()) {
    html += '<div class="voice-recording"><span class="voice-rec-dot"></span>' +
      'Recording… <span data-voice-rec-time>' + fmtDuration(recordingElapsed()) + '</span>' +
      '<span class="voice-rec-hint">Tap Stop to attach it to this page</span></div>';
  }
  if (ed.voiceNotes.length) html += voiceNotesHTML(ed.voiceNotes, true);
  else if (!isRecordingVoice()) {
    html += '<p class="voice-empty">Attach your voice to this page, like a photo. ' +
      'Tap Record, speak, then Stop.</p>';
  }
  box.innerHTML = html;
  var toggle = box.querySelector('[data-voice-toggle]');
  if (toggle) toggle.addEventListener('click', toggleVoiceRecording);
  wireVoiceNotes(box);
  box.querySelectorAll('[data-remove-voice]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      stopAllVoicePlayback();
      ed.voiceNotes.splice(+btn.dataset.removeVoice, 1);
      renderEditorVoice();
      queueSave();
      toast('Voice note removed');
    });
  });
  updateRecordingUI();
}
function toggleVoiceRecording() {
  if (isRecordingVoice()) stopVoiceRecording();
  else startVoiceRecording();
}
function startVoiceRecording() {
  if (!ed || voiceStarting || voiceSaving) return;
  if (ed.voiceNotes.length >= MAX_VOICE_NOTES) {
    toast('A page holds at most ' + MAX_VOICE_NOTES + ' voice notes');
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined') {
    toast('Voice recording is not available in this app version — update Inkbound, then try again');
    return;
  }
  stopAllVoicePlayback();
  voiceStarting = true;
  renderEditorVoice();
  navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true }
  }).then(function (stream) {
    var mime = '';
    var candidates = ['audio/webm;codecs=opus', 'audio/webm',
      'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
    for (var i = 0; i < candidates.length; i++) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(candidates[i])) {
        mime = candidates[i]; break;
      }
    }
    var recorder;
    try {
      recorder = new MediaRecorder(stream,
        mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : { audioBitsPerSecond: 32000 });
    } catch (e) {
      try { recorder = new MediaRecorder(stream); }
      catch (e2) {
        voiceStarting = false;
        stream.getTracks().forEach(function (t) { t.stop(); });
        toast('Voice recording could not start on this phone');
        renderEditorVoice();
        return;
      }
    }
    var rec = {
      recorder: recorder, stream: stream, chunks: [],
      startedAt: Date.now(), timer: null
    };
    voiceRec = rec;
    recorder.ondataavailable = function (ev) {
      if (ev.data && ev.data.size) rec.chunks.push(ev.data);
    };
    recorder.onerror = function () {
      toast('Recording stopped with an error — that note was not saved');
      finishVoiceRecording(false);
    };
    recorder.onstop = function () { finishVoiceRecording(true); };
    try {
      recorder.start(250);
    } catch (e) {
      voiceRec = null;
      voiceStarting = false;
      stream.getTracks().forEach(function (t) { t.stop(); });
      toast('Voice recording could not start on this phone');
      renderEditorVoice();
      return;
    }
    rec.timer = setInterval(function () {
      updateRecordingUI();
      if (recordingElapsed() >= MAX_VOICE_SECONDS) {
        toast('Voice note reached 5 minutes — saved to this page');
        stopVoiceRecording();
      }
    }, 250);
    voiceStarting = false;
    renderEditorVoice();
    var box = $('editor-voice');
    if (box) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }).catch(function (err) {
    voiceStarting = false;
    renderEditorVoice();
    var name = err && err.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      toast('Microphone permission denied — allow Microphone for Inkbound in ' +
        'Android Settings, then tap Record again');
    } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
      toast('No microphone was found on this phone');
    } else {
      toast('Microphone could not be opened — close other recording apps and try again');
    }
  });
}
function stopVoiceRecording() {
  if (!voiceRec) return;
  try {
    if (voiceRec.recorder.state !== 'inactive') voiceRec.recorder.stop();
    else finishVoiceRecording(true);
  } catch (e) {
    finishVoiceRecording(false);
  }
}
function finishVoiceRecording(keep) {
  var rec = voiceRec;
  if (!rec) return;
  voiceRec = null;
  if (rec.timer) clearInterval(rec.timer);
  rec.stream.getTracks().forEach(function (t) { t.stop(); });
  var duration = Math.max(0, (Date.now() - rec.startedAt) / 1000);
  updateRecordingUI();
  if (!keep || !ed) { renderEditorVoice(); return; }
  if (duration < 0.5 || !rec.chunks.length) {
    toast('That recording was too short — nothing was attached');
    renderEditorVoice();
    return;
  }
  var type = (rec.recorder && rec.recorder.mimeType) ||
    (rec.chunks[0] && rec.chunks[0].type) || 'audio/webm';
  var blob = new Blob(rec.chunks, { type: type });
  var targetEd = ed;
  voiceSaving = true;
  var reader = new FileReader();
  reader.onerror = function () {
    voiceSaving = false;
    toast('That voice note could not be saved');
    renderEditorVoice();
  };
  reader.onload = function () {
    voiceSaving = false;
    if (!targetEd) return;
    targetEd.voiceNotes.push({
      src: String(reader.result || ''),
      duration: Math.round(duration * 10) / 10,
      created: Date.now()
    });
    if (ed === targetEd) { renderEditorVoice(); queueSave(); }
    toast('Voice note attached to this page');
  };
  try { reader.readAsDataURL(blob); }
  catch (e) {
    voiceSaving = false;
    toast('That voice note could not be saved');
    renderEditorVoice();
  }
}
window.onMicPermissionDenied = function (msg) {
  toast(msg || 'Microphone permission denied — allow Microphone for Inkbound in Android Settings, then tap Record again');
};

/* ---------------- location (bridge or browser) ---------------- */
var pendingLocation = null; /* {resolve} while waiting on native */
function requestCoords() {
  return new Promise(function (resolve, reject) {
    var n = native();
    if (n && n.requestLocation) {
      pendingLocation = { resolve: resolve, reject: reject };
      try { n.requestLocation(); } catch (e) { pendingLocation = null; reject(e); }
      setTimeout(function () {
        if (pendingLocation) { pendingLocation = null; reject(new Error('Location timed out')); }
      }, 20000);
      return;
    }
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        function (pos) { resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }); },
        function (err) { reject(err); },
        { timeout: 15000 }
      );
      return;
    }
    reject(new Error('No location available'));
  });
}
window.onNativeLocation = function (lat, lng) {
  if (pendingLocation) {
    var p = pendingLocation;
    pendingLocation = null;
    p.resolve({ lat: +lat, lng: +lng });
  }
};
window.onLocationError = function (msg) {
  if (pendingLocation) {
    var p = pendingLocation;
    pendingLocation = null;
    p.reject(new Error(msg || 'Location unavailable'));
  }
};

/* ---------------- entry editor ---------------- */
var ed = null; /* {id,date,mood,photos,voiceNotes,bookmark,locked,passHash,salt} */
var saveTimer = null;

function openEditor(id, dateISO, prefillTitle) {
  var e = id ? entries.find(function (x) { return x.id === id; }) : null;
  ed = {
    id: e ? e.id : null,
    date: e ? e.date : (dateISO || todayISO()),
    mood: e ? e.mood : '🌙',
    photos: e ? e.photos.map(function (p) { return { src: p.src, caption: p.caption }; }) : [],
    voiceNotes: e ? e.voiceNotes.map(function (v) {
      return { src: v.src, duration: v.duration, created: v.created };
    }) : [],
    bookmark: !!(e && e.bookmark),
    locked: !!(e && e.locked),
    passHash: e ? e.passHash : null,
    salt: e ? e.salt : null
  };
  var d = parseISO(ed.date);
  $('editor-weekday').textContent = WEEKDAYS[d.getDay()];
  $('editor-date').textContent = d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  $('editor-location').value = e ? e.location : '';
  $('editor-title').value = e ? e.title : (prefillTitle || '');
  $('editor-text').value = e ? e.body : '';
  $('editor-tags').value = e ? e.tags.join(', ') : '';
  $('btn-burn').style.visibility = e ? 'visible' : 'hidden';
  $('save-state').textContent = ed.locked ? 'Sealed page' : '';
  renderMoodPicker();
  renderEditorPhotos();
  renderEditorVoice();
  renderEditorChrome();
  updateWordCount();
  showScreen('screen-editor');
  $('editor-body').scrollTop = 0;
  if (prefillTitle) queueSave();
}
function renderEditorChrome() {
  $('btn-bookmark').classList.toggle('on', !!ed.bookmark);
  $('btn-lock').innerHTML = icon(ed.locked ? 'lock' : 'unlock');
  $('btn-lock').setAttribute('aria-label', ed.locked ? 'Remove page password' : 'Seal this page with a password');
}
function renderMoodPicker() {
  $('mood-picker').innerHTML = MOODS.map(function (m) {
    return '<button class="mood-pick' + (m === ed.mood ? ' selected' : '') + '" data-mood="' + m + '" aria-label="Mood ' + moodLabel(m) + '" title="' + moodLabel(m) + '">' + moodIcon(m) + '</button>';
  }).join('');
  $('mood-picker').querySelectorAll('[data-mood]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      ed.mood = btn.dataset.mood;
      renderMoodPicker();
      queueSave();
    });
  });
}
function renderEditorPhotos() {
  var box = $('editor-photos');
  box.innerHTML = (ed.photos.length > 1 ? photoFrameHTML(ed.photos, {}) : '') +
    photoGridHTML(ed.photos, 'entry');
  wirePhotoFrame(box, ed.photos);
  box.querySelectorAll('[data-caption]').forEach(function (input) {
    input.addEventListener('input', function () {
      var i = +input.dataset.caption.split(':')[1];
      if (ed.photos[i]) ed.photos[i].caption = input.value;
      queueSave();
    });
  });
  box.querySelectorAll('[data-remove-photo]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var i = +btn.dataset.removePhoto.split(':')[1];
      ed.photos.splice(i, 1);
      renderEditorPhotos();
      queueSave();
    });
  });
}
function parseTags(raw) {
  var seen = {}, out = [];
  String(raw || '').split(/[\s,]+/).forEach(function (t) {
    t = t.replace(/^#+/, '').trim().toLowerCase();
    if (t && !seen[t]) { seen[t] = true; out.push(t); }
  });
  return out;
}
function updateWordCount() {
  var n = wordCount($('editor-text').value);
  $('word-count').textContent = n + (n === 1 ? ' word' : ' words') + ' inked';
}
function editorHasContent() {
  return !!($('editor-title').value.trim() || $('editor-text').value.trim() ||
    ed.photos.length || ed.voiceNotes.length);
}
function queueSave() {
  if (!ed) return;
  $('save-state').textContent = 'Inking…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 450);
}
function flushSave() {
  clearTimeout(saveTimer);
  if (!ed) return;
  if (!ed.id && !editorHasContent()) {
    $('save-state').textContent = ed.locked ? 'Sealed page' : '';
    return;
  }
  var now = Date.now();
  if (!ed.id) {
    ed.id = uid();
    entries.push(normaliseEntry({ id: ed.id, date: ed.date, created: now, updated: now }));
    $('btn-burn').style.visibility = 'visible';
  }
  var e = entries.find(function (x) { return x.id === ed.id; });
  if (!e) return;
  e.title = $('editor-title').value;
  e.body = $('editor-text').value;
  e.location = $('editor-location').value.trim();
  e.tags = parseTags($('editor-tags').value);
  e.mood = ed.mood;
  e.photos = ed.photos.map(function (p) { return { src: p.src, caption: p.caption }; });
  e.voiceNotes = ed.voiceNotes.map(function (v) {
    return { src: v.src, duration: v.duration, created: v.created };
  });
  e.bookmark = ed.bookmark;
  e.locked = ed.locked;
  e.passHash = ed.passHash;
  e.salt = ed.salt;
  e.updated = now;
  if (save()) $('save-state').textContent = ed.locked ? 'Saved · sealed' : 'Saved';
}
function closeEditor() {
  if (isRecordingVoice()) {
    toast('Stop the voice recording first, then leave the page');
    return;
  }
  if (isVoiceBusy()) {
    toast('One moment — your voice note is being attached');
    return;
  }
  stopAllVoicePlayback();
  flushSave();
  if (ed && ed.id) {
    var e = entries.find(function (x) { return x.id === ed.id; });
    /* Drop a page that was opened but never written on. */
    if (e && !e.title.trim() && !e.body.trim() && !e.photos.length && !e.voiceNotes.length && !e.locked && !e.bookmark) {
      entries = entries.filter(function (x) { return x.id !== ed.id; });
      save();
    }
  }
  ed = null;
  showScreen('screen-main');
  showPage(currentPage === 'profile' || currentPage === 'expedition' ? 'entries' : currentPage);
}
function sealEntry() {
  if (isRecordingVoice()) {
    toast('Stop the voice recording first, then seal the page');
    return;
  }
  if (isVoiceBusy()) {
    toast('One moment — your voice note is being attached');
    return;
  }
  if (!editorHasContent()) { toast('Write something first, then seal it'); return; }
  stopAllVoicePlayback();
  flushSave();
  toast('Sealed — saved to your diary');
  ed = null;
  showScreen('screen-main');
  showPage('entries');
}
function burnEntry() {
  if (isRecordingVoice()) {
    toast('Stop the voice recording first');
    return;
  }
  if (isVoiceBusy()) {
    toast('One moment — your voice note is being attached');
    return;
  }
  if (!ed || !ed.id) { toast('Nothing to burn yet'); return; }
  confirmModal('Burn this page?',
    'The page moves to Burned Pages in your Profile, where it rests for 30 days before turning to ash. You can restore it until then.',
    'Burn page', true).then(function (yes) {
    if (!yes) return;
    var e = entries.find(function (x) { return x.id === ed.id; });
    if (e) {
      e.burnedAt = Date.now();
      e.updated = Date.now();
      save();
    }
    delete sessionUnlocked[ed.id];
    ed = null;
    toast('Page burned');
    showScreen('screen-main');
    showPage('entries');
  });
}
function toggleLock() {
  if (!ed) return;
  if (ed.locked) {
    showModal({
      title: 'Remove the seal?',
      text: 'Enter the page password to remove it. The page will open freely afterwards.',
      input: { type: 'password', placeholder: 'Current password' },
      buttons: [
        { label: 'Remove password', value: 'ok', kind: 'primary' },
        { label: 'Keep sealed', value: 'cancel' }
      ]
    }).then(function (r) {
      if (!r || r.value !== 'ok') return;
      var probe = { passHash: ed.passHash, salt: ed.salt };
      verifyPassword(probe, r.input).then(function (ok) {
        if (!ok) { toast('That password does not fit the seal'); return; }
        ed.locked = false;
        ed.passHash = null;
        ed.salt = null;
        renderEditorChrome();
        flushSave();
        toast('Seal removed — page opens freely');
      });
    });
    return;
  }
  showModal({
    title: 'Seal this page',
    text: 'Set a password for this page alone. You will be asked for it each time you open the page. There is no way to recover a forgotten page password — keep it somewhere safe.',
    input: { type: 'password', placeholder: 'New password' },
    buttons: [
      { label: 'Seal page', value: 'ok', kind: 'primary' },
      { label: 'Not now', value: 'cancel' }
    ]
  }).then(function (r) {
    if (!r || r.value !== 'ok') return;
    var pw = r.input;
    if (!pw || pw.length < 4) { toast('Use at least 4 characters'); return; }
    showModal({
      title: 'Once more',
      text: 'Repeat the password to be sure the seal is set right.',
      input: { type: 'password', placeholder: 'Repeat password' },
      buttons: [
        { label: 'Confirm seal', value: 'ok', kind: 'primary' },
        { label: 'Cancel', value: 'cancel' }
      ]
    }).then(function (r2) {
      if (!r2 || r2.value !== 'ok') return;
      if (r2.input !== pw) { toast('Passwords do not match — page left unsealed'); return; }
      ed.salt = makeSalt();
      hashPassword(pw, ed.salt).then(function (h) {
        ed.passHash = h;
        ed.locked = true;
        if (ed.id) sessionUnlocked[ed.id] = true;
        renderEditorChrome();
        flushSave();
        if (ed.id) sessionUnlocked[ed.id] = true;
        toast('Page sealed');
      });
    });
  });
}

/* Keep the floating mood/attach/seal bar above the keyboard. */
function trackKeyboard() {
  if (!window.visualViewport) return;
  var update = function () {
    var vv = window.visualViewport;
    var inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty('--kb', inset + 'px');
  };
  window.visualViewport.addEventListener('resize', update);
  window.visualViewport.addEventListener('scroll', update);
  update();
}

/* ---------------- calendar ---------------- */
var calCursor = startOfMonth(new Date());
var calSelected = todayISO();

function renderCalendar() {
  var year = calCursor.getFullYear(), month = calCursor.getMonth();
  $('cal-title').textContent = MONTHS[month] + ' ' + year;
  var firstDay = new Date(year, month, 1).getDay();
  var daysInMonth = new Date(year, month + 1, 0).getDate();
  var daysInPrev = new Date(year, month, 0).getDate();
  var byDate = {};
  liveEntries().forEach(function (e) {
    (byDate[e.date] = byDate[e.date] || []).push(e);
  });
  var today = todayISO();
  var html = '';
  for (var i = 0; i < 42; i++) {
    var dayNum, dateObj, other = false;
    if (i < firstDay) { dayNum = daysInPrev - firstDay + 1 + i; dateObj = new Date(year, month - 1, dayNum); other = true; }
    else if (i >= firstDay + daysInMonth) { dayNum = i - firstDay - daysInMonth + 1; dateObj = new Date(year, month + 1, dayNum); other = true; }
    else { dayNum = i - firstDay + 1; dateObj = new Date(year, month, dayNum); }
    var iso = isoDate(dateObj);
    var dayEntries = byDate[iso] || [];
    var stamp = '';
    if (dayEntries.length) {
      var open = dayEntries.filter(function (e) { return !e.locked; })[0];
      stamp = open ? open.mood : 'locked';
    }
    html += '<button class="cal-day-cell' + (other ? ' other' : '') +
      (iso === today ? ' today' : '') + (iso === calSelected ? ' selected' : '') +
      '" data-day="' + iso + '"><span>' + dayNum + '</span>' +
      '<span class="cal-stamp">' + (stamp === 'locked' ? icon('lock','ic-xs') : (stamp ? moodIcon(stamp,'ic-xs') : '')) + '</span></button>';
    if (i >= firstDay + daysInMonth && dateObj.getDay() === 6) break;
  }
  $('cal-grid').innerHTML = html;
  $('cal-grid').querySelectorAll('[data-day]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      calSelected = btn.dataset.day;
      var d = parseISO(calSelected);
      if (d.getMonth() !== month || d.getFullYear() !== year) calCursor = startOfMonth(d);
      renderCalendar();
    });
  });
  renderCalDay();
}
function renderCalDay() {
  var dayEntries = sortedEntries().filter(function (e) { return e.date === calSelected; });
  var html = '<h3>' + esc(longDate(calSelected)) + '</h3>';
  if (dayEntries.length) html += dayEntries.map(entryCard).join('');
  else html += '<p class="cal-empty">No page for this day yet.</p>';
  html += '<button id="cal-write" class="btn-wide">Write for this day</button>';
  $('cal-day').innerHTML = html;
  wireCards($('cal-day'));
  $('cal-write').addEventListener('click', function () { openEditor(null, calSelected); });
}

/* ---------------- reflect ---------------- */
function streakEndingAt(endDate) {
  var days = {};
  liveEntries().forEach(function (e) { days[e.date] = true; });
  var d = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  if (!days[isoDate(d)]) d.setDate(d.getDate() - 1);
  var n = 0;
  while (days[isoDate(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function longestStreakInYear(year) {
  var days = {};
  liveEntries().forEach(function (e) {
    if (parseISO(e.date).getFullYear() === year) days[e.date] = true;
  });
  var best = 0;
  Object.keys(days).forEach(function (iso) {
    var d = parseISO(iso);
    var prev = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
    if (days[isoDate(prev)]) return; /* only count from streak starts */
    var n = 0, cur = d;
    while (days[isoDate(cur)]) { n++; cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1); }
    if (n > best) best = n;
  });
  return best;
}
function renderReflect() {
  var live = liveEntries();
  $('stat-streak').textContent = streakEndingAt(new Date());
  $('stat-pages').textContent = live.length;
  $('stat-words').textContent = live.reduce(function (sum, e) {
    return sum + (e.locked ? 0 : wordCount(e.body));
  }, 0);

  var prompt = PROMPTS[daySeed(new Date()) % PROMPTS.length];
  $('daily-prompt').innerHTML = esc(prompt) + '<small>TAP TO BEGIN TODAY’S PAGE</small>';
  $('daily-prompt').onclick = function () { openEditor(null, todayISO(), prompt); };

  var today = new Date();
  var past = sortedEntries().filter(function (e) {
    var d = parseISO(e.date);
    return d.getDate() === today.getDate() && e.date !== todayISO();
  }).slice(0, 5);
  $('on-this-day').innerHTML = past.length
    ? past.map(entryCard).join('')
    : '<p class="cal-empty">Nothing from this date in past months yet — future you will thank present you for writing today.</p>';
  wireCards($('on-this-day'));

  /* Mood trends: last 12 weeks. */
  var cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 83);
  var counts = {};
  MOODS.forEach(function (m) { counts[m] = 0; });
  live.forEach(function (e) {
    if (!e.locked && parseISO(e.date) >= cutoff && counts[e.mood] != null) counts[e.mood]++;
  });
  var max = Math.max.apply(null, MOODS.map(function (m) { return counts[m]; }).concat([1]));
  $('mood-chart').innerHTML = MOODS.map(function (m) {
    var pct = Math.round(counts[m] / max * 100);
    return '<div class="mood-bar-row"><span class="mood-bar-glyph" title="' + moodLabel(m) + '">' + moodIcon(m) + '</span>' +
      '<span class="mood-bar-track"><span class="mood-bar-fill" style="display:block;width:' + pct + '%"></span></span>' +
      '<span class="mood-bar-count">' + counts[m] + '</span></div>';
  }).join('');

  renderYearReview(today.getFullYear());
}
function renderYearReview(year) {
  $('year-review-title').textContent = year + ' in Review';
  var inYear = liveEntries().filter(function (e) { return parseISO(e.date).getFullYear() === year; });
  var box = $('year-review');
  if (!inYear.length) {
    box.innerHTML = '<div class="review-card"><p class="cal-empty" style="margin:0">' +
      'No pages in ' + year + ' yet. The year is a blank chapter — write the first line.</p></div>';
    return;
  }
  var open = inYear.filter(function (e) { return !e.locked; });
  var words = open.reduce(function (s, e) { return s + wordCount(e.body); }, 0);
  var photos = open.reduce(function (s, e) { return s + e.photos.length; }, 0);
  var byMonth = {}, moodCounts = {}, tagCounts = {}, placeCounts = {};
  inYear.forEach(function (e) {
    var m = parseISO(e.date).getMonth();
    byMonth[m] = (byMonth[m] || 0) + 1;
  });
  open.forEach(function (e) {
    moodCounts[e.mood] = (moodCounts[e.mood] || 0) + 1;
    e.tags.forEach(function (t) { tagCounts[t] = (tagCounts[t] || 0) + 1; });
    if (e.location) placeCounts[e.location] = (placeCounts[e.location] || 0) + 1;
  });
  var busiest = Object.keys(byMonth).sort(function (a, b) { return byMonth[b] - byMonth[a]; })[0];
  var topTags = Object.keys(tagCounts).sort(function (a, b) { return tagCounts[b] - tagCounts[a]; }).slice(0, 5);
  var topPlaces = Object.keys(placeCounts).sort(function (a, b) { return placeCounts[b] - placeCounts[a]; }).slice(0, 3);
  var moodLine = MOODS.filter(function (m) { return moodCounts[m]; })
    .map(function (m) { return '<span class="mood-inline">' + moodIcon(m,'ic-sm') + ' ' + moodLabel(m) + ' × ' + moodCounts[m] + '</span>'; }).join(' &nbsp; ');
  box.innerHTML = '<div class="review-card">' +
    '<div class="review-grid">' +
      '<div class="review-item"><div class="review-num">' + inYear.length + '</div><div class="review-label">pages</div></div>' +
      '<div class="review-item"><div class="review-num">' + words + '</div><div class="review-label">words inked</div></div>' +
      '<div class="review-item"><div class="review-num">' + photos + '</div><div class="review-label">photographs</div></div>' +
      '<div class="review-item"><div class="review-num review-flame">' + icon('flame','ic-lg') + ' ' + longestStreakInYear(year) + '</div><div class="review-label">longest streak (days)</div></div>' +
    '</div>' +
    '<div class="review-line"><b>Busiest month:</b> ' + MONTHS[busiest] +
      ' (' + byMonth[busiest] + (byMonth[busiest] === 1 ? ' page' : ' pages') + ')</div>' +
    (moodLine ? '<div class="review-line"><b>Moods:</b> ' + moodLine + '</div>' : '') +
    (topTags.length ? '<div class="review-line"><b>Top tags:</b> ' +
      topTags.map(function (t) { return '#' + esc(t); }).join(' ') + '</div>' : '') +
    (topPlaces.length ? '<div class="review-line"><b>Places written from:</b> ' +
      topPlaces.map(esc).join(', ') + '</div>' : '') +
    '</div>';
}

/* ---------------- reading mode ---------------- */
var readList = [];
var readIndex = 0;
function openReading() {
  readList = sortedEntries(); /* newest first; Older = next, Newer = previous */
  if (!readList.length) { toast('Write a page first, then read your book'); return; }
  readIndex = 0;
  showScreen('screen-reading');
  renderReadPage();
}
function exitReading() {
  stopAllVoicePlayback();
  showScreen('screen-main');
  showPage('entries');
}
function renderReadPage() {
  stopAllVoicePlayback();
  var e = readList[readIndex];
  if (!e) { exitReading(); return; }
  $('read-counter').textContent = 'Page ' + (readIndex + 1) + ' of ' + readList.length;
  $('btn-read-newer').disabled = readIndex <= 0;
  $('btn-read-older').disabled = readIndex >= readList.length - 1;
  var d = parseISO(e.date);
  var head = '<div class="read-weekday">' + WEEKDAYS[d.getDay()] + '</div>' +
    '<div class="read-date">' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + '</div>' +
    '<div class="cover-rule small"><span></span><i>✦</i><span></span></div>';
  if (e.locked && !sessionUnlocked[e.id]) {
    $('read-page').innerHTML = head +
      '<div class="read-sealed"><img src="img/seal.webp" alt="">' +
      '<h3>Sealed page</h3><p>This page keeps its secret until its password is spoken.</p>' +
      '<button class="btn-wide" id="read-unlock">Unlock page</button></div>';
    $('read-unlock').addEventListener('click', function () {
      unlockEntry(e).then(function (ok) { if (ok) renderReadPage(); });
    });
  } else {
    var photos = e.photos.length
      ? '<div class="read-photos">' + photoFrameHTML(e.photos, {}) + '</div>'
      : '';
    var voices = e.voiceNotes.length
      ? '<div class="read-voices"><div class="voice-head"><span class="voice-head-title">' +
          icon('mic','ic-sm') + ' Voice notes</span></div>' +
          voiceNotesHTML(e.voiceNotes, false) + '</div>'
      : '';
    var tags = e.tags.length
      ? '<div class="read-tags">' + e.tags.map(function (t) {
          return '<span class="tag-chip">#' + esc(t) + '</span>';
        }).join('') + '</div>'
      : '';
    $('read-page').innerHTML = head +
      '<div class="read-meta"><span class="mood-inline">' + moodIcon(e.mood,'ic-sm') + ' ' + moodLabel(e.mood) + '</span>' +
        (e.location ? ' &nbsp;·&nbsp; ' + esc(e.location) : '') +
        (e.bookmark ? ' &nbsp;·&nbsp; Bookmarked' : '') + '</div>' +
      '<div class="read-title">' + esc(e.title && e.title.trim() ? e.title : 'Untitled page') + '</div>' +
      '<div class="read-body">' + esc(e.body || '') + '</div>' +
      photos + voices + tags;
    wirePhotoFrame($('read-page'), e.photos);
    wireVoiceNotes($('read-page'));
  }
  $('read-page').scrollTop = 0;
}
function readStep(delta) {
  var next = readIndex + delta;
  if (next < 0 || next >= readList.length) return;
  readIndex = next;
  renderReadPage();
  animateIn($('read-page'), delta > 0 ? 'turn-next' : 'turn-prev', 320);
}

/* ---------------- expedition: plans ---------------- */
var expView = 'plans', lastExpView = 'plans';
function renderExpedition() {
  $('exp-plans-tab').classList.toggle('active', expView === 'plans');
  $('exp-map-tab').classList.toggle('active', expView === 'map');
  $('exp-plans').hidden = expView !== 'plans';
  $('exp-map').hidden = expView !== 'map';
  if (expView === 'plans') renderPlans();
  else renderMapSection();
  if (expView !== lastExpView) {
    /* Map fades only — a transform on the Leaflet container would
       fight its pane coordinates and touch handling. */
    animateIn($(expView === 'plans' ? 'exp-plans' : 'exp-map'),
      expView === 'plans' ? 'seg-in' : 'seg-fade', 280);
  }
  lastExpView = expView;
}
function planProgress(p) {
  if (!p.checklist.length) return null;
  var done = p.checklist.filter(function (c) { return c.done; }).length;
  return { done: done, total: p.checklist.length, pct: Math.round(done / p.checklist.length * 100) };
}
function renderPlans() {
  var box = $('plans-list');
  if (!expeditions.length) {
    box.innerHTML = '<div class="empty"><img src="img/sprig.webp" alt="">' +
      '<h3>No expeditions yet</h3><p>Every great journey starts as a line in a notebook. ' +
      'Dream one up — a valley, a cave, a coastline — and give it a page here.</p></div>';
    return;
  }
  var order = { ready: 0, planning: 1, dreaming: 2, done: 3 };
  var list = expeditions.slice().sort(function (a, b) {
    return (order[a.status] - order[b.status]) || (b.updated - a.updated);
  });
  box.innerHTML = list.map(function (p) {
    var prog = planProgress(p);
    var meta = [p.place, p.window].filter(Boolean).join(' · ');
    return '<button class="plan-card" data-plan="' + p.id + '">' +
      '<div class="plan-card-title">' + esc(p.title || 'Untitled expedition') + '</div>' +
      (meta ? '<div class="plan-card-meta">' + icon('pin','ic-sm') + ' ' + esc(meta) + '</div>' : '') +
      '<span class="status-pill">' + esc(STATUSES[p.status]) + '</span>' +
      (p.tag ? ' <span class="tag-chip">#' + esc(p.tag) + '</span>' : '') +
      (prog
        ? '<div class="plan-progress"><div class="plan-progress-fill" style="width:' + prog.pct + '%"></div></div>' +
          '<div class="plan-progress-label">' + prog.done + ' of ' + prog.total + ' steps ready</div>'
        : '') +
      '</button>';
  }).join('');
  box.querySelectorAll('[data-plan]').forEach(function (btn) {
    btn.addEventListener('click', function () { openPlan(btn.dataset.plan); });
  });
}

/* plan editor */
var planEd = null; /* working copy */
function openPlan(id) {
  var p = id ? expeditions.find(function (x) { return x.id === id; }) : null;
  planEd = p ? JSON.parse(JSON.stringify(p)) : normalisePlan({});
  if (!p) planEd.id = null;
  $('plan-title').value = planEd.title;
  $('plan-place').value = planEd.place;
  $('plan-window').value = planEd.window;
  $('plan-status').value = planEd.status;
  $('plan-tag').value = planEd.tag;
  $('plan-notes').value = planEd.notes;
  $('plan-check-new').value = '';
  $('btn-plan-delete').style.visibility = p ? 'visible' : 'hidden';
  renderPlanChecklist();
  renderPlanPhotos();
  showScreen('screen-plan');
}
function renderPlanChecklist() {
  var box = $('plan-checklist');
  if (!planEd.checklist.length) {
    box.innerHTML = '<p class="cal-empty">No steps yet — permits, gear, route, who to tell…</p>';
    return;
  }
  box.innerHTML = planEd.checklist.map(function (c, i) {
    return '<div class="check-row' + (c.done ? ' done' : '') + '">' +
      '<input type="checkbox" data-check="' + i + '"' + (c.done ? ' checked' : '') + '>' +
      '<span class="check-text">' + esc(c.text) + '</span>' +
      '<button class="check-remove" data-check-remove="' + i + '" aria-label="Remove step">' + icon('x','ic-sm') + '</button></div>';
  }).join('');
  box.querySelectorAll('[data-check]').forEach(function (cb) {
    cb.addEventListener('change', function () {
      planEd.checklist[+cb.dataset.check].done = cb.checked;
      renderPlanChecklist();
    });
  });
  box.querySelectorAll('[data-check-remove]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      planEd.checklist.splice(+btn.dataset.checkRemove, 1);
      renderPlanChecklist();
    });
  });
}
function renderPlanPhotos() {
  var box = $('plan-photos');
  box.innerHTML = (planEd.photos.length > 1 ? photoFrameHTML(planEd.photos, {}) : '') +
    photoGridHTML(planEd.photos, 'plan');
  wirePhotoFrame(box, planEd.photos);
  box.querySelectorAll('[data-caption]').forEach(function (input) {
    input.addEventListener('input', function () {
      var i = +input.dataset.caption.split(':')[1];
      if (planEd.photos[i]) planEd.photos[i].caption = input.value;
    });
  });
  box.querySelectorAll('[data-remove-photo]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      planEd.photos.splice(+btn.dataset.removePhoto.split(':')[1], 1);
      renderPlanPhotos();
    });
  });
}
function collectPlan() {
  planEd.title = $('plan-title').value.trim();
  planEd.place = $('plan-place').value.trim();
  planEd.window = $('plan-window').value.trim();
  planEd.status = $('plan-status').value;
  planEd.tag = parseTags($('plan-tag').value)[0] || '';
  planEd.notes = $('plan-notes').value;
  planEd.updated = Date.now();
}
function savePlan(silent) {
  collectPlan();
  if (!planEd.title && !planEd.place && !planEd.notes.trim() && !planEd.checklist.length) {
    if (!silent) toast('Give the expedition a name first');
    return false;
  }
  if (!planEd.id) {
    planEd.id = uid();
    planEd.created = Date.now();
    expeditions.push(JSON.parse(JSON.stringify(planEd)));
  } else {
    var idx = expeditions.findIndex(function (x) { return x.id === planEd.id; });
    if (idx >= 0) expeditions[idx] = JSON.parse(JSON.stringify(planEd));
    else expeditions.push(JSON.parse(JSON.stringify(planEd)));
  }
  save();
  return true;
}
function closePlan() {
  if (planEd) savePlan(true);
  planEd = null;
  showScreen('screen-main');
  showPage('expedition');
}
function deletePlan() {
  if (!planEd || !planEd.id) return;
  confirmModal('Delete this expedition?',
    'The plan, its checklist and its photos will be removed. Map pins linked to it will simply lose the link.',
    'Delete plan', true).then(function (yes) {
    if (!yes) return;
    expeditions = expeditions.filter(function (x) { return x.id !== planEd.id; });
    places.forEach(function (pl) { if (pl.expeditionId === planEd.id) pl.expeditionId = ''; });
    save();
    planEd = null;
    toast('Expedition deleted');
    showScreen('screen-main');
    showPage('expedition');
  });
}

/* ---------------- expedition: world map ----------------
   Leaflet is bundled locally (leaflet/); only OSM tiles need internet.
   If the load fails, a fallback message shows and the pin list below
   keeps working in full. */
var leafletState = 'idle'; /* idle | loading | ready | failed */
var map = null;
var mapMarkers = [];
var mapTouchMove = true; /* default ON: one finger drags the map, pinch zooms.
                            Toggle off to lock the map and scroll the page. */
var pendingPinKind = 'visited';
function ensureLeaflet(cb) {
  if (window.L) { leafletState = 'ready'; cb(true); return; }
  if (leafletState === 'ready') { cb(true); return; }
  if (leafletState === 'failed') { cb(false); return; }
  if (leafletState === 'loading') {
    var wait = setInterval(function () {
      if (leafletState !== 'loading') { clearInterval(wait); cb(leafletState === 'ready'); }
    }, 200);
    return;
  }
  leafletState = 'loading';
  var css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = 'leaflet/leaflet.css';
  document.head.appendChild(css);
  var script = document.createElement('script');
  script.src = 'leaflet/leaflet.js';
  script.onload = function () {
    leafletState = window.L ? 'ready' : 'failed';
    cb(leafletState === 'ready');
  };
  script.onerror = function () { leafletState = 'failed'; cb(false); };
  document.head.appendChild(script);
  setTimeout(function () {
    if (leafletState === 'loading') { leafletState = 'failed'; cb(false); }
  }, 12000);
}
function renderMapSection() {
  renderPinList();
  ensureLeaflet(function (ok) {
    if (expView !== 'map') return;
    if (!ok) {
      $('map-fallback').hidden = false;
      $('map-fallback').innerHTML = '<div class="big">' + icon('map','ic-xl') + '</div>' +
        '<div>The map needs an internet connection to load its tiles.<br>' +
        'Your pins below still work — add, edit and open them as usual.</div>';
      return;
    }
    $('map-fallback').hidden = true;
    if (!map) {
      map = L.map('map', {
        attributionControl: false, /* custom info button, as in the diary */
        zoomControl: false,
        worldCopyJump: true,
        minZoom: 1, maxZoom: 18,
        maxBoundsViscosity: 0.6,
        dragging: true,          /* one-finger drag pan */
        touchZoom: true,         /* pinch zoom */
        doubleClickZoom: true,
        scrollWheelZoom: true,
        bounceAtZoomLimits: false,
        inertia: true
      }).setView([24, 30], 1);
      L.control.zoom({ position: 'topright' }).addTo(map);
      /* Free no-key basemap: OpenStreetMap standard tiles.
         (CARTO Voyager now serves "API KEY REQUIRED" watermark tiles
         without a key — seen on Sirius's phone 22 Dec 2026.)
         A gentle pastel CSS filter on .leaflet-tile-pane keeps the
         soft look: light oceans, pale land. */
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(map);
      /* Stop the page scroll stealing gestures that start on the map
         while touch-move is on. Non-passive so preventDefault works
         in the Android WebView. */
      var mapEl = $('map');
      function nativeTouch(on) {
        try {
          if (window.DiaryNative && DiaryNative.setMapTouch)
            DiaryNative.setMapTouch(!!on);
        } catch (e) {}
      }
      mapEl.addEventListener('touchstart', function (ev) {
        if (mapTouchMove) { nativeTouch(true); ev.stopPropagation(); }
      }, { passive: true });
      mapEl.addEventListener('touchmove', function (ev) {
        if (mapTouchMove) ev.preventDefault();
      }, { passive: false });
      ['touchend','touchcancel'].forEach(function (t) {
        mapEl.addEventListener(t, function () { nativeTouch(false); }, { passive: true });
      });
      applyMapTouch();
    }
    /* Sirius: every reopen = full zoomed-out world view, like his
       screenshot. No saved centre/zoom, no fitting in to pins. */
    map.invalidateSize();
    map.fitWorld({ padding: [6, 6] });
    drawPins();
    setTimeout(function () {
      if (map && expView === 'map') {
        map.invalidateSize();
        map.fitWorld({ padding: [6, 6] });
        drawPins();
      }
    }, 120);
  });
}
function applyMapTouch() {
  var btn = $('map-touch-toggle');
  var box = $('map-box');
  if (box) box.classList.toggle('touch-off', !mapTouchMove);
  if (btn) {
    btn.classList.toggle('touch-on', mapTouchMove);
    btn.setAttribute('aria-pressed', String(mapTouchMove));
    btn.setAttribute('aria-label', mapTouchMove
      ? 'Map touch move on. Tap to lock the map and scroll the page instead.'
      : 'Map locked. Tap to move the map by touch.');
    btn.title = mapTouchMove ? 'Map touch: on — drag to move' : 'Map touch: off — page scrolls';
    btn.innerHTML = icon(mapTouchMove ? 'unlock' : 'lock');
  }
  if (!map) return;
  if (mapTouchMove) {
    map.dragging.enable();
    map.touchZoom.enable();
    map.doubleClickZoom.enable();
    map.scrollWheelZoom.enable();
  } else {
    map.dragging.disable();
    map.touchZoom.disable();
    map.doubleClickZoom.disable();
    map.scrollWheelZoom.disable();
  }
}
function resetMapView() {
  if (!map || !window.L) return;
  map.fitWorld({ padding: [6, 6] });
}
function drawPins() {
  if (!map || !window.L) return;
  mapMarkers.forEach(function (m) { map.removeLayer(m); });
  mapMarkers = [];
  places.forEach(function (p) {
    var pinIcon = L.divIcon({
      className: 'map-pin-wrap',
      html: '<div class="map-pin ' + p.kind + '">' + icon(p.kind === 'visited' ? 'star' : 'flag') + '</div>',
      iconSize: [46, 46], iconAnchor: [23, 23]
    });
    var marker = L.marker([p.lat, p.lng], { icon: pinIcon, keyboard: false }).addTo(map);
    marker.on('click', function () { showPinDetail(p.id); });
    mapMarkers.push(marker);
  });
}
function renderPinList() {
  var visited = places.filter(function (p) { return p.kind === 'visited'; }).length;
  var want = places.filter(function (p) { return p.kind === 'want'; }).length;
  $('count-visited').textContent = visited;
  $('count-want').textContent = want;
  var mc = $('map-count');
  if (mc) mc.textContent = visited + '/' + places.length;
  var box = $('pin-list');
  if (!places.length) {
    box.innerHTML = '<div class="empty"><img src="img/sprig.webp" alt="">' +
      '<h3>An unmarked map</h3><p>Pin the places you have stood, and flag the ones calling your name.</p></div>';
    return;
  }
  function group(kind, title) {
    var list = places.filter(function (p) { return p.kind === kind; })
      .sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (!list.length) return '';
    return '<div class="pin-group-title">' + title + '</div>' + list.map(function (p) {
      var sub = [p.dateVisited ? shortDate(p.dateVisited) : '', p.note].filter(Boolean).join(' · ');
      return '<button class="pin-item" data-pin="' + p.id + '">' +
        '<span class="pin-glyph ' + p.kind + '">' + icon(p.kind === 'visited' ? 'star' : 'flag') + '</span>' +
        '<span class="pin-main"><span class="pin-name">' + esc(p.name) + '</span>' +
        '<span class="pin-sub" style="display:block">' + esc(sub || (p.lat.toFixed(3) + ', ' + p.lng.toFixed(3))) + '</span></span>' +
        (p.photo ? '<img class="pin-thumb" src="' + esc(p.photo.src) + '" alt="">' : '') +
        '<span class="entry-chev">›</span></button>';
    }).join('');
  }
  box.innerHTML = group('visited', 'Visited') + group('want', 'Want to go');
  box.querySelectorAll('[data-pin]').forEach(function (btn) {
    btn.addEventListener('click', function () { showPinDetail(btn.dataset.pin); });
  });
}
function expeditionName(id) {
  var p = expeditions.find(function (x) { return x.id === id; });
  return p ? (p.title || 'Untitled expedition') : '';
}
function showPinDetail(id) {
  var p = places.find(function (x) { return x.id === id; });
  if (!p) return;
  var meta = [];
  meta.push(p.kind === 'visited' ? 'Visited' : 'Want to go');
  if (p.dateVisited) meta.push(shortDate(p.dateVisited));
  meta.push(p.lat.toFixed(5) + ', ' + p.lng.toFixed(5));
  if (p.tag) meta.push('#' + p.tag);
  if (p.expeditionId && expeditionName(p.expeditionId)) meta.push(expeditionName(p.expeditionId));
  var html =
    (p.photo ? '<img class="modal-photo" src="' + esc(p.photo.src) + '" alt="">' +
      (p.photo.caption ? '<div class="modal-meta" style="font-family:Caveat,cursive;font-size:20px">' + esc(p.photo.caption) + '</div>' : '') : '') +
    '<div class="modal-meta">' + meta.map(esc).join('<br>') + '</div>' +
    (p.note ? '<p class="modal-text">' + esc(p.note) + '</p>' : '') +
    '<a class="modal-link" href="https://www.google.com/maps/search/?api=1&query=' +
      encodeURIComponent(p.lat + ',' + p.lng) + '" target="_blank" rel="noopener">Open in Maps</a>';
  showModal({
    title: p.name, html: html,
    buttons: [
      { label: 'Edit pin', value: 'edit', kind: 'primary' },
      { label: p.kind === 'visited' ? 'Move to Want to go' : 'Mark as Visited', value: 'switch' },
      { label: 'Delete pin', value: 'delete', kind: 'danger' },
      { label: 'Close', value: 'close' }
    ]
  }).then(function (v) {
    if (v === 'edit') openPinForm(p);
    else if (v === 'switch') {
      p.kind = p.kind === 'visited' ? 'want' : 'visited';
      p.updated = Date.now();
      save();
      renderMapSection();
      toast(p.kind === 'visited' ? 'Marked as visited' : 'Moved to want-to-go');
    } else if (v === 'delete') {
      confirmModal('Delete this pin?', '“' + p.name + '” will be removed from your map.', 'Delete pin', true)
        .then(function (yes) {
          if (!yes) return;
          places = places.filter(function (x) { return x.id !== p.id; });
          save();
          renderMapSection();
          toast('Pin deleted');
        });
    }
  });
}
/* Pin form (add or edit) as a modal with its own photo input. */
function openPinForm(existing, preset) {
  var p = existing ? JSON.parse(JSON.stringify(existing))
    : normalisePlace(Object.assign({ id: null }, preset || {}));
  if (!existing) p.id = null;
  var expOptions = '<option value="">No expedition</option>' + expeditions.map(function (x) {
    return '<option value="' + x.id + '"' + (p.expeditionId === x.id ? ' selected' : '') + '>' +
      esc(x.title || 'Untitled expedition') + '</option>';
  }).join('');
  var html =
    '<label class="field-label" style="text-align:left">Name</label>' +
    '<input id="pin-name" class="text-input" type="text" value="' + esc(p.name === 'Unnamed place' && !existing ? '' : p.name) + '" placeholder="Place name" autocomplete="off">' +
    '<div class="field-row">' +
      '<div style="flex:1"><label class="field-label" style="text-align:left">Latitude</label>' +
      '<input id="pin-lat" class="text-input" type="number" step="any" inputmode="decimal" value="' + esc(p.lat) + '"></div>' +
      '<div style="flex:1"><label class="field-label" style="text-align:left">Longitude</label>' +
      '<input id="pin-lng" class="text-input" type="number" step="any" inputmode="decimal" value="' + esc(p.lng) + '"></div>' +
    '</div>' +
    '<label class="field-label" style="text-align:left">Kind</label>' +
    '<select id="pin-kind" class="text-input">' +
      '<option value="visited"' + (p.kind === 'visited' ? ' selected' : '') + '>Visited</option>' +
      '<option value="want"' + (p.kind === 'want' ? ' selected' : '') + '>Want to go</option></select>' +
    '<label class="field-label" style="text-align:left">Date visited</label>' +
    '<input id="pin-date" class="text-input" type="date" value="' + esc(p.dateVisited) + '">' +
    '<label class="field-label" style="text-align:left">Note</label>' +
    '<input id="pin-note" class="text-input" type="text" value="' + esc(p.note) + '" placeholder="What happened / what calls you there?" autocomplete="off">' +
    '<label class="field-label" style="text-align:left">Linked tag</label>' +
    '<input id="pin-tag" class="text-input" type="text" value="' + esc(p.tag) + '" placeholder="e.g. askot" autocomplete="off" autocapitalize="none">' +
    '<label class="field-label" style="text-align:left">Expedition</label>' +
    '<select id="pin-expedition" class="text-input">' + expOptions + '</select>' +
    '<label class="field-label" style="text-align:left">Photo</label>' +
    '<div id="pin-photo-preview">' +
      (p.photo ? '<img class="modal-photo" src="' + esc(p.photo.src) + '" alt="">' : '') +
    '</div>' +
    '<label class="btn-ghost file-btn" for="pin-photo-input">' + icon('camera','ic-sm') + ' ' + (p.photo ? 'Change photo' : 'Add a photo') + '</label>' +
    '<input id="pin-photo-input" class="file-input-hidden" type="file" accept="image/*">' +
    '<input id="pin-caption" class="text-input" type="text" value="' + esc(p.photo ? p.photo.caption : '') +
      '" placeholder="Photo caption" autocomplete="off" style="margin-top:10px">';
  var promise = showModal({
    title: existing ? 'Edit pin' : 'New pin', html: html,
    buttons: [
      { label: existing ? 'Save pin' : 'Drop pin', value: 'save', kind: 'primary' },
      { label: 'Cancel', value: 'cancel' }
    ]
  });
  var photoInput = $('pin-photo-input');
  if (photoInput) {
    photoInput.addEventListener('change', function () {
      var file = photoInput.files[0];
      photoInput.value = '';
      if (!file) return;
      downscalePhoto(file).then(function (src) {
        if (!src) { toast('That photo could not be read — try a JPG or PNG'); return; }
        p.photo = { src: src, caption: ($('pin-caption') || {}).value || '' };
        var prev = $('pin-photo-preview');
        if (prev) prev.innerHTML = '<img class="modal-photo" src="' + esc(src) + '" alt="">';
      });
    });
  }
  promise.then(function (v) {
    if (v !== 'save') return;
    /* The modal DOM is gone by now, so values were read in the
       capture-phase listener below into `captured`. */
    var c = openPinForm._captured || {};
    var lat = parseFloat(c.lat), lng = parseFloat(c.lng);
    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      toast('Those coordinates do not look right');
      return;
    }
    p.name = (c.name || '').trim() || 'Unnamed place';
    p.lat = lat; p.lng = lng;
    p.kind = c.kind === 'want' ? 'want' : 'visited';
    p.dateVisited = c.date || '';
    p.note = (c.note || '').trim();
    p.tag = parseTags(c.tag)[0] || '';
    p.expeditionId = c.expedition || '';
    if (p.photo) p.photo.caption = c.caption || '';
    p.updated = Date.now();
    if (!p.id) {
      p.id = uid();
      p.created = Date.now();
      places.push(p);
    } else {
      var idx = places.findIndex(function (x) { return x.id === p.id; });
      if (idx >= 0) places[idx] = p; else places.push(p);
    }
    save();
    renderMapSection();
    toast('Pin saved');
  });
  /* Capture field values before the modal tears down. */
  var backdrop = $('modal-backdrop');
  if (backdrop) {
    backdrop.addEventListener('click', function (ev) {
      if (!ev.target.closest('[data-modal-btn]')) return;
      openPinForm._captured = {
        name: ($('pin-name') || {}).value,
        lat: ($('pin-lat') || {}).value,
        lng: ($('pin-lng') || {}).value,
        kind: ($('pin-kind') || {}).value,
        date: ($('pin-date') || {}).value,
        note: ($('pin-note') || {}).value,
        tag: ($('pin-tag') || {}).value,
        expedition: ($('pin-expedition') || {}).value,
        caption: ($('pin-caption') || {}).value
      };
    }, true);
  }
}
function searchPlaces() {
  var q = $('place-search').value.trim();
  var box = $('place-results');
  if (!q) { toast('Type a place to search'); return; }
  box.innerHTML = '<p class="cal-empty">Searching the atlas…</p>';
  fetch('https://nominatim.openstreetmap.org/search?format=json&limit=5&q=' + encodeURIComponent(q))
    .then(function (r) { return r.json(); })
    .then(function (results) {
      if (!Array.isArray(results) || !results.length) {
        box.innerHTML = '<p class="cal-empty">No place found by that name. Try coordinates instead.</p>';
        return;
      }
      box.innerHTML = results.map(function (r, i) {
        return '<button class="place-result" data-place-result="' + i + '">' +
          esc(r.display_name) +
          '<small>' + esc((+r.lat).toFixed(4)) + ', ' + esc((+r.lon).toFixed(4)) + '</small></button>';
      }).join('');
      box.querySelectorAll('[data-place-result]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var r = results[+btn.dataset.placeResult];
          box.innerHTML = '';
          openPinForm(null, {
            name: String(r.display_name).split(',')[0],
            lat: parseFloat(r.lat), lng: parseFloat(r.lon), kind: pendingPinKind,
            dateVisited: pendingPinKind === 'visited' ? todayISO() : ''
          });
        });
      });
    })
    .catch(function () {
      box.innerHTML = '<p class="cal-empty">Search needs an internet connection. Coordinates and current location still work offline.</p>';
    });
}

/* ---------------- profile & settings ---------------- */
var THEMES = [
  { id: 'gryffindor', label: 'Gryffindor', mono: 'G' },
  { id: 'slytherin', label: 'Slytherin', mono: 'S' },
  { id: 'ravenclaw', label: 'Ravenclaw', mono: 'R' },
  { id: 'hufflepuff', label: 'Hufflepuff', mono: 'H' }
];
function applySettings() {
  syncTopCrest();
  document.body.dataset.theme = settings.theme;
  document.body.dataset.crest = settings.crest;
  document.body.classList.toggle('dark', !!settings.dark);
  if (typeof syncBars === 'function') syncBars();
  var sizes = { s: '22px', m: '26px', l: '31px' };
  document.documentElement.style.setProperty('--body-font-size', sizes[settings.fontSize] || sizes.m);
}
function renderProfile() {
  $('profile-crest').innerHTML = crestHTML(true);
  $('profile-name').className = 'profile-name name-' + settings.nameStyle;
  $('profile-name').textContent = ownerName();
  if (document.activeElement !== $('owner-name-input')) {
    $('owner-name-input').value = settings.ownerName || '';
  }
  var dark = $('toggle-dark');
  dark.classList.toggle('on', !!settings.dark);
  dark.setAttribute('aria-checked', String(!!settings.dark));
  var rem = $('toggle-reminder');
  rem.classList.toggle('on', !!settings.reminder);
  rem.setAttribute('aria-checked', String(!!settings.reminder));
  $('reminder-time').value = settings.reminderTime || '21:00';
  $('reminder-time-row').style.display = settings.reminder ? 'flex' : 'none';
  $('theme-tiles').innerHTML = THEMES.map(function (t) {
    return '<button class="theme-tile' + (settings.theme === t.id ? ' on' : '') +
      '" data-theme-tile="' + t.id + '"><span class="tile-mono">' + t.mono + '</span>' + t.label + '</button>';
  }).join('');
  $('theme-tiles').querySelectorAll('[data-theme-tile]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      settings.theme = btn.dataset.themeTile;
      save();
      applySettings();
      renderCover();
      renderProfile();
    });
  });
  $('font-size-seg').querySelectorAll('[data-font]').forEach(function (btn) {
    btn.classList.toggle('active', btn.dataset.font === settings.fontSize);
  });
  $('name-style-seg').querySelectorAll('[data-namestyle]').forEach(function (btn) {
    btn.classList.toggle('active', btn.dataset.namestyle === settings.nameStyle);
  });
  $('crest-seg').querySelectorAll('[data-crest]').forEach(function (btn) {
    btn.classList.toggle('active', btn.dataset.crest === settings.crest);
  });
  if (document.activeElement !== $('motto-input')) $('motto-input').value = settings.motto || '';
  renderBin();
}
function pushReminder() {
  var parts = (settings.reminderTime || '21:00').split(':');
  var n = native();
  if (n && n.setReminder) {
    try { n.setReminder(!!settings.reminder, +parts[0] || 21, +parts[1] || 0); } catch (e) {}
  }
}

/* ---------------- burned-pages bin ---------------- */
function purgeBin() {
  var cutoff = Date.now() - BIN_DAYS * 24 * 60 * 60 * 1000;
  var before = entries.length;
  entries = entries.filter(function (e) { return !e.burnedAt || e.burnedAt > cutoff; });
  if (entries.length !== before) save();
}
function renderBin() {
  var burned = entries.filter(function (e) { return e.burnedAt; })
    .sort(function (a, b) { return b.burnedAt - a.burnedAt; });
  var box = $('bin-list');
  if (!burned.length) {
    box.innerHTML = '<p class="cal-empty">Nothing burned. Your pages are all safe.</p>';
    return;
  }
  box.innerHTML = burned.map(function (e) {
    var daysLeft = Math.max(0, BIN_DAYS - Math.floor((Date.now() - e.burnedAt) / 86400000));
    var title = e.locked ? 'Sealed page' : (e.title && e.title.trim() ? e.title : 'Untitled page');
    return '<div class="bin-item"><span class="bin-flame">' + icon('flame','ic-lg') + '</span>' +
      '<span class="bin-main"><span class="bin-title" style="display:block">' + esc(title) + '</span>' +
      '<span class="bin-sub">' + esc(shortDate(e.date)) + ' · ' + daysLeft +
      (daysLeft === 1 ? ' day' : ' days') + ' before ash</span></span>' +
      '<button class="btn-mini" data-bin-restore="' + e.id + '">Restore</button>' +
      '<button class="btn-mini" data-bin-delete="' + e.id + '">Delete</button></div>';
  }).join('');
  box.querySelectorAll('[data-bin-restore]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var e = entries.find(function (x) { return x.id === btn.dataset.binRestore; });
      if (e) { e.burnedAt = null; e.updated = Date.now(); save(); }
      renderBin();
      toast('Page restored from the ashes');
    });
  });
  box.querySelectorAll('[data-bin-delete]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      confirmModal('Delete forever?', 'This page turns to ash now, with no way back.', 'Delete forever', true)
        .then(function (yes) {
          if (!yes) return;
          entries = entries.filter(function (x) { return x.id !== btn.dataset.binDelete; });
          save();
          renderBin();
          toast('Gone to ash');
        });
    });
  });
}

/* ---------------- backup export / import ----------------
   Sealed pages: exported in full (including salt + hash, so the seal
   survives a restore) ONLY when the keeper enters that page's correct
   password during export. Otherwise the page travels redacted —
   title "Sealed page", no content, no photos, no voice notes, no
   hash — and restores
   as a plain placeholder page. */
function exportBackup() {
  var sealed = entries.filter(function (e) { return e.locked; });
  if (!sealed.length) { doExportBackup({}); return; }
  showModal({
    title: 'Sealed pages in backup',
    text: 'You have ' + sealed.length + ' sealed page(s).\n\n' +
      '• Enter each page’s password and it is included in full, seal and all.\n' +
      '• Or export them redacted: blank “Sealed page” placeholders with no content and no password. What is redacted cannot be recovered from the backup.',
    buttons: [
      { label: 'Enter passwords & include', value: 'passwords', kind: 'primary' },
      { label: 'Export redacted', value: 'redacted' },
      { label: 'Cancel', value: 'cancel' }
    ]
  }).then(function (choice) {
    if (choice === 'redacted') { doExportBackup({}); return; }
    if (choice !== 'passwords') return;
    var approved = {};
    var chain = Promise.resolve();
    sealed.forEach(function (e, i) {
      chain = chain.then(function () {
        return promptPassword('Sealed page ' + (i + 1) + ' of ' + sealed.length,
          'Page from ' + longDate(e.date) + '. Enter its password to include it in full, or cancel to redact this one.')
          .then(function (pw) {
            if (pw == null) return;
            return verifyPassword(e, pw).then(function (ok) {
              if (ok) approved[e.id] = true;
              else toast('Wrong password — that page will be redacted');
            });
          });
      });
    });
    chain.then(function () { doExportBackup(approved); });
  });
}
function doExportBackup(approvedSealed) {
  var exportedEntries = entries.map(function (e) {
    var copy = JSON.parse(JSON.stringify(e));
    if (copy.locked && !approvedSealed[copy.id]) {
      copy.title = 'Sealed page';
      copy.body = '';
      copy.tags = [];
      copy.location = '';
      copy.photos = [];
      copy.voiceNotes = [];
      copy.locked = false;
      copy.passHash = null;
      copy.salt = null;
    }
    return copy;
  });
  var payload = {
    app: 'inkbound', version: 2, exportedAt: new Date().toISOString(),
    entries: exportedEntries, expeditions: expeditions, places: places, settings: settings
  };
  var json = JSON.stringify(payload, null, 2);
  var n = native();
  if (n && n.exportBackup) {
    try { n.exportBackup(json); toast('Backup handed to the app to save'); return; }
    catch (e) { /* fall through to download */ }
  }
  var blob = new Blob([json], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'inkbound-backup-' + todayISO() + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  toast('Backup downloaded');
}
function importBackup() {
  var n = native();
  if (n && n.importBackup) {
    try { n.importBackup(); return; } catch (e) { /* fall through */ }
  }
  $('backup-file').click();
}
window.onBackupImported = function (text) { handleBackupText(text); };
window.onBackupError = function (msg) { toast(msg || 'Backup could not be read'); };
function handleBackupText(text) {
  var data;
  try { data = JSON.parse(text); } catch (e) {
    toast('That file is not a readable Inkbound backup');
    return;
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.entries)) {
    toast('That file is not an Inkbound backup');
    return;
  }
  var inEntries = data.entries.map(normaliseEntry);
  var inPlans = Array.isArray(data.expeditions) ? data.expeditions.map(normalisePlan) : [];
  var inPlaces = Array.isArray(data.places) ? data.places.map(normalisePlace) : [];
  showModal({
    title: 'Restore backup?',
    text: 'This backup holds ' + inEntries.length + ' page(s), ' + inPlans.length +
      ' expedition(s) and ' + inPlaces.length + ' map pin(s).\n\n' +
      'Merge keeps everything you have and adds what is new (the newer copy of a page wins).\n' +
      'Replace wipes the current diary and restores the backup exactly, settings included.',
    buttons: [
      { label: 'Merge', value: 'merge', kind: 'primary' },
      { label: 'Replace everything', value: 'replace', kind: 'danger' },
      { label: 'Cancel', value: 'cancel' }
    ]
  }).then(function (choice) {
    if (choice === 'cancel' || choice == null) return;
    if (choice === 'replace') {
      entries = inEntries;
      expeditions = inPlans;
      places = inPlaces;
      if (data.settings) settings = Object.assign(defaultSettings(), data.settings);
      sessionUnlocked = {};
    } else {
      mergeById(entries, inEntries);
      mergeById(expeditions, inPlans);
      mergeById(places, inPlaces);
    }
    purgeBin();
    save();
    applySettings();
    renderCover();
    showPage(currentPage);
    toast('Backup restored');
  });
}
function mergeById(target, incoming) {
  incoming.forEach(function (item) {
    var idx = target.findIndex(function (x) { return x.id === item.id; });
    if (idx === -1) target.push(item);
    else if ((item.updated || 0) > (target[idx].updated || 0)) target[idx] = item;
  });
}

/* ---------------- printed-book PDF ---------------- */
function exportPdf() {
  var list = liveEntries().slice().sort(function (a, b) {
    return a.date.localeCompare(b.date) || (a.created || 0) - (b.created || 0);
  });
  if (!list.length) { toast('Write a page first, then export your book'); return; }
  var sealedCount = list.filter(function (e) { return e.locked; }).length;
  var printable = list.filter(function (e) { return !e.locked; });
  var html = '<div class="print-cover"><h1>Inkbound</h1>' +
    '<div class="p-sub">A PERSONAL JOURNAL</div>' +
    (settings.motto ? '<div class="p-motto">“' + esc(settings.motto) + '”</div>' : '') +
    '<div class="p-owner">Kept by ' + esc(ownerName()) + ' · Est. MMXXVI</div></div>';
  var lastMonth = '';
  printable.forEach(function (e) {
    var mk = e.date.slice(0, 7);
    if (mk !== lastMonth) {
      lastMonth = mk;
      var d = parseISO(e.date);
      html += '<div class="print-chapter"><div class="p-chapter-no">CHAPTER ' +
        chapterNumber(mk).toUpperCase() + '</div><h2>' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() +
        '</h2><div class="p-season">' + season(d.getMonth()) + '</div></div>';
    }
    var meta = [moodLabel(e.mood), e.location || '',
      e.tags.length ? e.tags.map(function (t) { return '#' + t; }).join(' ') : '',
      e.voiceNotes.length ? e.voiceNotes.length +
        (e.voiceNotes.length === 1 ? ' voice note kept in the app'
                                   : ' voice notes kept in the app') : '']
      .filter(Boolean).join(' · ');
    html += '<div class="print-entry"><div class="p-date">' + esc(longDate(e.date)) + '</div>' +
      '<h3>' + esc(e.title && e.title.trim() ? e.title : 'Untitled page') + '</h3>' +
      (meta ? '<div class="p-meta">' + esc(meta) + '</div>' : '') +
      '<div class="p-body">' + esc(e.body || '') + '</div>' +
      e.photos.map(function (p) {
        return '<figure class="print-plate"><img src="' + esc(p.src) + '">' +
          (p.caption ? '<figcaption>' + esc(p.caption) + '</figcaption>' : '') + '</figure>';
      }).join('') +
      '<div class="print-foot">INKBOUND</div></div>';
  });
  html += '<div class="print-end"><div class="p-fin">Finis</div>' +
    '<p>' + printable.length + (printable.length === 1 ? ' page' : ' pages') + ' printed' +
    (sealedCount ? ' · ' + sealedCount + ' sealed page(s) kept private' : '') + '</p></div>';
  $('print-area').innerHTML = html;
  if (sealedCount) toast(sealedCount + ' sealed page(s) left out of the book');
  var n = native();
  if (n && n.exportPdf) {
    try { n.exportPdf(); return; } catch (e) { /* fall through */ }
  }
  window.print();
}

/* ---------------- wiring ---------------- */
function wire() {
  /* cover: tap anywhere opens (anniversary + button stop the bubble) */
  $('screen-cover').addEventListener('click', openDiary);
  $('btn-open').addEventListener('click', function (ev) {
    ev.stopPropagation();
    openDiary();
  });

  /* main shell */
  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.addEventListener('click', function () { showPage(tab.dataset.page); });
  });
  $('btn-settings').addEventListener('click', function () { showPage('profile'); });
  $('btn-read').addEventListener('click', openReading);
  $('fab-new').addEventListener('click', function () { openEditor(null); });

  /* entries */
  $('search').addEventListener('input', renderEntries);
  $('view-pages').addEventListener('click', function () {
    if (entriesView === 'pages') return;
    entriesView = 'pages'; renderEntries(); animateIn($('entries-list'), 'seg-in', 280);
  });
  $('view-gallery').addEventListener('click', function () {
    if (entriesView === 'gallery') return;
    entriesView = 'gallery'; renderEntries(); animateIn($('gallery-grid'), 'seg-in', 280);
  });

  /* calendar */
  $('cal-prev').addEventListener('click', function () {
    calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() - 1, 1);
    renderCalendar();
  });
  $('cal-next').addEventListener('click', function () {
    calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() + 1, 1);
    renderCalendar();
  });

  /* editor */
  $('btn-back').addEventListener('click', closeEditor);
  $('editor-title').addEventListener('input', queueSave);
  $('editor-location').addEventListener('input', queueSave);
  $('editor-tags').addEventListener('input', queueSave);
  $('editor-text').addEventListener('input', function () { updateWordCount(); queueSave(); });
  $('photo-input').addEventListener('change', function (ev) {
    var files = Array.prototype.slice.call(ev.target.files || []);
    ev.target.value = '';
    addPhotosTo(ed.photos, files, function () {
      renderEditorPhotos();
      queueSave();
    });
  });
  $('btn-voice-record').addEventListener('click', toggleVoiceRecording);
  $('btn-bookmark').addEventListener('click', function () {
    ed.bookmark = !ed.bookmark;
    renderEditorChrome();
    toast(ed.bookmark ? 'Page bookmarked' : 'Bookmark removed');
    queueSave();
  });
  $('btn-lock').addEventListener('click', toggleLock);
  $('btn-seal').addEventListener('click', sealEntry);
  $('btn-seal-mini').addEventListener('click', sealEntry);
  $('btn-burn').addEventListener('click', burnEntry);
  $('btn-editor-locate').addEventListener('click', function () {
    toast('Finding where you are…');
    requestCoords().then(function (c) {
      $('editor-location').value = c.lat.toFixed(4) + ', ' + c.lng.toFixed(4);
      queueSave();
      toast('Location added');
    }).catch(function () { toast('Location unavailable — type it instead'); });
  });

  /* reading mode */
  $('btn-read-exit').addEventListener('click', exitReading);
  $('btn-read-older').addEventListener('click', function () { readStep(1); });
  $('btn-read-newer').addEventListener('click', function () { readStep(-1); });
  $('read-edge-older').addEventListener('click', function () { readStep(1); });
  $('read-edge-newer').addEventListener('click', function () { readStep(-1); });
  var touchX = null;
  $('read-page').addEventListener('touchstart', function (ev) {
    touchX = ev.changedTouches[0].clientX;
  }, { passive: true });
  $('read-page').addEventListener('touchend', function (ev) {
    if (touchX == null) return;
    var dx = ev.changedTouches[0].clientX - touchX;
    touchX = null;
    if (dx < -55) readStep(1);       /* swipe left -> older page */
    else if (dx > 55) readStep(-1);  /* swipe right -> newer page */
  }, { passive: true });

  /* expedition */
  $('exp-plans-tab').addEventListener('click', function () { expView = 'plans'; renderExpedition(); });
  $('exp-map-tab').addEventListener('click', function () { expView = 'map'; renderExpedition(); });
  $('btn-new-plan').addEventListener('click', function () { openPlan(null); });
  $('btn-plan-back').addEventListener('click', closePlan);
  $('btn-plan-delete').addEventListener('click', deletePlan);
  $('btn-plan-save').addEventListener('click', function () {
    if (savePlan(false)) {
      planEd = null;
      toast('Expedition saved');
      showScreen('screen-main');
      showPage('expedition');
    }
  });
  $('btn-check-add').addEventListener('click', addChecklistItem);
  $('plan-check-new').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') { ev.preventDefault(); addChecklistItem(); }
  });
  $('plan-photo-input').addEventListener('change', function (ev) {
    var files = Array.prototype.slice.call(ev.target.files || []);
    ev.target.value = '';
    addPhotosTo(planEd.photos, files, renderPlanPhotos);
  });

  /* map */
  $('map-touch-toggle').addEventListener('click', function () {
    mapTouchMove = !mapTouchMove;
    applyMapTouch();
    toast(mapTouchMove ? 'Map touch on — drag to move, pinch to zoom'
                       : 'Map locked — the page scrolls instead');
  });
  $('map-reset').addEventListener('click', resetMapView);
  $('map-info').addEventListener('click', function () {
    var a = $('map-attribution');
    a.hidden = !a.hidden;
  });
  function choosePinKind(kind) {
    pendingPinKind = kind;
    $('btn-pin-visited').classList.toggle('primary', kind === 'visited');
    $('btn-pin-want').classList.toggle('primary', kind === 'want');
    var card = $('add-pin-card');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast(kind === 'visited' ? 'Search a place you have visited'
                              : 'Search a place you want to go');
  }
  $('btn-pin-visited').addEventListener('click', function () { choosePinKind('visited'); });
  $('btn-pin-want').addEventListener('click', function () { choosePinKind('want'); });
  $('btn-place-search').addEventListener('click', searchPlaces);
  $('place-search').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') { ev.preventDefault(); searchPlaces(); }
  });
  $('btn-pin-here').addEventListener('click', function () {
    toast('Finding where you are…');
    requestCoords().then(function (c) {
      openPinForm(null, { name: '', lat: c.lat, lng: c.lng, kind: pendingPinKind, dateVisited: pendingPinKind === 'visited' ? todayISO() : '' });
    }).catch(function () { toast('Location unavailable — search or use coordinates'); });
  });
  $('btn-pin-manual').addEventListener('click', function () {
    $('manual-coords').hidden = !$('manual-coords').hidden;
  });
  $('btn-manual-go').addEventListener('click', function () {
    var lat = parseFloat($('manual-lat').value);
    var lng = parseFloat($('manual-lng').value);
    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      toast('Enter a latitude (−90…90) and longitude (−180…180)');
      return;
    }
    openPinForm(null, { name: '', lat: lat, lng: lng, kind: pendingPinKind, dateVisited: pendingPinKind === 'visited' ? todayISO() : '' });
  });

  /* profile */
  $('toggle-dark').addEventListener('click', function () {
    settings.dark = !settings.dark;
    save();
    applySettings();
    renderProfile();
  });
  $('toggle-reminder').addEventListener('click', function () {
    settings.reminder = !settings.reminder;
    save();
    renderProfile();
    pushReminder();
    toast(settings.reminder ? 'Daily reminder on' : 'Daily reminder off');
  });
  $('reminder-time').addEventListener('change', function (ev) {
    settings.reminderTime = ev.target.value || '21:00';
    save();
    if (settings.reminder) pushReminder();
  });
  $('font-size-seg').querySelectorAll('[data-font]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      settings.fontSize = btn.dataset.font;
      save();
      applySettings();
      renderProfile();
    });
  });
  $('name-style-seg').querySelectorAll('[data-namestyle]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      settings.nameStyle = btn.dataset.namestyle;
      save();
      renderCover();
      renderProfile();
    });
  });
  $('crest-seg').querySelectorAll('[data-crest]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      settings.crest = btn.dataset.crest;
      save();
      renderCover();
      renderProfile();
    });
  });
  $('owner-name-input').addEventListener('input', function (ev) {
    settings.ownerName = ev.target.value;
    save();
    $('profile-name').textContent = ownerName();
  });
  $('motto-input').addEventListener('input', function (ev) {
    settings.motto = ev.target.value;
    save();
    renderCover();
  });
  $('btn-export-pdf').addEventListener('click', exportPdf);
  $('btn-backup-export').addEventListener('click', exportBackup);
  $('btn-backup-import').addEventListener('click', importBackup);
  $('backup-file').addEventListener('change', function (ev) {
    var file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () { handleBackupText(String(reader.result || '')); };
    reader.onerror = function () { toast('That file could not be read'); };
    reader.readAsText(file);
  });
}
function addChecklistItem() {
  var input = $('plan-check-new');
  var text = input.value.trim();
  if (!text) return;
  planEd.checklist.push({ text: text, done: false });
  input.value = '';
  renderPlanChecklist();
  input.focus();
}

/* ---------------- init ---------------- */
purgeBin();
applySettings();
syncBars();
wire();
hydrateIcons();
renderCover();
renderEntries();
trackKeyboard();
updateFab();
