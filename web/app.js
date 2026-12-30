'use strict';
// Finds similar photos in an Immich album, lets a model on this computer suggest which to keep, and moves the rest
// to Immich's trash. It runs on Immich's own address and uses the visitor's Immich sign-in.

const BATCH = 12;                 // most photos in one request to the model; bigger sets run in rounds
const MOST_PIXELS = 4096 * 28 * 28; // what Muse Glimmer reads of one photo: 4096 tokens of 28 by 28 pixels. It would shrink anything bigger itself
const TRASH_BATCH = 100;          // most photos in one request to the trash
const SIGN_IN = '/auth/login?continue=' + encodeURIComponent(location.pathname);
const CRITERIA = `Reject for these, most serious first:
1. Eyes closed or half closed, when another photo in the set has them open
2. Blur, missed focus or camera shake
3. Far too dark or too bright
4. A finger or object over the lens, or a stranger in the way
5. An awkward expression, when another photo has a better one
6. Badly cropped faces

Keep the best photo of each distinct moment or pose. When photos are nearly identical, keep only the best one. In a group shot, judge everyone, not only the person in the middle.`;

// Material Design Icons, Apache 2.0
const ICONS = {
  photos:'M21,17H7V3H21M21,1H7A2,2 0 0,0 5,3V17A2,2 0 0,0 7,19H21A2,2 0 0,0 23,17V3A2,2 0 0,0 21,1M3,5H1V21A2,2 0 0,0 3,23H19V21H3M15.96,10.29L13.21,13.83L11.25,11.47L8.5,15H19.5L15.96,10.29Z',
  search:'M9.5,3A6.5,6.5 0 0,1 16,9.5C16,11.11 15.41,12.59 14.44,13.73L14.71,14H15.5L20.5,19L19,20.5L14,15.5V14.71L13.73,14.44C12.59,15.41 11.11,16 9.5,16A6.5,6.5 0 0,1 3,9.5A6.5,6.5 0 0,1 9.5,3M9.5,5C7,5 5,7 5,9.5C5,12 7,14 9.5,14C12,14 14,12 14,9.5C14,7 12,5 9.5,5Z',
  share:'M13.07 10.41A5 5 0 0 0 13.07 4.59A3.39 3.39 0 0 1 15 4A3.5 3.5 0 0 1 15 11A3.39 3.39 0 0 1 13.07 10.41M5.5 7.5A3.5 3.5 0 1 1 9 11A3.5 3.5 0 0 1 5.5 7.5M7.5 7.5A1.5 1.5 0 1 0 9 6A1.5 1.5 0 0 0 7.5 7.5M16 17V19H2V17S2 13 9 13 16 17 16 17M14 17C13.86 16.22 12.67 15 9 15S4.07 16.31 4 17M15.95 13A5.32 5.32 0 0 1 18 17V19H22V17S22 13.37 15.94 13Z',
  heart:'M12,21.35L10.55,20.03C5.4,15.36 2,12.27 2,8.5C2,5.41 4.42,3 7.5,3C9.24,3 10.91,3.81 12,5.08C13.09,3.81 14.76,3 16.5,3C19.58,3 22,5.41 22,8.5C22,12.27 18.6,15.36 13.45,20.03L12,21.35Z',
  heartO:'M12.1,18.55L12,18.65L11.89,18.55C7.14,14.24 4,11.39 4,8.5C4,6.5 5.5,5 7.5,5C9.04,5 10.54,6 11.07,7.36H12.93C13.46,6 14.96,5 16.5,5C18.5,5 20,6.5 20,8.5C20,11.39 16.86,14.24 12.1,18.55M16.5,3C14.76,3 13.09,3.81 12,5.08C10.91,3.81 9.24,3 7.5,3C4.42,3 2,5.41 2,8.5C2,12.27 5.4,15.36 10.55,20.03L12,21.35L13.45,20.03C18.6,15.36 22,12.27 22,8.5C22,5.41 19.58,3 16.5,3Z',
  album:'M6,19L9,15.14L11.14,17.72L14.14,13.86L18,19H6M6,4H11V12L8.5,10.5L6,12M18,2H6A2,2 0 0,0 4,4V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V4A2,2 0 0,0 18,2Z',
  toolbox:'M18 16H16V15H8V16H6V15H2V20H22V15H18V16M20 8H17V6C17 4.9 16.1 4 15 4H9C7.9 4 7 4.9 7 6V8H4C2.9 8 2 8.9 2 10V14H6V12H8V14H16V12H18V14H22V10C22 8.9 21.1 8 20 8M15 8H9V6H15V8Z',
  archive:'M20 21H4V10H6V19H18V10H20V21M3 3H21V9H3V3M5 5V7H19V5M10.5 11V14H8L12 18L16 14H13.5V11',
  lock:'M12,17C10.89,17 10,16.1 10,15C10,13.89 10.89,13 12,13A2,2 0 0,1 14,15A2,2 0 0,1 12,17M18,20V10H6V20H18M18,8A2,2 0 0,1 20,10V20A2,2 0 0,1 18,22H6C4.89,22 4,21.1 4,20V10C4,8.89 4.89,8 6,8H7V6A5,5 0 0,1 12,1A5,5 0 0,1 17,6V8H18M12,3A3,3 0 0,0 9,6V8H15V6A3,3 0 0,0 12,3Z',
  trash:'M9,3V4H4V6H5V19A2,2 0 0,0 7,21H17A2,2 0 0,0 19,19V6H20V4H15V3H9M7,6H17V19H7V6M9,8V17H11V8H9M13,8V17H15V8H13Z',
  sun:'M12,7A5,5 0 0,1 17,12A5,5 0 0,1 12,17A5,5 0 0,1 7,12A5,5 0 0,1 12,7M12,9A3,3 0 0,0 9,12A3,3 0 0,0 12,15A3,3 0 0,0 15,12A3,3 0 0,0 12,9M12,2L14.39,5.42C13.65,5.15 12.84,5 12,5C11.16,5 10.35,5.15 9.61,5.42L12,2M3.34,7L7.5,6.65C6.9,7.16 6.36,7.78 5.94,8.5C5.5,9.24 5.25,10 5.11,10.79L3.34,7M3.36,17L5.12,13.23C5.26,14 5.53,14.78 5.95,15.5C6.37,16.24 6.91,16.86 7.5,17.37L3.36,17M20.65,7L18.88,10.79C18.74,10 18.47,9.23 18.05,8.5C17.63,7.78 17.1,7.15 16.5,6.64L20.65,7M20.64,17L16.5,17.36C17.09,16.85 17.62,16.22 18.04,15.5C18.46,14.77 18.73,14 18.87,13.21L20.64,17M12,22L9.59,18.56C10.33,18.83 11.14,19 12,19C12.82,19 13.63,18.83 14.37,18.56L12,22Z',
  moon:'M17.75,4.09L15.22,6.03L16.13,9.09L13.5,7.28L10.87,9.09L11.78,6.03L9.25,4.09L12.44,4L13.5,1L14.56,4L17.75,4.09M21.25,11L19.61,12.25L20.2,14.23L18.5,13.06L16.8,14.23L17.39,12.25L15.75,11L17.81,10.95L18.5,9L19.19,10.95L21.25,11M18.97,15.95C19.8,15.87 20.69,17.05 20.16,17.8C19.84,18.25 19.5,18.67 19.08,19.07C15.17,23 8.84,23 4.94,19.07C1.03,15.17 1.03,8.83 4.94,4.93C5.34,4.53 5.76,4.17 6.21,3.85C6.96,3.32 8.14,4.21 8.06,5.04C7.79,7.9 8.75,10.87 10.95,13.06C13.14,15.26 16.1,16.22 18.97,15.95M17.33,17.97C14.5,17.81 11.7,16.64 9.53,14.5C7.36,12.31 6.2,9.5 6.04,6.68C3.23,9.82 3.34,14.64 6.35,17.66C9.37,20.67 14.19,20.78 17.33,17.97Z',
  check:'M21,7L9,19L3.5,13.5L4.91,12.09L9,16.17L19.59,5.59L21,7Z',
  restart:'M12,4C14.1,4 16.1,4.8 17.6,6.3C20.7,9.4 20.7,14.5 17.6,17.6C15.8,19.5 13.3,20.2 10.9,19.9L11.4,17.9C13.1,18.1 14.9,17.5 16.2,16.2C18.5,13.9 18.5,10.1 16.2,7.7C15.1,6.6 13.5,6 12,6V10.6L7,5.6L12,0.6V4M6.3,17.6C3.7,15 3.3,11 5.1,7.9L6.6,9.4C5.5,11.6 5.9,14.4 7.8,16.2C8.3,16.7 8.9,17.1 9.6,17.4L9,19.4C8,19 7.1,18.4 6.3,17.6Z',
  undo:'M13.5,7A6.5,6.5 0 0,1 20,13.5A6.5,6.5 0 0,1 13.5,20H10V18H13.5C16,18 18,16 18,13.5C18,11 16,9 13.5,9H7.83L10.91,12.09L9.5,13.5L4,8L9.5,2.5L10.92,3.91L7.83,7H13.5M6,18H8V20H6V18Z',
  cog:'M12,8A4,4 0 0,1 16,12A4,4 0 0,1 12,16A4,4 0 0,1 8,12A4,4 0 0,1 12,8M12,10A2,2 0 0,0 10,12A2,2 0 0,0 12,14A2,2 0 0,0 14,12A2,2 0 0,0 12,10M10,22C9.75,22 9.54,21.82 9.5,21.58L9.13,18.93C8.5,18.68 7.96,18.34 7.44,17.94L4.95,18.95C4.73,19.03 4.46,18.95 4.34,18.73L2.34,15.27C2.21,15.05 2.27,14.78 2.46,14.63L4.57,12.97L4.5,12L4.57,11L2.46,9.37C2.27,9.22 2.21,8.95 2.34,8.73L4.34,5.27C4.46,5.05 4.73,4.96 4.95,5.05L7.44,6.05C7.96,5.66 8.5,5.32 9.13,5.07L9.5,2.42C9.54,2.18 9.75,2 10,2H14C14.25,2 14.46,2.18 14.5,2.42L14.87,5.07C15.5,5.32 16.04,5.66 16.56,6.05L19.05,5.05C19.27,4.96 19.54,5.05 19.66,5.27L21.66,8.73C21.79,8.95 21.73,9.22 21.54,9.37L19.43,11L19.5,12L19.43,13L21.54,14.63C21.73,14.78 21.79,15.05 21.66,15.27L19.66,18.73C19.54,18.95 19.27,19.04 19.05,18.95L16.56,17.95C16.04,18.34 15.5,18.68 14.87,18.93L14.5,21.58C14.46,21.82 14.25,22 14,22H10M11.25,4L10.88,6.61C9.68,6.86 8.62,7.5 7.85,8.39L5.44,7.35L4.69,8.65L6.8,10.2C6.4,11.37 6.4,12.64 6.8,13.8L4.68,15.36L5.43,16.66L7.86,15.62C8.63,16.5 9.68,17.14 10.87,17.38L11.24,20H12.76L13.13,17.39C14.32,17.14 15.37,16.5 16.14,15.62L18.57,16.66L19.32,15.36L17.2,13.81C17.6,12.64 17.6,11.37 17.2,10.2L19.31,8.65L18.56,7.35L16.15,8.39C15.38,7.5 14.32,6.86 13.12,6.62L12.75,4H11.25Z',
  close:'M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z',
  left:'M15.41,16.58L10.83,12L15.41,7.41L14,6L8,12L14,18L15.41,16.58Z',
  right:'M8.59,16.58L13.17,12L8.59,7.41L10,6L16,12L10,18L8.59,16.58Z',
  menu:'M3,6H21V8H3V6M3,11H21V13H3V11M3,16H21V18H3V16Z',
  pause:'M14,19H18V5H14M6,19H10V5H6V19Z',
  wand:'M7.5,5.6L5,7L6.4,4.5L5,2L7.5,3.4L10,2L8.6,4.5L10,7L7.5,5.6M19.5,15.4L22,14L20.6,16.5L22,19L19.5,17.6L17,19L18.4,16.5L17,14L19.5,15.4M22,2L20.6,4.5L22,7L19.5,5.6L17,7L18.4,4.5L17,2L19.5,3.4L22,2M13.34,12.78L15.78,10.34L13.66,8.22L11.22,10.66L13.34,12.78M14.37,7.29L16.71,9.63C17.1,10 17.1,10.65 16.71,11.04L5.04,22.71C4.65,23.1 4,23.1 3.63,22.71L1.29,20.37C0.9,20 0.9,19.35 1.29,18.96L12.96,7.29C13.35,6.9 14,6.9 14.37,7.29Z',
  file:'M14,2L20,8V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V4A2,2 0 0,1 6,2H14M18,20V9H13V4H6V20H18M17,13V19H7L12,14L14,16M10,10.5A1.5,1.5 0 0,1 8.5,12A1.5,1.5 0 0,1 7,10.5A1.5,1.5 0 0,1 8.5,9A1.5,1.5 0 0,1 10,10.5Z',
  clock:'M12,20A8,8 0 0,0 20,12A8,8 0 0,0 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20M12,2A10,10 0 0,1 22,12A10,10 0 0,1 12,22C6.47,22 2,17.5 2,12A10,10 0 0,1 12,2M12.5,7V12.25L17,14.92L16.25,16.15L11,13V7H12.5Z',
  size:'M6,2H18A2,2 0 0,1 20,4V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V4A2,2 0 0,1 6,2M12,4A6,6 0 0,0 6,10C6,13.31 8.69,16 12.1,16L11.22,13.77C10.95,13.29 11.11,12.68 11.59,12.4L12.45,11.9C12.93,11.63 13.54,11.79 13.82,12.27L15.74,14.69C17.12,13.59 18,11.9 18,10A6,6 0 0,0 12,4M12,9A1,1 0 0,1 13,10A1,1 0 0,1 12,11A1,1 0 0,1 11,10A1,1 0 0,1 12,9M7,18A1,1 0 0,0 6,19A1,1 0 0,0 7,20A1,1 0 0,0 8,19A1,1 0 0,0 7,18M12.09,13.27L14.58,19.58L17.17,18.08L12.95,12.77L12.09,13.27Z',
  dims:'M17 4H20C21.1 4 22 4.9 22 6V8H20V6H17V4M4 8V6H7V4H4C2.9 4 2 4.9 2 6V8H4M20 16V18H17V20H20C21.1 20 22 19.1 22 18V16H20M7 18H4V16H2V18C2 19.1 2.9 20 4 20H7V18M16 10V14H8V10H16M18 8H6V16H18V8Z',
  save:'M2 12H4V17H20V12H22V17C22 18.11 21.11 19 20 19H4C2.9 19 2 18.11 2 17V12M12 15L17.55 9.54L16.13 8.13L13 11.25V2H11V11.25L7.88 8.13L6.46 9.55L12 15Z',
  open:'M14,3V5H17.59L7.76,14.83L9.17,16.24L19,6.41V10H21V3M19,19H5V5H12V3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V12H19V19Z',
  alert:'M12,2L1,21H23M12,6L19.53,19H4.47M11,10V14H13V10M11,16V18H13V16',
  compare:'M19,3H14V5H19V18L14,12V21H19A2,2 0 0,0 21,19V5C21,3.89 20.1,3 19,3M10,18H5L10,12M10,3H5C3.89,3 3,3.89 3,5V19A2,2 0 0,0 5,21H10V23H12V1H10V3Z',
  grip:'M18,16V13H15V22H13V2H15V11H18V8L22,12L18,16M2,12L6,16V13H9V22H11V2H9V11H6V8L2,12Z',
  calendar:'M9,10H7V12H9V10M13,10H11V12H13V10M17,10H15V12H17V10M19,3H18V1H16V3H8V1H6V3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5A2,2 0 0,0 19,3M19,19H5V8H19V19Z',
  back:'M20,11V13H8L13.5,18.5L12.08,19.92L4.16,12L12.08,4.08L13.5,5.5L8,11H20Z',
  link:'M4,1C2.89,1 2,1.89 2,3V7C2,8.11 2.89,9 4,9H1V11H13V9H10C11.11,9 12,8.11 12,7V3C12,1.89 11.11,1 10,1H4M4,3H10V7H4V3M3,13V18L3,20H10V18H5V13H3M14,13C12.89,13 12,13.89 12,15V19C12,20.11 12.89,21 14,21H11V23H23V21H20C21.11,21 22,20.11 22,19V15C22,13.89 21.11,13 20,13H14M14,15H20V19H14V15Z',
};

const S = { me:null, albums:[], pick:'', album:null, sets:[], model:false, last:{ connected:false, model:'' }, range:null, mode:'me', compare:false, finding:false, running:false, trashing:false, leaving:false, wipe:false, stop:null, filter:'all', times:[], undo:[], view:null };
const $ = id => document.getElementById(id);

// A set keeps your picks and the AI's apart. Which of the two counts depends on who picks: S.mode is 'me', 'ai' or 'both'.
class PhotoSet {
  constructor(photos) {
    this.photos = photos; this.key = photos.map(p => p.id.slice(0, 13)).sort().join(' ');
    this.forget(); this.final = null;             // final: the picks that were carried out, once it is trashed
  }
  forget() { Object.assign(this, { me:null, was:null, ai:null, hand:false, sure:true, doubt:'', busy:false, error:'', aiError:'' }); }   // hand: AI mode, but picked by you because the AI had not
  get marks() { return this.final || (S.mode === 'ai' ? this.ai : this.me) || {}; }
  get status() {
    if (this.final) return 'trashed';
    if (S.mode !== 'ai') return this.me ? 'done' : 'waiting';
    return this.busy ? 'running' : this.ai ? 'done' : this.aiError ? 'error' : 'waiting';
  }
}
const allKept = set => Object.fromEntries(set.photos.map(p => [p.id, { keep:true, why:'' }]));
const aiPicked = set => !!set.ai && !set.hand;
const unasked = set => !set.final && !aiPicked(set) && !(S.mode === 'ai' && set.hand);
// Picks you made by hand in AI mode become yours when that mode ends, so that the AI's answer can't replace them.
const toYours = set => { if (set.hand) Object.assign(set, { was:set.me, me:set.ai, ai:null, hand:false }); };
const most = () => Math.max(0, parseInt($('maxKeep').value, 10) || 0);
const skipped = set => S.mode !== 'me' && $('small').value === 'skip' && set.photos.length <= most() && !set.busy && unasked(set);      // you can still ask for one of these by itself
const aiMissing = set => unasked(set) && !skipped(set);
const aiSays = (set, p) => { const m = aiPicked(set) && set.ai[p.id]; return m ? { keep:m.mine ? !m.keep : m.keep, why:m.why } : null; };      // before you changed anything
const blind = () => S.mode === 'both' && !S.compare;      // the AI's picks stay hidden, so that yours are your own
const differ = set => set.me && aiPicked(set) && !set.final ? set.photos.filter(p => set.me[p.id].keep !== aiSays(set, p).keep) : [];

/* ---------- small helpers ---------- */
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', ICONS[name]); s.append(p); return s;
}
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.filter(k => k != null && k !== false && k !== ''));
  return e;
}
const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const megabytes = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e3) + ' KB';
const clock = s => s < 60 ? `${Math.max(1, Math.round(s))} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;
const say = text => { $('message').textContent = text; };
function warn(text, signIn = false) {
  $('alert').hidden = !text; $('alertText').textContent = text || ''; $('alertLink').hidden = !signIn; $('alertLink').href = SIGN_IN;
  const box = $('scroll').getBoundingClientRect(), at = $('alert').getBoundingClientRect();
  if (text && (at.top < box.top || at.top > box.bottom)) toast(text, { bad:true });      // the box is out of sight, further up
}
function toast(text, { bad = false, undo = null } = {}) {      // undo: the batch that this message is about
  const t = h('div', { className:'toast' + (bad ? ' bad' : '') }, h('span', {}, text), undo && h('button', { onclick:() => restore(undo) }, 'Undo'));
  if (undo) undo.toast = t;
  $('toasts').append(t); setTimeout(() => t.remove(), undo || bad ? 10000 : 5000);
}

/* ---------- talking to Immich ---------- */
class Fatal extends Error {}      // stops the whole run, not only one set
class SignedOut extends Fatal { constructor() { super('You were signed out of Immich. Your picks are safe. Sign in, then come back here and continue.'); } }

async function call(path, { method = 'GET', body, headers = {}, signal } = {}) {
  let r;
  try { r = await fetch(path, { method, signal, headers: body ? { ...headers, 'Content-Type':'application/json' } : headers, body: body && JSON.stringify(body) }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw Object.assign(new Fatal('Immich can’t be reached. Check your connection, then try again.'), { noAnswer:true }); }
  if (r.ok) return r;
  if (r.status === 401) throw new SignedOut();
  if (r.status >= 502) throw Object.assign(new Fatal(`Immich isn’t answering right now (${r.status}). Try again in a moment.`), { noAnswer:true });
  let why = await r.text();
  try { const j = JSON.parse(why); why = j.message || j.error || why; } catch {}
  why = `Immich said: ${(Array.isArray(why) ? why.join(', ') : String(why)).slice(0, 300) || 'error'} (${r.status})`;
  throw Object.assign(new Error(why), { status:r.status });
}
const getJson = async (path, opt) => (await call(path, opt)).json();
// Immich's service worker repeats its answer for an address for five minutes, a failed one too. So a photo that failed gets a new address.
const retries = new Map();
// Immich answers fullsize with the original where a browser can show it, but only when no edited version is asked for.
const photoUrl = (p, size = 'thumbnail') => `/api/assets/${encodeURIComponent(p.id)}/thumbnail?size=${size}&edited=${size !== 'fullsize' || !!p.edited}` + (p.hash ? `&c=${encodeURIComponent(p.hash)}` : '') + (retries.has(p.id) ? `&retry=${retries.get(p.id)}` : '');

// Someone else may have signed in from another tab. Their photos and these choices must not mix.
async function sameUser() {
  const me = await getJson('/api/users/me');
  if (S.me && me.id !== S.me.id) { S.leaving = true; location.reload(); throw new Fatal('A different person signed in to Immich. Reloading.'); }
  return me;
}
async function loadPhoto(p, size) {
  const img = new Image();        // load events, not decode(), which can wait for a tab in the background
  try { await new Promise((yes, no) => { img.onload = yes; img.onerror = no; img.src = photoUrl(p, size); }); }
  catch { retries.set(p.id, Date.now()); await sameUser(); throw new Error('A photo could not be loaded, so this set was skipped.'); }   // signed out is told apart from a bad photo
  return img;
}

// Photos can only ever go to Immich's trash. Caddy writes the real request, always with force: false, and the page
// has no other address that removes anything. With the trash turned off Immich would delete for good, so ask first.
async function moveToTrash(ids) {
  let f;
  try { f = await getJson('/api/server/features'); } catch (e) { e.noAnswer = false; throw e; }      // nothing was sent yet
  if (f.trash !== true) throw new Fatal('The trash is turned off in Immich, so photos would be deleted for good. Nothing was removed. An admin can turn it on under Administration, Settings, Trash.');
  await call('trash', { method:'DELETE', headers:{ 'X-Asset-Ids': ids.map(i => `"${i}"`).join(',') } });
}

/* ---------- saved in this browser, for this Immich user ---------- */
const store = {
  key: what => `similar-photos:${S.me.id}:${what}`,
  read(what) { try { return JSON.parse(localStorage.getItem(this.key(what))) || {}; } catch { return {}; } },
  write(what, value) { try { localStorage.setItem(this.key(what), JSON.stringify(value)); return true; } catch { return false; } },
  forget() { for (const k of Object.keys(localStorage)) if (k.startsWith(this.key('album-'))) localStorage.removeItem(k); },
};
function saveChoices() {
  const what = 'album-' + S.album.id, all = store.read(what);      // sets from other grouping options stay, for when you change back
  for (const s of S.sets) if (!s.final && (s.me || s.ai)) all[s.key] = { me:s.me, ai:s.ai, sure:s.sure, doubt:s.doubt, hand:s.hand }; else delete all[s.key];
  const ok = store.write(what, all);
  if (!ok && !S.full) toast('This browser’s storage is full, so your picks are not being saved. They are lost when you close this page.', { bad:true });
  S.full = !ok;
}
const OPTIONS = ['how', 'gap', 'alike', 'llm', 'effort', 'detail', 'atOnce', 'maxKeep', 'small', 'criteria'];
function saveOptions() { store.write('options', { ...Object.fromEntries(OPTIONS.map(k => [k, $(k).value])), ...S.last, album:S.pick, range:S.range, mode:S.mode, wipe:S.wipe }); }

/* ---------- start-up ---------- */
function theme(flip) {            // shares Immich's own light or dark setting
  let v = 'system';
  try { v = JSON.parse(localStorage.getItem('immich-ui-theme')) || v; } catch {}
  let dark = v === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : v === 'dark';
  if (flip) { dark = !dark; try { localStorage.setItem('immich-ui-theme', JSON.stringify(dark ? 'dark' : 'light')); } catch {} }
  document.documentElement.classList.toggle('dark', dark);
  $('theme').replaceChildren(icon(dark ? 'sun' : 'moon'));
}
function frame() {
  theme();
  const at = (href, name, i, here) => h('a', { href, className:here ? 'here' : '' }, icon(i), name);
  $('sidebar').append(at('/photos', 'Photos', 'photos'), at('/explore', 'Explore', 'search'), at('/sharing', 'Sharing', 'share'), h('p', {}, 'Library'),
    at('/favorites', 'Favorites', 'heartO'), at('/albums', 'Albums', 'album'), at('/utilities', 'Utilities', 'toolbox', true), at('/archive', 'Archive', 'archive'), at('/locked', 'Locked Folder', 'lock'), at('/trash', 'Trash', 'trash'));
  for (const [id, i] of Object.entries({ find:'search', reset:'restart', export:'save', openOptions:'cog', connect:'link', undo:'undo', closeOptions:'close', closeAlbums:'close', vClose:'back', vPrev:'left', vNext:'right', vOpen:'open', vWipe:'compare', vKeep:'check', vTrash:'trash' })) $(id).prepend(icon(i));
  $('criteria').value = CRITERIA; $('llm').value = 'http://127.0.0.1:8080';
}
function drawAvatar() {
  const { id, name, profileImagePath, profileChangedAt } = S.me;
  $('avatar').title = name; $('avatar').textContent = (name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  if (profileImagePath) { const img = h('img', { alt:'', onload:() => $('avatar').replaceChildren(img), src:`/api/users/${id}/profile-image?updatedAt=${encodeURIComponent(profileChangedAt)}` }); }
}

/* ---------- the album picker: covers by month, newest first, like Immich's own albums page ---------- */
const dates = o => new Intl.DateTimeFormat(undefined, { timeZone:'UTC', ...o });
const newest = a => Date.parse(a.endDate) || 0;      // the date of an album's last photo; empty albums have none
function cover(a) {
  const none = () => h('span', { className:'cover' }, icon('album'));
  if (!a.albumThumbnailAssetId) return none();
  const img = h('img', { className:'cover', alt:'', loading:'lazy', draggable:false, onerror:() => img.replaceWith(none()) });
  img.src = photoUrl({ id:a.albumThumbnailAssetId }); return img;
}
function albumFacts(a) {
  const from = Date.parse(a.startDate) || newest(a), owner = a.albumUsers?.[0]?.user;
  return [newest(a) && dates({ day:'numeric', month:'short', year:'numeric' }).formatRange(from, newest(a)), plural(a.assetCount ?? 0, 'item'),
    owner && owner.id !== S.me.id ? `Shared by ${owner.name}` : a.shared && 'Shared'].filter(Boolean);
}
function drawPicked() {
  const a = S.albums.find(a => a.id === S.pick), [face, name, facts] = a ? [cover(a), a.albumName || 'Untitled', albumFacts(a).join(' • ')]
    : S.pick === DATES ? [h('span', { className:'cover' }, icon('calendar')), rangeName(S.range), 'All your photos from these days'] : [];
  $('album').replaceChildren(...(name ? [face, h('span', { className:'grow' }, h('b', {}, name), h('small', {}, facts))] : [h('span', { className:'grow' }, 'Choose an album or dates')]), icon('right'));
}
function drawAlbums() {
  const want = $('albumSearch').value.trim().toLowerCase(), months = new Map();
  for (const a of S.albums) if (a.albumName.toLowerCase().includes(want)) {
    const m = newest(a) ? dates({ month:'long', year:'numeric' }).format(newest(a)) : 'No photos yet';
    months.set(m, [...(months.get(m) || []), a]);
  }
  $('albumList').replaceChildren(...[...months].map(([m, list]) => h('section', {}, h('h3', {}, m, h('small', {}, plural(list.length, 'album'))),
    h('div', { className:'covers' }, ...list.map(a => h('button', { type:'button', className:'album', disabled:!a.assetCount, 'aria-pressed':String(a.id === S.pick), 'data-album':a.id, onclick:() => picked(a.id) },
      cover(a), h('b', { title:a.albumName }, a.albumName || 'Untitled'), ...albumFacts(a).map(t => h('small', {}, t))))))));
  if (!months.size) $('albumList').append(h('p', { className:'empty' }, 'No albums found'));
}
function picked(id) { S.pick = id; $('albums').close(); $('find').disabled = false; drawPicked(); saveOptions(); $('find').focus(); }
function openAlbums() {
  $('albumSearch').value = ''; drawAlbums(); $('from').value = S.range?.from || ''; $('to').value = S.range?.to || ''; drawDates();
  showTab(S.pick === DATES || !S.albums.length ? 'dates' : 'album'); $('albums').showModal();
  const now = $('albumList').querySelector('[aria-pressed=true]'); if (now && !$('albumTab').hidden) { now.focus(); now.scrollIntoView({ block:'center' }); }
}
function showTab(tab) {
  $('albumTab').hidden = tab !== 'album'; $('datesTab').hidden = tab !== 'dates';
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
}

/* ---------- or a range of dates: days as they were where the photo was taken, the way Immich shows them ---------- */
const DATES = 'dates';
const DAY = 864e5;
const isDay = d => /^\d{4}-\d\d-\d\d$/.test(d || '') && !isNaN(Date.parse(d));
const rangeName = ({ from, to }) => dates({ day:'numeric', month:'short', year:'numeric' }).formatRange(Date.parse(from), Date.parse(to));
function presets() {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), d = now.getDate(), day = (...a) => new Date(Date.UTC(...a)).toISOString().slice(0, 10), today = day(y, m, d);
  return [['Today', today, today], ['Last 7 days', day(y, m, d - 6), today], ['Last 30 days', day(y, m, d - 29), today], ['This month', day(y, m, 1), today], ['Last month', day(y, m - 1, 1), day(y, m, 0)], ['This year', day(y, 0, 1), today]];
}
function drawDates() {
  const from = $('from').value, to = $('to').value;
  $('presets').replaceChildren(...presets().map(([name, a, b]) => h('button', { type:'button', 'aria-pressed':String(a === from && b === to), onclick:() => { $('from').value = a; $('to').value = b; drawDates(); } }, name)));
  $('useDates').disabled = !isDay(from) && !isDay(to);
}
function pickDates() {             // one date alone means that day; the two may be given either way round
  const [from, to] = [$('from').value || $('to').value, $('to').value || $('from').value].sort();
  S.range = { from, to }; picked(DATES);
}
async function boot() {
  frame();
  try {
    S.me = await sameUser(); drawAvatar(); document.body.hidden = false;
    const old = store.read('options');
    for (const k of OPTIONS) if (old[k] != null) { const was = $(k).value; $(k).value = old[k]; if ($(k).selectedIndex === -1) $(k).value = was; }
    S.last = { connected:!!old.connected, model:old.model || '' };
    S.mode = old.mode || (old.connected ? 'ai' : 'me');      // whoever used the AI before there was a choice keeps it
    S.wipe = !!old.wipe; drawMode(); drawModel(false); if (S.last.connected && (S.mode !== 'me' || evaluating)) connect(true);   // only then: a first visit should not set off a permission question
    S.albums = (await getJson('/api/albums')).sort((a, b) => newest(b) - newest(a) || a.albumName.localeCompare(b.albumName));
    if (isDay(old.range?.from) && isDay(old.range?.to)) S.range = old.range;
    if (S.albums.some(a => a.id === old.album) || (old.album === DATES && S.range)) S.pick = old.album;
    drawPicked(); $('album').disabled = false; $('find').disabled = !S.pick; if (evaluating) { drawEvaluation(); drawResults(); }
    if ((await getJson('/api/server/features')).trash !== true) warn('The trash is turned off in Immich, so this tool can’t remove photos. You can still look for similar ones.');
  } catch (e) {
    if (e instanceof SignedOut && !S.me) return location.replace(SIGN_IN);      // nothing has been shown yet; Immich's login leads back here
    document.body.hidden = false; warn(e.message, e instanceof SignedOut);
  }
}

/* ---------- find the sets ---------- */
async function readPhotos(which) {
  const all = new Map();
  for (let page = 1; page;) {
    const { assets } = await getJson('/api/search/metadata', { method:'POST', body:{ ...which, page, size:1000, withExif:true } });
    assets.items.forEach(a => all.set(a.id, a));
    say(`Reading your photos: ${plural(all.size, 'photo')}`);
    page = Number(assets.nextPage) || 0;
  }
  return all;
}
// Immich searches by the moment a photo was taken, which abroad can fall on another day than its own date. So ask for a day more on both sides.
async function photosFrom({ from, to }) {
  const all = await readPhotos({ takenAfter:new Date(Date.parse(from) - DAY).toISOString(), takenBefore:new Date(Date.parse(to) + 2 * DAY).toISOString(), visibility:'timeline' });
  for (const [id, a] of all) { const day = String(a.localDateTime).slice(0, 10); if (day < from || day > to || !mine(a)) all.delete(id); }
  return all;
}
const usable = a => a.type === 'IMAGE' && !a.isTrashed && !a.isOffline;
const mine = a => !a.ownerId || a.ownerId === S.me.id;
// A tiny 8 by 8 colour version with the overall brightness taken out, so a dark or blurred twin still matches.
async function sketch(p) {
  const img = await loadPhoto(p, 'thumbnail'), g = h('canvas', { width:8, height:8 }).getContext('2d', { willReadFrequently:true });
  g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, 8, 8);
  const d = g.getImageData(0, 0, 8, 8).data, v = [];
  for (let i = 0; i < d.length; i += 4) v.push(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
  const mean = v.reduce((x, y) => x + y) / v.length;
  return v.map(x => x - mean);
}
const apart = (a, b) => a.reduce((t, x, i) => t + Math.abs(x - b[i]), 0) / a.length;

async function pairsByTime(photos) {
  const gap = +$('gap').value * 1000, limit = +$('alike').value, list = photos.map(a => ({ id:a.id, hash:a.thumbhash, t:Date.parse(a.localDateTime) })).filter(p => p.t).sort((a, b) => a.t - b.t);
  const near = [];
  for (let i = 1; i < list.length; i++) for (let j = i - 1; j >= Math.max(0, i - 4) && list[i].t - list[j].t <= gap; j--) near.push([list[j], list[i]]);
  const todo = [...new Set(near.flat())], looks = new Map(); let next = 0, seen = 0;
  await Promise.all(Array.from({ length:8 }, async () => {
    while (next < todo.length) {
      const p = todo[next++];
      try { looks.set(p.id, await sketch(p)); } catch (e) { if (e instanceof Fatal) throw e; }
      if (++seen % 10 === 0) say(`Comparing photos taken close together: ${seen} of ${todo.length}`);
    }
  }));
  if (looks.size < todo.length) toast(`${plural(todo.length - looks.size, 'photo')} could not be loaded and ${todo.length - looks.size === 1 ? 'was' : 'were'} not compared.`, { bad:true });
  return near.filter(([a, b]) => looks.has(a.id) && looks.has(b.id) && apart(looks.get(a.id), looks.get(b.id)) <= limit).map(([a, b]) => [a.id, b.id]);
}
async function find() {
  if (S.finding || S.running || S.trashing) return;
  S.finding = true; warn(''); $('find').disabled = $('album').disabled = true; drawStatus();
  try {
    await sameUser(); saveOptions();
    const byDate = S.pick === DATES, range = S.range, picked = { id:S.pick, name:byDate ? rangeName(range) : S.albums.find(a => a.id === S.pick).albumName }, album = byDate ? await photosFrom(range) : await readPhotos({ albumIds:[picked.id] }), how = $('how').value, total = album.size;
    let others = 0;
    for (const [id, a] of album) if (!usable(a)) album.delete(id); else if (!mine(a)) { album.delete(id); others++; }
    const root = new Map(), top = id => { while (root.has(id)) id = root.get(id); return id; };
    const join = (a, b) => { a = top(a); b = top(b); if (a !== b) root.set(a, b); };
    if (how !== 'time') for (const g of await getJson('/api/duplicates')) {
      const here = g.assets.filter(a => album.has(a.id));
      here.slice(1).forEach(a => join(here[0].id, a.id));
    }
    if (how !== 'immich') for (const [a, b] of await pairsByTime([...album.values()])) join(a, b);
    const groups = new Map();
    for (const a of album.values()) { const k = top(a.id); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); }
    S.album = picked; S.sets = []; S.times = []; S.filter = 'all'; S.compare = false;
    const saved = store.read('album-' + picked.id), order = (a, b) => String(a.localDateTime).localeCompare(String(b.localDateTime)) || a.id.localeCompare(b.id);
    for (const g of [...groups.values()].filter(g => g.length > 1).map(g => g.sort(order)).sort((a, b) => order(a[0], b[0]))) {
      const photos = g.map(a => ({ id:a.id, hash:a.thumbhash, file:a.originalFileName, bytes:a.exifInfo?.fileSizeInByte || 0, fav:!!a.isFavorite, edited:!!a.isEdited, pixels:a.width * a.height || 0, dims:a.width && a.height ? `${a.width} × ${a.height}` : '', when:Date.parse(a.localDateTime) || 0 }));
      const set = new PhotoSet(photos); let old = saved[set.key]; const whole = m => m && photos.every(p => m[p.id]) ? m : null;
      if (old?.marks) old = Object.values(old.marks).some(m => m.why) ? { ai:old.marks, sure:old.sure } : { me:old.marks };      // saved before picks were kept apart
      if (old) { set.me = whole(old.me); set.ai = whole(old.ai) && keepFavorites(photos, old.ai); set.sure = old.sure !== false; set.doubt = old.doubt || ''; set.hand = !!old.hand; if (S.mode !== 'ai') toYours(set); }
      S.sets.push(set);
    }
    const n = S.sets.reduce((t, s) => t + s.photos.length, 0), back = S.sets.filter(s => s.status === 'done').length;
    say(`${S.sets.length ? `${plural(n, 'photo')} in ${plural(S.sets.length, 'set')}, out of ${total.toLocaleString()}${byDate ? ` from ${picked.name}` : ' in the album'}.` : ''}${back ? ` ${plural(back, 'set')} already picked last time.` : ''}${others ? ` Left out ${plural(others, 'photo')} that belong${others === 1 ? 's' : ''} to other people.` : ''}`.trim());
    $('empty').textContent = 'No similar photos found. Under Options, try a longer gap or a looser match.';
  } catch (e) { say(''); warn(e.message, e instanceof SignedOut); }
  S.finding = false; $('album').disabled = $('find').disabled = false; drawAll();
}

/* ---------- the model on this computer ---------- */
function llm() {                  // only this computer; the page's security policy refuses anything else too
  let u; try { u = new URL($('llm').value.trim()); } catch {}
  if (!u || u.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(u.hostname)) throw new Error('The model’s address must be on this computer, such as http://127.0.0.1:8080');
  return u.origin + '/v1';
}
const LLM_HELP = () => `The model at ${$('llm').value} can’t be reached. Check that:
• it is running and has finished loading
• its settings allow requests from ${location.origin} (often called CORS or allowed origins)
• this browser may reach your local network, if it asked`;
async function askModel(path, opt = {}) {
  const base = llm();
  let r;
  try { r = await fetch(base + path, { ...opt, credentials:'omit', referrerPolicy:'no-referrer' }); }
  catch (e) { if (e.name === 'AbortError') throw e; drawModel(false, true); throw new Fatal(LLM_HELP()); }
  if (r.ok) return r;
  let why = await r.text(); try { const j = JSON.parse(why); why = j.error?.message || j.message || j.error || why; } catch {}
  throw Object.assign(new Error(`The model said: ${String(why).slice(0, 300)} (${r.status})`), { status:r.status });
}
async function connect(quiet = false) {
  const wanted = S.last.model; $('connect').disabled = true;
  try {
    const d = await (await askModel('/models')).json(), ids = (d.data || []).map(m => m.id).filter(Boolean);
    if (!ids.length) throw new Error('The model server answered, but it has no model loaded.');
    $('model').replaceChildren(...ids.map(i => h('option', { value:i }, i))); $('model').disabled = false;
    if (ids.includes(wanted)) $('model').value = wanted;
    S.last = { connected:true, model:$('model').value }; drawModel(true); if (!quiet) { warn(''); saveOptions(); }
  } catch (e) { drawModel(false, true); if (!quiet) warn(e.message); }
  $('connect').disabled = false; refresh();
}
function drawModel(ok, bad = false) {
  S.model = ok; $('modelDot').className = 'dot' + (ok ? ' ok' : bad ? ' bad' : '');
  $('modelName').textContent = ok ? $('model').value : bad ? 'Model not reachable' : 'No model connected';
  $('modelHint').textContent = ok ? 'Running on this computer' : 'The AI is a vision model that runs on this computer. Your photos go nowhere else.';
  $('connect').lastChild.textContent = ok ? 'Check again' : 'Connect';
}
// A browser can't open HEIC, but the model's server may. So that goes there untouched; if it is refused, the preview goes instead.
async function untouched(p) {
  const blob = await (await call(`original/${encodeURIComponent(p.id)}`)).blob();
  return new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result); r.onerror = () => no(new Error('A photo could not be read, so this set was skipped.')); r.readAsDataURL(blob); });
}
const isHeic = p => /\.(heic|heif|hif)$/i.test(p.file);
async function picture(p) {
  const full = $('detail').value === 'original'; let img;
  if (full && isHeic(p) && !p.edited && !S.noHeic) {
    try { return await untouched(p); }
    catch (e) {                    // the preview will do. Immich gives a reason with its 404; an empty one is from Caddy, which has no rule for it then
      if (e instanceof Fatal) throw e;
      if (e.status === 404 && e.message.includes('said: error') && !S.noHeic) { S.noHeic = true; toast('HEIC originals can’t be fetched, so those photos go at preview size. Caddy is still using an older cleaner.caddy: reload or restart it.', { bad:true }); }
    }
  }
  try { img = await loadPhoto(p, full ? 'fullsize' : 'preview'); } catch (e) { if (!full || e instanceof Fatal) throw e; img = await loadPhoto(p, 'preview'); }
  const w = img.naturalWidth, t = img.naturalHeight, k = Math.min(1, full ? Math.sqrt(MOST_PIXELS / (w * t)) : +$('detail').value / Math.max(w, t));
  if (full && w * t < Math.min(MOST_PIXELS, p.pixels) * .9) S.smaller.add(p.id);
  const c = h('canvas', { width:Math.floor(w * k), height:Math.floor(t * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .88);
}
// Photos are made ready ahead of time, so that the model never waits for them: while it looks at one part, the next one loads.
const prepared = new Map();       // a few parts' worth, oldest out first
const MOST_HELD = 150e6;          // characters; originals are large
const partsOf = pool => { const n = Math.ceil(pool.length / BATCH); return Array.from({ length:n }, (_, i) => pool.slice(Math.floor(i * pool.length / n), Math.floor((i + 1) * pool.length / n))); };
async function prepare(photos) {
  const urls = []; let at = 0;
  await Promise.all(Array.from({ length:4 }, async () => {
    while (at < photos.length) {
      const i = at++, p = photos[i], key = $('detail').value + p.id;
      if (!prepared.has(key)) { const job = picture(p); prepared.set(key, job); job.then(u => { job.size = u.length; }, () => prepared.delete(key)); }
      const held = [...prepared.values()].reduce((n, j) => n + (j.size || 0), 0); if (prepared.size > BATCH * (2 + +$('atOnce').value) || (held > MOST_HELD && prepared.size > 1)) for (const old of prepared.keys()) if (old !== key) { prepared.delete(old); break; }
      urls[i] = await prepared.get(key);
    }
  }));
  return urls;
}
const SCHEMA = { type:'object', additionalProperties:false, required:['photos', 'doubt'], properties:{
  photos:{ type:'array', items:{ type:'object', additionalProperties:false, required:['number', 'reason', 'keep'],
    properties:{ number:{ type:'integer' }, reason:{ type:'string' }, keep:{ type:'boolean' } } } }, doubt:{ type:'string' } } };      // no separate yes or no for being sure: it could contradict the reason

function check(text, numbers, max) {
  let d;
  text = text.slice(text.lastIndexOf('</think>') + 1);      // some models put their thinking, braces and all, in the answer
  try { d = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch { throw new Error('the answer was not valid JSON'); }
  const list = Array.isArray(d.photos) ? d.photos : [], seen = new Set(list.map(p => p?.number));
  if (list.length !== numbers.length || numbers.some(n => !seen.has(n))) throw new Error(`the answer must list photo ${numbers.join(', ')} exactly once each`);
  if (list.some(p => typeof p.keep !== 'boolean' || !String(p.reason || '').trim())) throw new Error('every photo needs keep and a reason');
  const kept = list.filter(p => p.keep).length;
  if (!kept) throw new Error('at least one photo must be kept');
  if (max && kept > max) throw new Error(`keep at most ${max}`);
  return d;
}
// Whether an error is about opening a photo, and not about the length, a busy server or the answer's format.
const cantRead = e => e.status >= 400 && e.status !== 429 && e.status !== 503 && /image|picture|photo|heic|heif|media|mime|unknown format/i.test(e.message) && /read|decod|encod|open|load|identif|support|invalid|format|process/i.test(e.message)
  && !/response_format|json|schema|reasoning|context|token|busy|waiting|larger than|too (long|large|many|big)/i.test(e.message);
async function stream(messages, signal) {
  const body = { model:$('model').value, messages, stream:true, temperature:.3, max_tokens:12000 };
  const extra = { reasoning_effort:$('effort').value, response_format:{ type:'json_schema', json_schema:{ name:'choices', schema:SCHEMA } } };
  const post = b => askModel('/chat/completions', { method:'POST', signal, headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(b) });
  let r;
  try { r = await post({ ...body, ...extra }); }
  catch (e) { if ((e.status !== 400 && e.status !== 422) || cantRead(e)) throw e; r = await post(body); }   // some servers refuse the extras; the answer is checked either way
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', out = '', end = '';
  for (;;) {
    const { value, done } = await rd.read();
    buf += done ? '\n' : dec.decode(value, { stream:true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const l of lines) {
      if (!l.startsWith('data:') || l.includes('[DONE]')) continue;
      let j; try { j = JSON.parse(l.slice(5)); } catch { continue; }
      if (j.error) throw new Error(j.error.message || 'the model reported an error');
      const c = j.choices?.[0]; if (!c) continue;
      if (c.delta?.content) out += c.delta.content;      // its thinking comes separately and is left out
      if (c.finish_reason) end = c.finish_reason;
    }
    if (done) break;
  }
  if (end === 'length') throw new Error('The answer was cut off. Try less thinking.');
  return out;
}
function drawLive() {
  const now = S.sets.filter(s => s.busy), names = now.map(s => S.sets.indexOf(s) + 1);
  $('live').textContent = now.length > 1 ? `The AI is looking at sets ${names.join(', ')}` : now.length ? `The AI is looking at set ${names[0]}` : '';
}
async function decide(photos, numbers, max, signal, after) {
  // Numbers only, the ones you see on the cards: IDs get miscopied, and file names bias the answer.
  const content = [{ type:'text', text:`These ${photos.length} photos were grouped automatically because they look alike or were taken moments apart. Decide for each one: keep or reject. If a photo shows a different subject or scene from the others, it was grouped by mistake: keep it.

${$('criteria').value.trim()}

${max ? `Keep at most ${max}. ` : ''}Always keep at least one. Look at every photo and compare them with each other.

Answer in JSON: {"photos":[{"number":1,"reason":"...","keep":true}],"doubt":""}. For each photo give its number, a reason of one short sentence about what is visible in that photo, and keep as true or false. If they are truly alike and you can't tell which is best, say why in doubt, in one short sentence that names the photos by number. If you are sure, leave doubt empty.` }];
  const urls = await prepare(photos), raw = urls.some(u => !u.startsWith('data:image/jpeg')); signal.throwIfAborted();
  urls.forEach((url, i) => content.push({ type:'text', text:`Photo ${numbers[i]}:` }, { type:'image_url', image_url:{ url } }));
  const soon = after(); if (soon) prepare(soon).catch(() => {});      // a photo that fails here is tried again when its turn comes
  const messages = [{ role:'user', content }];
  for (let attempt = 1; ; attempt++) {
    let text;
    try { text = await stream(messages, signal); }
    catch (e) {
      if (!raw || signal.aborted || !cantRead(e)) throw e;      // perhaps it can't open HEIC: once more with previews, and no more HEIC in this run
      if (!S.noHeic) { S.noHeic = true; prepared.clear(); toast('The model’s server didn’t take HEIC photos, so they go at preview size. The README says how to teach Basalt.', { bad:true }); }
      return decide(photos, numbers, max, signal, after);
    }
    try { return check(text, numbers, max); }
    catch (e) {
      if (attempt === 2) throw new Error('No usable answer: ' + e.message);
      messages.push({ role:'assistant', content:text || '(empty)' }, { role:'user', content:`That can't be used: ${e.message}. Answer again.` });
    }
  }
}
// Favorites are only rejected by you: a rejection with a reason that you didn't change came from the model.
function keepFavorites(photos, marks) {
  for (const p of photos) { const m = marks[p.id]; if (p.fav && !m.keep && m.why && !m.mine) marks[p.id] = { keep:true, why:`Kept because it’s a favorite. The AI said: ${m.why}` }; }
  return marks;
}
// Models like to fill in every field: "None.", "No doubt, photo 2 is the sharpest."
const noDoubt = t => /^(none|no|nope|n\/a|null|sure|-)\W*$/i.test(t) || (/^((there )?(is |are |’s |'s )?(no|not any|without( any)?) (real |major |significant )?(doubts?|uncertainty|hesitation)|i(’|'| a)m (very |quite )?(sure|certain|confident))\b/i.test(t) && !/\b(but|however|though|although|except)\b/i.test(t));
async function judge(set, signal, after) {
  const max = most(), marks = {};
  let pool = set.photos, sure = true; const doubts = [];
  for (;;) {
    const parts = partsOf(pool), next = [];
    for (const [i, part] of parts.entries()) {
      const d = await decide(part, part.map(p => set.photos.indexOf(p) + 1), max && parts.length > 1 ? Math.min(max, part.length - 1) : max, signal, () => parts[i + 1] || after());
      const why = String(d.doubt || '').trim(); if (why && !noDoubt(why)) { sure = false; doubts.push(why); }
      for (const m of d.photos) marks[set.photos[m.number - 1].id] = { keep:m.keep, why:String(m.reason).trim() };
      next.push(...part.filter(p => marks[p.id].keep));
    }
    if (parts.length === 1 || next.length < 2 || next.length === pool.length) break;
    pool = next;                  // winners of each round meet in the next one
  }
  return { marks:keepFavorites(set.photos, marks), sure, doubt:doubts.join(' ') };
}

/* ---------- the run ---------- */
async function run(only) {
  const list = only ? [only] : [...S.sets.filter(s => aiMissing(s) && !s.aiError), ...S.sets.filter(s => aiMissing(s) && s.aiError)];      // failed ones last, so they can't block the rest
  if (!list.length || S.finding || S.running || S.trashing) return;
  if (!S.model) { await connect(); if (!S.model) return; }
  S.running = true; S.stop = new AbortController(); const { signal } = S.stop;
  warn(''); say(''); $('live').hidden = false; $('find').disabled = $('album').disabled = true; refresh();
  let failed = 0, stopped = false, at = 0; S.smaller = new Set(); S.noHeic = false;
  const wanted = s => !s.final && !s.busy && (only || aiMissing(s));      // sets handled by hand while the AI was busy drop out
  const upNext = () => list.slice(at).find(wanted);
  const worker = async () => {
    while (at < list.length && !signal.aborted && !stopped) {
      const set = list[at++]; if (!wanted(set)) continue;
      Object.assign(set, { busy:true, aiError:'' }); drawSet(set); drawStatus(); drawLive();
      const t0 = performance.now();
      try {
        const who = sameUser(); who.catch(() => {});      // asked alongside, so the model needn't wait for it
        const { marks, sure, doubt } = await judge(set, signal, () => { const s = upNext(); return s && partsOf(s.photos)[0]; });
        Object.assign(set, { ai:marks, sure, doubt, hand:false }); failed = 0;
        S.times.push((performance.now() - t0) / 1000 / set.photos.length / workers); saveChoices(); await who;      // last, so that a finished answer is kept even if the sign-in just ended
      } catch (e) {
        if (signal.aborted) {}
        else if (e instanceof Fatal) { if (!stopped) warn(e.message, e instanceof SignedOut); stopped = true; }
        else { set.aiError = e.message; if (++failed >= 3 && !stopped) { warn('Stopped after three failed sets in a row. The last one: ' + e.message); stopped = true; } }
      }
      set.busy = false; drawSet(set); drawStatus();
      drawLive();
    }
  };
  const workers = Math.min(+$('atOnce').value || 1, list.length);
  await Promise.all(Array.from({ length:workers }, worker));
  if (!only && !signal.aborted && !stopped) toast(blind() ? 'The AI has picked. Finish your own picks, then compare.' : 'Finished. Look through the sets and change anything you disagree with.');
  if (S.smaller.size) toast(`${plural(S.smaller.size, 'photo')} went at preview size, because Immich has no full-size version. An admin can turn that on in Immich’s image settings.`);
  prepared.clear(); S.running = false; S.stop = null; $('live').hidden = true; $('album').disabled = $('find').disabled = false;
  document.title = 'Similar photos'; refresh();
}

/* ---------- drawing ---------- */
const out = s => s.photos.filter(p => s.marks[p.id] && !s.marks[p.id].keep);
const kept = s => s.photos.filter(p => s.marks[p.id]?.keep);
const ready = s => !blind() && s.status === 'done' && out(s).length > 0 && kept(s).length > 0;
const problem = s => s.error || (S.mode !== 'me' && !s.final && s.aiError) || '';
const unsure = s => !s.sure && aiPicked(s) && !s.final && (S.mode === 'ai' || S.compare);
const FILTERS = {
  all:['All', () => true], waiting:['Not picked yet', s => (s.status === 'waiting' && !(S.mode === 'ai' && skipped(s))) || s.status === 'running'], skipped:['Skipped', skipped], ready:['Ready to trash', ready], differ:['You differ', s => S.compare && differ(s).length > 0],
  look:['Worth a look', s => !!problem(s) || unsure(s) || (s.status === 'done' && !kept(s).length)], clean:['Keeping all', s => s.status === 'done' && !out(s).length], trashed:['Trashed', s => s.status === 'trashed'],
};
function tile(set, p, i) {
  const m = set.marks[p.id], fixed = set.status === 'trashed' || set.status === 'running', ai = S.compare && !set.final ? aiSays(set, p) : null, apart = !!(ai && m && ai.keep !== m.keep);
  const say = keep => keep ? 'Keep' : 'Trash', chip = (text, keep) => h('span', { className:'chip' + (keep ? ' yes' : '') }, text);
  const chips = ai ? (m && !apart ? [chip(`Both: ${say(m.keep).toLowerCase()}`, m.keep)] : [chip(`AI: ${say(ai.keep).toLowerCase()}`, ai.keep), m && chip(`You: ${say(m.keep).toLowerCase()}`, m.keep)])
    : [set.final && !m.keep && chip('In the trash', false)];
  const why = ai ? ai.why : m?.why, by = ai ? 'The AI said:' : m?.mine ? 'You changed this. The AI said:' : '';
  return h('div', { className:'photo' + (m ? (m.keep ? ' keep' : ' trash') : '') + (apart ? ' differ' : '') },
    h('div', { className:'shot' },
      h('button', { className:'open', title:'View', 'aria-label':`View ${p.file}`, 'data-focus':'view' + p.id, onclick:() => view(set, i) },
        h('img', { loading:'lazy', src:photoUrl(p), alt:'', draggable:false }), ...chips),
      h('span', { className:'nr' }, String(i + 1)),
      p.fav && h('span', { className:'fav', title:'Favorite' }, icon('heart'))),
    !set.final && h('div', { className:'choice' }, ...[true, false].map(keep => h('button', { className:keep ? 'yes' : '', disabled:fixed, 'aria-pressed':String(m?.keep === keep), 'aria-label':`${say(keep)} ${p.file}`, 'data-focus':say(keep) + p.id, onclick:() => pick(set, p, keep) }, icon(keep ? 'check' : 'trash'), say(keep)))),
    h('div', { className:'info' },
      why && h('p', {}, by && h('small', {}, by), why),
      ...[['file', p.file], ['size', p.bytes && megabytes(p.bytes)], ['dims', p.dims], ['clock', p.when && new Date(p.when).toLocaleString(undefined, { timeZone:'UTC', dateStyle:'medium', timeStyle:'medium' })]].filter(x => x[1]).map(([i, t]) => h('div', {}, icon(i), h('span', {}, t)))));
}
function card(set) {
  const n = S.sets.indexOf(set) + 1, r = out(set).length, k = kept(set).length, { status } = set, free = status !== 'trashed' && status !== 'running', d = differ(set).length, picked = aiPicked(set);
  const facts = [{ waiting:S.mode === 'ai' ? skipped(set) ? `Skipped, no more than ${plural(most(), 'photo')}` : 'Not picked yet' : 'You haven’t picked yet', running:'The AI is looking…', error:'', trashed:`${plural(r, 'photo')} moved to trash`, done:r ? `Keep ${k}, trash ${r}` : 'Keeping all' }[status]];
  if (S.mode === 'both' && !set.final) facts.push(set.busy ? 'The AI is looking…' : !picked ? skipped(set) ? 'The AI skips this one' : 'No AI picks yet' : !S.compare ? 'The AI has picked' : !set.me ? '' : d ? `You differ on ${plural(d, 'photo')}` : 'You agree');
  const flags = [problem(set), status === 'done' && !k && 'Keep at least one photo', unsure(set) && 'The AI wasn’t sure' + (set.doubt ? ': ' + set.doubt : '. Ask again to hear why')];
  return h('article', { className:'set ' + status, id:'set-' + n },
    h('div', { className:'head' },
      h('div', {}, h('div', { className:'medium' }, `Set ${n}`), h('div', { className:'small muted' }, facts.filter(Boolean).join(' • '), ...flags.filter(Boolean).map((f, i) => h('span', { className:'flag' }, (i || facts.some(Boolean) ? ' • ' : '') + f)))),
      free && h('div', { className:'row' },
        S.compare && picked && (d > 0 || !set.me) ? h('button', { className:'ghost', 'data-focus':'take', onclick:() => takeAi(set) }, icon('wand'), 'Use the AI’s picks') : S.compare && set.was && h('button', { className:'ghost', 'data-focus':'take', onclick:() => takeMine(set) }, icon('undo'), 'Back to mine'),
        h('span', { className:'pair' },
          S.mode !== 'me' && S.model && !(blind() && picked) && h('button', { className:'primary', disabled:S.running, 'data-focus':'ask', onclick:() => run(set) }, icon('wand'), picked ? 'Ask again' : 'Ask the AI'),
          h('button', { className:'second', disabled:status === 'done' && !r, 'data-focus':'all', onclick:() => keepAll(set) }, icon('check'), 'Keep all')),
        ready(set) && h('span', { className:'pair' }, h('button', { className:'danger', onclick:() => trash([set]) }, icon('trash'), `Trash ${r}`)))),
    h('div', { className:'strip' }, h('div', {}, ...set.photos.map((p, i) => tile(set, p, i)))));
}
const shown = set => $('set-' + (S.sets.indexOf(set) + 1));
function redraw(old, set) {       // only when something changed; keeps the sideways scroll and the focus
  const now = card(set);
  if (now.outerHTML === old.outerHTML) return;
  const x = old.querySelector('.strip').scrollLeft, f = old.contains(document.activeElement) && document.activeElement.dataset.focus;
  old.replaceWith(now); now.querySelector('.strip').scrollLeft = x;
  if (f) now.querySelector(`[data-focus="${CSS.escape(f)}"]`)?.focus({ preventScroll:true });
}
function drawSet(set) {
  const old = shown(set);
  if (old) redraw(old, set);
  if ($('viewer').open && S.view.set === set) drawView();
  drawFilters();
}
// Brings the list up to date without rebuilding it, so nothing jumps while you work. A set stays even when it no longer fits the filter.
function refresh() {
  let last = null;
  for (const set of S.sets) {
    const old = shown(set);
    if (old) redraw(old, set);
    else if (FILTERS[S.filter][1](set)) { const now = card(set); if (last) last.after(now); else $('sets').prepend(now); }
    last = shown(set) || last;
  }
  if (S.album) $('empty').hidden = $('sets').childElementCount > 0;
  drawFilters(); drawStatus();
}
function drawList() {
  const list = S.sets.filter(FILTERS[S.filter][1]);
  $('sets').replaceChildren(...list.map(card));
  $('empty').hidden = !S.album || list.length > 0;
  if (S.sets.length) $('empty').textContent = 'No sets here';
}
function drawFilters() {
  $('filters').hidden = !S.sets.length;
  const f = $('filters').contains(document.activeElement);
  $('filters').replaceChildren(...Object.entries(FILTERS).filter(([k, [, has]]) => k === 'all' || k === S.filter || S.sets.some(has)).map(([k, [name, has]]) => h('button', { 'aria-pressed':String(S.filter === k), onclick:() => { S.filter = k; drawFilters(); drawList(); } }, `${name} (${S.sets.filter(has).length})`)));
  if (f) $('filters').querySelector('[aria-pressed=true]').focus();
}
function drawAll() { drawFilters(); drawList(); drawStatus(); }
function drawStatus() {
  drawEvaluation(); if (evaluating) return;      // evaluate.js
  const all = S.sets, skips = all.filter(skipped).length, toDo = all.length - (S.mode === 'ai' ? skips : 0), N = plural(all.length, 'set'), done = all.filter(s => s.status === 'done' || s.status === 'trashed'), todo = all.filter(aiMissing), go = all.filter(ready), pct = toDo ? Math.round(done.length / toDo * 100) : 0;
  $('title').textContent = 'Similar photos' + (all.length ? ` (${all.length.toLocaleString()})` : '');
  $('run').hidden = !all.length && !S.undo.length; $('actions').hidden = $('bar').hidden = !all.length; $('sets').inert = S.finding || S.trashing; $('modes').disabled = S.finding || S.running || S.trashing;
  $('bar').firstElementChild.style.width = pct + '%'; $('bar').setAttribute('aria-valuenow', pct);
  const n = go.reduce((t, s) => t + out(s).length, 0), bytes = go.reduce((t, s) => t + out(s).reduce((a, p) => a + p.bytes, 0), 0);
  const recent = S.times.slice(-15), each = recent.reduce((a, b) => a + b, 0) / recent.length, left = todo.reduce((t, s) => t + s.photos.length, 0) * each;
  const apart = all.filter(s => differ(s).length), both = S.mode === 'both';
  $('counts').replaceChildren(...[!all.length ? 'Your last change can still be undone' : both ? `You: ${done.length} of ${N}` : `${done.length} of ${plural(toDo, 'set')} picked`, both && all.length && `AI: ${all.filter(aiPicked).length} of ${plural(all.length - skips, 'set')}`, skips && `${skips.toLocaleString()} skipped`,
    S.compare && (apart.length ? `You differ on ${plural(apart.reduce((t, s) => t + differ(s).length, 0), 'photo')} in ${plural(apart.length, 'set')}` : all.some(s => s.me && aiPicked(s)) && 'You agree on everything you both picked'),
    n && `${plural(n, 'photo')} to trash${bytes ? `, ${megabytes(bytes)}` : ''}`, S.running && recent.length && todo.length && `AI: about ${clock(left)} left`].filter(Boolean).map(t => h('span', {}, t)));
  if (S.running) document.title = `${all.length - todo.length}/${all.length} Similar photos`;
  $('start').hidden = S.mode === 'me';
  $('start').replaceChildren(icon(S.running ? 'pause' : 'wand'), S.running ? (S.stop.signal.aborted ? 'Pausing…' : 'Pause the AI') : S.model ? 'Let the AI pick' : 'Connect a model');
  $('start').disabled = S.finding || S.trashing || (S.running ? S.stop.signal.aborted : S.model && !todo.length);
  $('compare').hidden = !both; $('compare').disabled = (!done.length && !S.compare) || S.finding || S.trashing; $('compare').replaceChildren(S.compare ? 'Back to picking' : 'Compare');
  $('trashAll').hidden = blind(); $('trashAll').replaceChildren(icon('trash'), n ? `Trash ${n.toLocaleString()}` : 'Trash'); $('trashAll').disabled = !n || S.finding || S.running || S.trashing;
  $('undo').hidden = !S.undo.length; $('undo').disabled = S.trashing; $('export').hidden = !done.length; $('reset').hidden = !all.some(hasPicks); $('reset').disabled = S.finding || S.running || S.trashing;
}

/* ---------- who picks ---------- */
function drawMode() {
  for (const r of $('modes').querySelectorAll('input')) r.checked = r.value === S.mode;
  $('modelRow').hidden = S.mode === 'me';
}
function setMode(mode) {
  S.mode = mode; S.compare = false; S.filter = 'all'; if (mode !== 'ai' && S.album) { S.sets.forEach(toYours); saveChoices(); } drawMode(); saveOptions(); drawAll();
  if (mode !== 'me' && !S.model && S.last.connected) connect(true);
}
function compare(on) {
  S.compare = on; S.filter = on && S.sets.some(s => differ(s).length) ? 'differ' : 'all'; drawAll();
}
function takeAi(set) { set.was = set.me; set.me = Object.fromEntries(set.photos.map(p => [p.id, { keep:aiSays(set, p).keep, why:'' }])); saveChoices(); drawSet(set); drawStatus(); }
function takeMine(set) { set.me = set.was; set.was = null; saveChoices(); drawSet(set); drawStatus(); }

/* ---------- picking by hand ---------- */
const locked = set => set.status === 'trashed' || set.status === 'running' || S.trashing;
function flip(set, p) {      // to Trash first: an untouched set starts out with everything kept
  if (locked(set)) return;
  if (S.mode === 'ai') {
    if (!set.ai) Object.assign(set, { ai:allKept(set), hand:true, sure:true });
    const m = set.ai[p.id]; set.ai[p.id] = { keep:!m.keep, why:m.why, mine:!!m.why && !m.mine };
  } else { set.me = { ...(set.me || allKept(set)) }; set.me[p.id] = { keep:!set.me[p.id].keep, why:'' }; set.was = null; }
  set.error = ''; if (S.mode === 'ai') set.aiError = ''; saveChoices(); drawSet(set); drawStatus();
}
// The first press decides which way you work. Keep: this one is the best, so the others go. Trash: this one goes, the others stay.
function pick(set, p, keep) {
  if (locked(set) || set.marks[p.id]?.keep === keep) return;
  if (set.marks[p.id] || !keep) return flip(set, p);
  const marks = Object.fromEntries(set.photos.map(q => [q.id, { keep:q === p || q.fav, why:'' }]));      // favorites are never dropped along the way
  if (S.mode === 'ai') Object.assign(set, { ai:marks, hand:true, sure:true }); else Object.assign(set, { me:marks, was:null });
  set.error = ''; if (S.mode === 'ai') set.aiError = ''; saveChoices(); drawSet(set); drawStatus();
}
function keepAll(set) {
  if (locked(set)) return;
  if (S.mode !== 'ai') { set.me = allKept(set); set.was = null; }
  else if (!set.ai) Object.assign(set, { ai:allKept(set), hand:true, sure:true });
  else for (const p of set.photos) { const m = set.ai[p.id]; if (!m.keep) set.ai[p.id] = { keep:true, why:m.why, mine:!!m.why && !m.mine }; }
  set.error = ''; if (S.mode === 'ai') set.aiError = ''; saveChoices(); drawSet(set); drawStatus();
}

/* ---------- viewer ---------- */
// All photos of a set lie side by side and slide past: by wheel, swipe, arrows, or a click on the strip below.
function view(set, i) {
  S.view = { set, i, to:null, opened:performance.now(), zoom:{ z:1, x:0, y:0 } }; clearTimeout(easing); $('viewer').classList.remove('zooming', 'easing');
  $('slides').replaceChildren(...set.photos.map(p => h('img', { alt:p.file, draggable:false, src:photoUrl(p) })));
  $('film').replaceChildren(...set.photos.map((p, n) => h('button', { 'aria-label':`Photo ${n + 1}`, onclick:() => S.wipe ? inOut(n) : go(n) }, h('img', { alt:'', draggable:false, src:photoUrl(p) }))));
  if (!$('viewer').open) $('viewer').showModal();
  drawView(); slideTo(i, 'instant'); if (S.wipe) startWipe(); else setWipe(false);
}
function drawView() {
  const { set, i } = S.view, p = set.photos[i], m = set.marks[p.id], ai = S.compare && !set.final && aiSays(set, p);
  [...$('slides').children].forEach((img, n) => {
    img.classList.toggle('now', n === i);
    const url = photoUrl(set.photos[n], 'preview'); if (Math.abs(n - i) < 2 && img.dataset.big !== url) { img.dataset.big = url; const big = new Image(); big.onload = () => { if (!img.dataset.sharp) img.src = url; }; big.src = url; }      // small first, sharp once loaded
  });
  [...$('film').children].forEach((b, n) => { const k = set.marks[set.photos[n].id]; b.className = k ? (k.keep ? 'keep' : 'trash') : ''; b.setAttribute('aria-current', String(n === i)); if (S.wipe && S.view.shown?.includes(n)) b.classList.add('in'); });
  drawTags();
  const strip = $('film'), now = strip.children[i]; strip.scrollTo({ left:now.offsetLeft - (strip.clientWidth - now.offsetWidth) / 2, behavior:'smooth' });
  $('vPrev').disabled = i === 0; $('vNext').disabled = i === set.photos.length - 1; $('vCount').textContent = `${i + 1} / ${set.photos.length}`;
  $('vWhy').textContent = ai ? `${m ? `You: ${m.keep ? 'keep' : 'trash'}. ` : ''}AI: ${ai.keep ? 'keep' : 'trash'}. ${ai.why}` : m?.why || p.file;
  for (const [id, keep] of [['vKeep', true], ['vTrash', false]]) { $(id).setAttribute('aria-pressed', String(m?.keep === keep)); $(id).disabled = locked(set); }
  $('vOpen').href = '/photos/' + p.id;
}
const middle = n => { const box = $('slides'), img = box.children[n]; return img.offsetLeft - box.offsetLeft - (box.clientWidth - img.offsetWidth) / 2; };
function slideTo(n, behavior) { $('slides').scrollTo({ left:middle(n), behavior }); }
function go(n) {
  const v = S.view; if (n < 0 || n >= v.set.photos.length || n === v.i) return;
  if (v.zooming) { $('slides').children[v.i].style.transform = ''; v.i = n; drawView(); $('slides').scrollLeft = middle(n); return moveZoom(0, 0); }      // the next photo at the same spot
  v.i = v.to = n; drawView(); slideTo(n, matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
}
function step(d) {
  const v = S.view; if (!S.wipe) return go(v.i + d);
  const n = v.shown[v.shown.indexOf(v.i) + d]; if (n != null) choose(n);      // only among the photos being compared
}
function vPick(keep) { const { set, i } = S.view; pick(set, set.photos[i], keep); drawView(); }
$('slides').onscroll = () => {      // a swipe decides the photo; while sliding to a chosen one, that one stays chosen however long it takes
  const v = S.view, left = $('slides').scrollLeft; if (v.zooming || $('viewer').classList.contains('zooming')) return;
  if (v.to != null) { if (Math.abs(middle(v.to) - left) < 2) v.to = null; return; }
  const far = v.set.photos.map((_, n) => Math.abs(middle(n) - left)), n = far.indexOf(Math.min(...far));
  if (n !== v.i) { v.i = n; drawView(); }
};
$('slides').onscrollend = () => { if (S.view.to != null) slideTo(S.view.to, 'instant'); };      // cut short on the way
$('slides').onpointerdown = $('slides').ontouchstart = () => { S.view.to = null; };      // your finger takes over

// Comparing: the photos lie on top of each other, each shows between two sliders. Zooming and moving goes for all of them.
const MOST_SHOWN = 4;             // to begin with; the strip adds and removes
function setWipe(on) {
  const v = S.view; endZoom(); S.wipe = on && v.set.photos.length > 1; if (S.me) saveOptions();
  $('viewer').classList.toggle('wiping', S.wipe); $('vWipe').setAttribute('aria-pressed', String(S.wipe)); $('vWipe').hidden = v.set.photos.length < 2;
  if (S.wipe) startWipe(); else { v.shown = null; $('wipe').replaceChildren(); drawView(); slideTo(v.i, 'instant'); }
}
function startWipe() {
  const v = S.view, n = v.set.photos.length, from = Math.max(0, Math.min(v.i - 1, n - MOST_SHOWN));
  if (n < 2) return $('viewer').classList.remove('wiping');
  $('viewer').classList.add('wiping'); $('vWipe').hidden = false; $('vWipe').setAttribute('aria-pressed', 'true');
  v.zoom = { z:1, x:0, y:0 }; lay(v.set.photos.map((_, k) => k).slice(from, from + MOST_SHOWN));
}
function lay(shown) {
  const v = S.view; v.shown = shown; v.cuts = shown.map((_, k) => k / shown.length).concat(1);
  if (!shown.includes(v.i)) v.i = v.to = shown[0];
  $('wipe').replaceChildren(
    ...shown.map(n => { const img = h('img', { alt:v.set.photos[n].file, draggable:false, onload:fitWipe, src:photoUrl(v.set.photos[n]) }), big = new Image(); big.onload = () => { if (!img.dataset.sharp) img.src = big.src; }; big.src = photoUrl(v.set.photos[n], 'preview'); return h('div', { className:'layer', 'data-n':n }, img); }),
    ...shown.slice(1).map((n, k) => h('button', { className:'bar-v', role:'slider', 'aria-label':`Between photo ${shown[k] + 1} and ${n + 1}`, 'aria-valuemin':0, 'aria-valuemax':100, onpointerdown:e => dragBar(e, k + 1), onkeydown:e => { const d = { ArrowLeft:-.02, ArrowRight:.02 }[e.key]; if (d) { e.preventDefault(); moveBar(k + 1, v.cuts[k + 1] + d); } } }, icon('grip'))),
    ...shown.map(n => h('button', { className:'tag', 'data-n':n, 'aria-label':`Photo ${n + 1}`, onclick:() => choose(n) }, String(n + 1))));
  fitWipe(); placeWipe(); drawView();
}
function choose(n) { S.view.i = S.view.to = n; drawView(); slideTo(n, 'instant'); }
function inOut(n) {
  const v = S.view, rest = v.shown.filter(k => k !== n);
  if (rest.length === v.shown.length) { v.i = v.to = n; lay([...rest, n].sort((a, b) => a - b)); } else if (rest.length > 1) lay(rest); else choose(n);
}
function fitWipe() {               // as large as fits, in the shape of the first photo that has loaded
  const img = [...$('wipe').querySelectorAll('img')].find(i => i.naturalWidth); if (!img) return;
  const { clientWidth:w, clientHeight:t } = $('stage'), k = Math.min(w / img.naturalWidth, t / img.naturalHeight);
  $('wipe').style.width = `${img.naturalWidth * k}px`; $('wipe').style.height = `${img.naturalHeight * k}px`; moveZoom(0, 0);
}
function placeWipe() {
  const { cuts } = S.view, box = $('wipe'), pct = x => `${x * 100}%`;
  box.querySelectorAll('.layer').forEach((l, k) => { l.style.clipPath = `inset(0 ${pct(1 - cuts[k + 1])} 0 ${pct(cuts[k])})`; });
  box.querySelectorAll('.bar-v').forEach((b, k) => { b.style.left = pct(cuts[k + 1]); b.setAttribute('aria-valuenow', Math.round(cuts[k + 1] * 100)); });
  box.querySelectorAll('.tag').forEach((t, k) => { t.style.left = pct((cuts[k] + cuts[k + 1]) / 2); t.hidden = cuts[k + 1] - cuts[k] < .04; });
}
function moveBar(k, x) {           // a slider pushes the others along, so any photo can be opened up fully
  const { cuts } = S.view, last = cuts.length - 1; cuts[k] = Math.min(1, Math.max(0, x));
  for (let j = k + 1; j < last; j++) cuts[j] = Math.max(cuts[j], cuts[j - 1]);
  for (let j = k - 1; j > 0; j--) cuts[j] = Math.min(cuts[j], cuts[j + 1]);
  placeWipe();
}
function dragBar(e, k) {
  const bar = e.currentTarget, at = $('wipe').getBoundingClientRect(), { cuts } = S.view; e.stopPropagation(); bar.setPointerCapture(e.pointerId);
  // sliders that were pushed together lie on one spot: which one you mean shows from the way you pull
  const here = cuts[k], grab = (e.clientX - at.left) / at.width - here; let sure = false;
  bar.onpointermove = m => {
    const x = (m.clientX - at.left) / at.width - grab;
    if (!sure && x !== here) { sure = true; if (x < here) while (k > 1 && cuts[k - 1] === here) k--; else while (k < cuts.length - 2 && cuts[k + 1] === here) k++; }
    moveBar(k, x);
  };
  bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = null; };
}
function drawTags() {
  const { set, i } = S.view;
  for (const t of $('wipe').querySelectorAll('.tag')) { const n = +t.dataset.n, m = set.marks[set.photos[n].id]; t.className = 'tag' + (m ? (m.keep ? ' keep' : ' trash') : '') + (n === i ? ' now' : ''); }
}
/* ---------- zoom: one state for both views. Side by side it is a mode, because the wheel turns pages there otherwise ---------- */
const zoomed = () => {             // what is zoomed, and where it lies unzoomed
  if (S.wipe) { const box = $('wipe'), r = box.getBoundingClientRect(); return { left:r.left, top:r.top, w:box.clientWidth, t:box.clientHeight, imgs:[...box.querySelectorAll('img')], which:S.view.shown }; }
  const box = $('slides'), img = box.children[S.view.i], r = box.getBoundingClientRect(); return { left:r.left + img.offsetLeft - box.offsetLeft - box.scrollLeft, top:r.top, w:img.offsetWidth, t:img.offsetHeight, imgs:[img], which:[S.view.i] };
};
function moveZoom(dx, dy) {
  const { zoom, set, zooming } = S.view, { w, t, imgs, which } = zoomed(), hold = (v, size) => Math.min(0, Math.max(size * (1 - zoom.z), v));
  zoom.x = hold(zoom.x + dx, w); zoom.y = hold(zoom.y + dy, t);
  imgs.forEach((img, k) => {
    img.style.transform = zoom.z > 1 ? `translate(${zoom.x}px,${zoom.y}px) scale(${zoom.z})` : '';
    const p = set.photos[which[k]]; if (zoom.z > 1.5 && img.dataset.full !== p.id) { img.dataset.full = p.id; const big = new Image(); big.onload = () => { img.dataset.sharp = 1; img.src = big.src; }; big.src = photoUrl(p, 'fullsize'); }      // sharper, where Immich has more to give
  });
  $('vZoom').textContent = zoom.z > 1 ? `${zoom.z.toFixed(1)}×` : 'Zoom'; $('vZoom').setAttribute('aria-pressed', String(!!zooming || zoom.z > 1));
}
function wheelZoom(e) {            // towards the pointer
  const { zoom } = S.view, { left, top } = zoomed(), x = e.clientX - left, y = e.clientY - top, was = zoom.z;
  zoom.z = Math.min(8, Math.max(1, was * Math.exp(-(e.deltaMode ? e.deltaY * 40 : e.deltaY) * .002)));
  moveZoom((x - zoom.x) * (1 - zoom.z / was), (y - zoom.y) * (1 - zoom.z / was));
}
let easing = 0;
function resetZoom(then) {         // glides back out
  clearTimeout(easing); $('viewer').classList.add('easing'); S.view.zoom.z = 1; moveZoom(0, 0);
  easing = setTimeout(() => { $('viewer').classList.remove('easing'); then?.(); }, 260);
}
function endZoom() { clearTimeout(easing); S.view.zooming = false; $('viewer').classList.remove('zooming', 'easing'); for (const img of $('slides').children) img.style.transform = ''; S.view.zoom = { z:1, x:0, y:0 }; $('slides').scrollLeft = middle(S.view.i); moveZoom(0, 0); }
function toggleZoom() {
  const v = S.view;
  if (S.wipe) return resetZoom();                                        // there the wheel always zooms
  if (v.zooming) { v.zooming = false; return resetZoom(endZoom); }
  endZoom(); v.zooming = true; $('viewer').classList.add('zooming');
  if (!matchMedia('(hover: hover)').matches) { const { w, t } = zoomed(); v.zoom = { z:2.5, x:w * -.75, y:t * -.75 }; }      // no wheel on a touchscreen: straight to the middle, then drag
  const settle = () => { if (v.zooming && S.view === v) { slideTo(v.i, 'instant'); moveZoom(0, 0); } }; settle(); requestAnimationFrame(settle);      // it may have been sliding still
}
// Side by side, the photo follows the mouse: point left to see its left side, all the way to the edges. What is under the pointer is what
// the wheel zooms towards too. In the comparison the mouse is needed for the sliders, so there you drag.
$('slides').addEventListener('pointermove', e => {
  const v = S.view; if (!v?.zooming || S.wipe || e.pointerType !== 'mouse') return;
  const { left, top, w, t } = zoomed(), within = (x, size) => Math.min(size, Math.max(0, x)), k = 1 - v.zoom.z;
  moveZoom(k * within(e.clientX - left, w) - v.zoom.x, k * within(e.clientY - top, t) - v.zoom.y);
});
const dragPhoto = box => e => {    // drag to move around; in the comparison, a click chooses the photo under the pointer
  const layer = e.target.closest('.layer'); if (e.button || (S.wipe ? !layer : !S.view.zooming || e.pointerType === 'mouse')) return;
  let x = e.clientX, y = e.clientY, moved = 0; box.setPointerCapture(e.pointerId);
  box.onpointermove = m => { moved += Math.abs(m.clientX - x) + Math.abs(m.clientY - y); if (moved > 4) { box.classList.add('dragging'); moveZoom(m.clientX - x, m.clientY - y); } x = m.clientX; y = m.clientY; };
  box.onpointerup = box.onpointercancel = () => { box.onpointermove = box.onpointerup = null; box.classList.remove('dragging'); if (moved <= 4 && layer) choose(+layer.dataset.n); };
};
for (const box of [$('wipe'), $('slides')]) {
  box.addEventListener('pointerdown', dragPhoto(box));
  box.addEventListener('mousedown', e => { if (e.button === 1) { e.preventDefault(); toggleZoom(); } });      // the wheel; without preventDefault the browser starts its own scrolling
}
$('wipe').ondblclick = () => resetZoom();

let turned = 0, last = 0;
$('viewer').addEventListener('wheel', e => {
  if (S.wipe || S.view.zooming) { e.preventDefault(); return wheelZoom(e); }
  if (e.ctrlKey) return;
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { S.view.to = null; return; }      // zooming and sideways scrolling work by themselves
  e.preventDefault();
  if (e.timeStamp - last > 200) turned = 0; last = e.timeStamp;
  turned += e.deltaMode ? e.deltaY * 40 : e.deltaY; if (Math.abs(turned) >= 60) { step(Math.sign(turned)); turned = 0; }
}, { passive:false });
// A click beside the photo closes the viewer, one on a neighbour goes there. An img is wider than its photo, so look at where that really is.
function under(e) {
  if ($('viewer').classList.contains('zooming')) return null;
  if (e.target === $('slides') || e.target === $('stage')) return 'beside';
  const n = [...$('slides').children].indexOf(e.target); if (n < 0) return null;
  const r = e.target.getBoundingClientRect(), { naturalWidth:w, naturalHeight:t } = e.target, k = Math.min(r.width / w, r.height / t);
  return Math.abs(e.clientX - r.x - r.width / 2) > w * k / 2 || Math.abs(e.clientY - r.y - r.height / 2) > t * k / 2 ? 'beside' : n;
}
let pressed = null;                // both halves of the click count, so that letting go of a slider out there doesn't close anything
$('viewer').addEventListener('pointerdown', e => { pressed = under(e); });
$('viewer').addEventListener('click', e => { const at = under(e); if (at === null || at !== pressed || (e.detail > 1 && e.timeStamp - S.view.opened < 700)) return;      // the second half of a double-click on the card
  if (at === 'beside') $('viewer').close(); else go(at); });
$('viewer').addEventListener('close', () => { const { set, i } = S.view; shown(set)?.querySelector(`[data-focus="view${set.photos[i].id}"]`)?.focus(); });
addEventListener('resize', () => { if ($('viewer').open) { slideTo(S.view.i, 'instant'); fitWipe(); if (S.view.zooming) moveZoom(0, 0); } });
$('viewer').addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.classList.contains('bar-v') && e.key.startsWith('Arrow')) return;      // moves the slider
  if (e.key === 'Escape' && S.view.zooming) toggleZoom(); else if (e.key.toLowerCase() === 'z') toggleZoom(); else if (e.key.toLowerCase() === 'c') setWipe(!S.wipe); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key.toLowerCase() === 'k') vPick(true); else if (e.key.toLowerCase() === 'x') vPick(false); else return;
  e.preventDefault();
});

/* ---------- trash and undo ---------- */
function ask(title, text, yes) {
  $('askTitle').textContent = title; $('askText').textContent = text; $('askYes').textContent = yes;
  const d = $('ask'); d.returnValue = ''; d.showModal(); $('askNo').focus();
  return new Promise(res => d.addEventListener('close', () => res(d.returnValue === 'yes'), { once:true }));
}
async function trashAll() {
  const list = S.sets.filter(ready), n = list.reduce((t, s) => t + out(s).length, 0), doubt = list.filter(unsure).length, apart = list.reduce((t, s) => t + (S.compare ? differ(s).length : 0), 0);
  if (n && await ask(`Move ${plural(n, 'photo')} to the trash?`, `From ${plural(list.length, 'set')}. They stay in Immich’s trash until it’s emptied there.${apart ? ` You and the AI still differ on ${plural(apart, 'photo')} there. Your picks count.` : doubt ? ` The AI wasn’t sure about ${plural(doubt, 'set')}.` : ''}`, 'Move to trash')) trash(list);
}
async function trash(list) {
  if (S.trashing || S.finding) return;
  S.trashing = true; warn(''); drawStatus();
  const batch = { sets:[], ids:[] }; let count = 0, refused = 0;
  try {
    await sameUser();
    for (const set of list.filter(ready)) {
      const ids = out(set).map(p => p.id);
      try {
        for (let i = 0; i < ids.length; i += TRASH_BATCH) {
          const part = ids.slice(i, i + TRASH_BATCH);
          try { await moveToTrash(part); }
          catch (e) { if (e.noAnswer) { batch.ids.push(...part); e.message += ' The last photos may have moved to the trash already. Undo puts them back.'; } throw e; }
          batch.ids.push(...part); count += part.length;
        }
        set.final = set.marks; set.error = ''; batch.sets.push(set);
      } catch (e) {               // a refusal concerns this set only; anything else would stop the others too
        if (e instanceof Fatal) throw e;
        set.error = e.message; refused++;
      }
      drawSet(set);
    }
    if (refused) warn(`Immich refused ${plural(refused, 'set')}. A photo may have been removed there since. Find similar photos again to bring the list up to date.`);
  } catch (e) { warn(`${e.message}${count ? ` ${plural(count, 'photo')} had already moved to the trash.` : ''}`, e instanceof SignedOut); }
  if (batch.ids.length) S.undo.push(batch);
  S.trashing = false; saveChoices(); refresh();
  if (count) toast(`Moved ${plural(count, 'photo')} to trash`, { undo:batch });
}
async function restore(batch) {
  if (!S.undo.includes(batch) || S.trashing) return;
  S.trashing = true; warn(''); batch.toast?.remove(); drawStatus();
  try {
    await sameUser(); await call('/api/trash/restore/assets', { method:'POST', body:{ ids:batch.ids } });
    S.undo = S.undo.filter(b => b !== batch); batch.sets.forEach(s => { s.final = null; });
    toast(`Restored ${plural(batch.ids.length, 'photo')}.${batch.sets.every(s => S.sets.includes(s)) ? '' : ' Find similar photos again to see them here.'}`);
  } catch (e) { warn(`Undo didn’t work. Look for the photos in Immich’s trash. ${e.message}`, e instanceof SignedOut); }
  S.trashing = false; if (S.album) saveChoices(); refresh();
}
function exportResults() {
  const sets = S.sets.filter(s => s.status === 'done' || s.status === 'trashed').map(s => ({ set:S.sets.indexOf(s) + 1, status:s.status, sure:s.sure, doubt:blind() ? undefined : s.doubt, photos:s.photos.map(p => ({ id:p.id, file:p.file, keep:s.marks[p.id].keep, you:s.me?.[p.id].keep, ai:blind() ? undefined : aiSays(s, p)?.keep, aiReason:blind() ? undefined : aiSays(s, p)?.why })) }));
  const url = URL.createObjectURL(new Blob([JSON.stringify({ album:S.album.name, sets }, null, 2)], { type:'application/json' }));
  h('a', { href:url, download:'similar-photos-results.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- wiring ---------- */
$('theme').onclick = () => theme(true); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => theme());
$('album').onclick = openAlbums; $('tabs').onclick = e => { if (e.target.dataset.tab) showTab(e.target.dataset.tab); }; $('from').oninput = $('to').oninput = drawDates; $('useDates').onclick = pickDates; $('from').onkeydown = $('to').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (!$('useDates').disabled) pickDates(); } }; $('albumSearch').oninput = drawAlbums; $('albumSearch').onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); }; $('find').onclick = find;
$('connect').onclick = () => connect();
$('start').onclick = () => { if (S.running) { S.stop.abort(); drawStatus(); } else if (!S.model) connect(); else run(); };
$('trashAll').onclick = trashAll; $('undo').onclick = () => restore(S.undo.at(-1)); $('export').onclick = exportResults;
let llmWas = '';
$('modes').onchange = e => setMode(e.target.value); $('compare').onclick = () => compare(!S.compare);
$('openOptions').onclick = () => { llmWas = $('llm').value; $('options').showModal(); };
$('options').addEventListener('close', () => {
  if (!S.me) return;
  if ($('llm').value !== llmWas) { try { llm(); S.last = { connected:false, model:'' }; drawModel(false); } catch (e) { $('llm').value = llmWas; warn(e.message); } }
  if (S.model) { S.last.model = $('model').value; drawModel(true); }
  saveOptions(); refresh();
});
// These sets only. What is saved for other albums stays, and so does what is in the trash already.
const hasPicks = s => !s.final && !!(s.me || s.ai);
$('reset').onclick = async () => {
  const list = S.sets.filter(hasPicks);
  if (!await ask('Reset these picks?', `This clears your picks and the AI’s for ${plural(list.length, 'set')}. Other albums keep theirs, and photos already in the trash stay there.`, 'Reset') || S.finding || S.running || S.trashing) return;
  list.forEach(s => s.forget()); saveChoices(); S.compare = false; S.filter = 'all'; drawAll(); toast('Picks reset');
};
$('forget').onclick = async () => {
  if (S.finding || S.running || S.trashing) return toast(S.running ? 'Pause the AI first' : 'Wait a moment, then try again', { bad:true });
  store.forget(); S.sets.forEach(s => { if (!s.final) s.forget(); }); S.compare = false; S.filter = 'all'; drawAll(); toast('Picks forgotten');
};
$('vPrev').onclick = () => step(-1); $('vNext').onclick = () => step(1); $('vZoom').onclick = toggleZoom; $('vWipe').onclick = () => setWipe(!S.wipe); $('vKeep').onclick = () => vPick(true); $('vTrash').onclick = () => vPick(false); $('vClose').onclick = () => $('viewer').close();
addEventListener('beforeunload', e => { if (!S.leaving && (S.running || S.trashing)) e.preventDefault(); });
boot();
