// Runs the page in a browser behind a real Caddy, with a fake Immich and a fake model. All pictures are generated.
//   CADDY=/path/to/caddy node test/run.js [part of a test name]
// Needs Caddy, Node and Playwright with Chromium. SHOTS=folder also saves screenshots.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), TOOL = '/tools/cleaner', ME = 'aaaaaaaa-0000-4000-8000-000000000000', OTHER = 'bbbbbbbb-0000-4000-8000-000000000000';
const uid = n => `${n.toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- a made-up library: bursts of 3, 2, 5, 14 and 3 photos, and a look-alike moment that differs in colour ---------- */
const PHOTOS = [];
[3, 2, 5, 14, 3].forEach((size, g) => { for (let j = 0; j < size; j++) { const n = PHOTOS.length + 1;
  PHOTOS.push({ id:uid(n), g, j, type:'IMAGE', ownerId:ME, isTrashed:false, isOffline:false, isFavorite:g === 1 && j === 1, originalFileName:`IMG_${1000 + n}<b>.JPG`, width:4032, height:3024, thumbhash:'ab+c/d==', localDateTime:`2026-08-0${g + 1}T10:00:${String(j).padStart(2, '0')}.000Z`, exifInfo:{ fileSizeInByte:3500000 + n * 91000 } }); } });
PHOTOS.push({ ...PHOTOS[0], id:uid(500), g:9, j:0, localDateTime:'2026-08-01T10:00:04.000Z' });                       // same moment, other colours: must not be grouped
PHOTOS.push({ ...PHOTOS[0], id:uid(501), j:1, ownerId:OTHER, localDateTime:'2026-08-01T10:00:01.500Z' });              // someone else's photo in a shared album
const owner = (id, name) => [{ role:'owner', user:{ id, name } }], album = (n, albumName, startDate, endDate, assetCount, cover, more) => ({ id:uid(n), albumName, startDate, endDate, assetCount, albumThumbnailAssetId:cover && uid(cover), shared:false, albumUsers:owner(ME, 'Alex Sample'), ...more });
const ALBUMS = [album(5001, 'Garden', '2025-12-30', '2025-12-31', 12, 9), album(5002, 'Just made', undefined, undefined, 0, null), album(5000, 'Beach & <i>sun</i>', '2026-08-01', '2026-08-05', PHOTOS.length, 1),
  album(5003, 'Winter walk', '2026-01-01', '2026-01-01', 40, 11), album(5004, 'City weekend', '2026-07-30', '2026-08-02', 85, 4, { shared:true, albumUsers:owner(OTHER, 'Sam') }), album(5005, 'Cover is gone', '2025-12-01', '2025-12-02', 7, 7777)];
const LIBRARY = [...PHOTOS, { ...PHOTOS[5], id:uid(600), localDateTime:'2026-08-03T10:00:06.000Z' }];      // one more, in no album
function svg({ g, j }, w = 1280) {
  const [a, b, c] = [['#8ec5ff', '#ffe0b0', '#3f7d4e'], ['#ffb38a', '#ffd9c2', '#7a4a6b'], ['#a7d8e8', '#eaf6e9', '#c9a66b'], ['#5a6fb5', '#c7b5e0', '#2f3b5c'], ['#f4d58d', '#fdf3d7', '#8a9a5b']][g] || ['#ff2020', '#300', '#0f0'];
  const x = 640 + (j % 3 - 1) * 14, shut = j % 3 === 1, eye = dx => shut ? `<path d="M${x + dx - 20} 420q20 14 40 0" stroke="#333" stroke-width="7" fill="none"/>` : `<circle cx="${x + dx}" cy="420" r="13" fill="#333"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 960" width="${w}" height="${w * .75}"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><filter id="f"><feGaussianBlur stdDeviation="${j % 3 === 2 ? 9 : 0}"/></filter></defs><g filter="url(#f)"><rect width="1280" height="960" fill="url(#s)"/><circle cx="1010" cy="210" r="75" fill="#fff" opacity=".7"/><path d="M0 640Q320 470 660 640T1280 590V960H0Z" fill="${c}"/><path d="M${x - 210} 960q0-270 210-270t210 270Z" fill="${a}"/><circle cx="${x}" cy="440" r="165" fill="#e9b99a"/><path d="M${x - 170} 420q10-190 170-190t170 190q-80-90-170-90t-170 90" fill="#4a3426"/>${eye(-58)}${eye(58)}<path d="M${x - 50} 510q50 ${shut ? 14 : 52} 100 0" stroke="#a04040" stroke-width="9" fill="none"/></g></svg>`;
}

function fakeImmich(st) {
  return (q, r) => { let body = ''; q.on('data', d => body += d).on('end', () => {
    const url = new URL(q.url, 'http://x'), p = url.pathname, send = (code, d) => { r.writeHead(code, { 'Content-Type':'application/json' }); r.end(d === undefined ? '' : JSON.stringify(d)); };
    st.calls.push({ m:q.method, p, body, h:q.headers, search:url.search });
    if (p === '/icon.svg') { r.setHeader('Content-Type', 'image/svg+xml'); return r.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#4250af"/></svg>'); }
    if (!p.startsWith('/api/')) { r.setHeader('Content-Type', 'text/html'); return r.end('<title>Immich</title>'); }
    if (st.down) return send(502, { message:'down' });
    if (q.headers['x-immich-share-key'] || url.searchParams.has('key')) return send(p === '/api/users/me' ? 403 : 200, { message:'Forbidden' });
    if (!st.signedIn || (!/immich_access_token=good/.test(q.headers.cookie || '') && q.headers['x-api-key'] !== 'good')) return send(401, { message:'Authentication required' });
    if (p === '/api/users/me') return send(200, { id:st.user, name:'Alex Sample', email:'alex@example.com' });
    if (p === '/api/server/features' && st.noCheck) return r.destroy();
    if (p === '/api/server/features') return send(200, { trash:st.trash });
    if (p === '/api/albums' && q.method === 'GET') return send(200, ALBUMS);
    if (p === '/api/duplicates' && q.method === 'GET') return send(200, st.dups);
    if (p === '/api/search/metadata') { const { page, albumIds, takenAfter, takenBefore, visibility } = JSON.parse(body); st.asks = [...(st.asks || []), { albumIds, visibility }];
      const PHOTOS = LIBRARY.filter(a => { const t = Date.parse(a.localDateTime) - st.ahead * 36e5; return (albumIds ? a.id !== uid(600) : t >= Date.parse(takenAfter) && t <= Date.parse(takenBefore)); });
      return setTimeout(send, st.wait, 200, { assets:{ items:PHOTOS.slice((page - 1) * 20, page * 20).map(a => ({ ...a, originalFileName:st.heic.has(a.id) ? 'IMG.HEIC' : a.originalFileName, isTrashed:st.gone.has(a.id), isFavorite:a.isFavorite || st.fav.has(a.id) })), nextPage:page * 20 < PHOTOS.length ? String(page + 1) : null } }); }
    const o = p.match(/^\/api\/assets\/(.+)\/original$/); if (o && st.heic.has(o[1])) { r.setHeader('Content-Type', 'image/heic'); return r.end('HEIC of ' + o[1]); }
    if (o) { r.setHeader('Content-Type', 'image/svg+xml'); return r.end(svg(LIBRARY.find(a => a.id === o[1]), 4032)); }
    const m = p.match(/^\/api\/assets\/(.+)\/thumbnail$/);
    if (m && url.searchParams.get('size') === 'fullsize') { const heic = st.heic.has(m[1]) || url.searchParams.get('edited') === 'true'; r.writeHead(302, { Location:heic ? 'thumbnail?size=preview&edited=true' : 'original?edited=false' }); return r.end(); }
    if (m) { if (st.bad.has(m[1]) && url.searchParams.get('size') === 'preview') return send(404, {}); if (url.searchParams.get('edited') !== 'true') return send(400, {}); if (!LIBRARY.some(a => a.id === m[1])) return send(404, {}); r.setHeader('Content-Type', 'image/svg+xml'); const pic = svg(LIBRARY.find(a => a.id === m[1])); st.calls.at(-1).size = url.searchParams.get('size'); return url.searchParams.get('size') === 'preview' && st.photoWait ? setTimeout(() => r.end(pic), st.photoWait) : r.end(pic); }
    if (p === '/api/assets' && q.method === 'DELETE') { let ids; try { ({ ids } = JSON.parse(body)); } catch { return send(400, { message:'Invalid JSON' }); } if ((ids ||= []).some(i => st.lost.has(i))) return send(400, { message:'Not found or no asset.delete access' }); ids.forEach(i => st.gone.add(i)); return st.cut ? r.destroy() : setTimeout(send, st.wait, 204); }
    if (p === '/api/trash/restore/assets') { if (st.lost.size) return send(400, { message:'Not found or no asset.delete access' }); JSON.parse(body).ids.forEach(i => st.gone.delete(i)); return send(200, { count:1 }); }
    send(404, { message:'nope' });
  }); };
}
function jpegSize(url) { if (url.startsWith('data:image/heic')) return Buffer.from(url.split(',')[1], 'base64').toString(); const b = Buffer.from(url.split(',')[1], 'base64'); for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; }
function fakeModel(st, origin) {
  return (q, r) => { let body = ''; q.on('data', d => body += d).on('end', async () => {
    if (st.cors) { r.setHeader('Access-Control-Allow-Origin', origin); r.setHeader('Access-Control-Allow-Headers', 'content-type'); }
    if (q.method === 'OPTIONS') { r.statusCode = 204; return r.end(); }
    if (q.url === '/v1/models') return st.modelOff ? r.destroy() : r.end('{"data":[{"id":"sample-vision"},{"id":"other-vision"}]}');
    if (st.idle) st.gaps.push(Date.now() - st.idle); st.idle = 0; st.most = Math.max(st.most || 0, ++st.busy);
    const d = JSON.parse(body), pics = d.messages[0].content.filter(c => c.type === 'image_url'); st.asked.push({ sizes:pics.map(c => jpegSize(c.image_url.url)), n:pics.length, turns:d.messages.length, body, cookie:q.headers.cookie });
    if (st.plain && d.response_format) { st.busy--; r.statusCode = 400; return r.end('{"error":{"message":"response_format is not supported with image input"}}'); }
    if (!st.opensHeic && pics.some(c => c.image_url.url.startsWith('data:image/heic'))) { st.busy--; r.statusCode = 400; return r.end('{"error":{"message":"the image could not be read: not a format this server decodes"}}'); }
    if (st.refuse) { st.busy--; [r.statusCode, body] = st.refuse; return r.end(JSON.stringify({ error:{ message:body } })); }
    if (st.asked.length === st.signOutAt) st.signedIn = false;
    const s = x => r.write('data: ' + JSON.stringify({ choices:[x] }) + '\n\n');
    for (const w of 'Comparing the faces in each photo. Photo 1 has open eyes and good focus.'.split(' ')) { s({ delta:{ reasoning_content:w + ' ' } }); await sleep(st.slow || 1); }
    const numbers = d.messages[0].content.flatMap(c => +(c.text?.match(/^Photo (\d+):$/)?.[1]) || []); st.numbers = [...(st.numbers || []), numbers];
    let photos = pics.map((_, i) => ({ number:numbers[i], reason:['Eyes open, sharp and well framed', 'Eyes closed, and <b>sharper</b> photos exist', 'Soft focus on the face'][i % 3], keep:st.fair ? pics[i].image_url.url === pics.map(c => c.image_url.url).sort()[0] : i === 0 }));
    if (st.wrongOnce) { st.wrongOnce = false; photos = photos.slice(1); }
    const t = (st.think ? '<think>I should answer {"photos":[]}</think>' : '') + JSON.stringify({ photos, doubt:pics.length === 5 ? 'Photos 2 and 5 have the <b>same</b> smile.' : pics.length === 2 ? 'None.' : '' }); s({ delta:{ content:t.slice(0, 20) } }); s({ delta:{ content:t.slice(20) }, finish_reason:'stop' }); r.end('data: [DONE]\n\n'); st.idle = Date.now(); st.busy--;
  }); };
}

/* ---------- each test gets its own Immich, model, Caddy and browser context ---------- */
let port = 9200, browser, bad = 0; process.setMaxListeners(30);
async function world(name, opt, body) {
  const [web, im, ll] = [port++, port++, port++], origin = `http://immich.localhost:${web}`, checks = [];
  const st = { model:`http://127.0.0.1:${ll}/v1`, busy:0, signedIn:true, user:ME, trash:true, cors:true, calls:[], asked:[], gone:new Set(), bad:new Set(), fav:new Set(), lost:new Set(), heic:new Set(), dups:[], ahead:0, wait:0, photoWait:0, gaps:[], ...opt };
  const a = http.createServer(fakeImmich(st)).listen(im), b = http.createServer(fakeModel(st, origin)).listen(ll);
  const conf = path.join(os.tmpdir(), `similar-${web}.caddy`);
  fs.writeFileSync(conf, `{\n\tadmin off\n\tauto_https off\n}\n${origin} {\n\timport ${ROOT}/cleaner.caddy 127.0.0.1:${im} ${ROOT}\n\treverse_proxy 127.0.0.1:${im}\n}\n`);
  const caddy = spawn(process.env.CADDY || 'caddy', ['run', '--adapter', 'caddyfile', '--config', conf], { stdio:'ignore' }); process.on('exit', () => caddy.kill());
  const ctx = await browser.newContext({ viewport:{ width:1400, height:1000 }, colorScheme:opt.dark ? 'dark' : 'light', deviceScaleFactor:process.env.SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name:'immich_access_token', value:'good', url:origin, httpOnly:true, sameSite:'Lax' }]);
  const page = await ctx.newPage(), errors = [], asked = []; page.on('dialog', d => { asked.push(d.type()); d.accept(); }); page.on('pageerror', e => errors.push(e.message));
  const ck = (what, got, want = true) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; checks.push(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`}`); };
  const w = { st, page, ck, origin, ll, asked, shot:n => process.env.SHOTS && page.screenshot({ path:path.join(process.env.SHOTS, n + '.png') }),
    until:async (f, ms = 20000) => { for (const end = Date.now() + ms; ; await sleep(40)) { if (await page.evaluate(f).catch(() => false)) return; if (Date.now() > end) throw new Error('waited too long for ' + f); } },
    req:(m, p, headers = {}, data) => new Promise((res, rej) => { const r = http.request({ host:'127.0.0.1', port:web, method:m, path:p, headers:{ Host:`immich.localhost:${web}`, ...(data ? { 'Content-Length':data.length } : {}), ...headers } }, x => { let t = ''; x.on('data', d => t += d).on('end', () => res({ code:x.statusCode, text:t, h:x.headers })); }); r.on('error', rej); r.end(data); }),
    open:async () => { await page.goto(origin + TOOL + '/'); await w.until('!document.getElementById("album").disabled'); },
    pick:async () => { await page.click('#album'); await page.click(`[data-album="${uid(5000)}"]`); },
    find:async () => { await w.pick(); await page.click('#find'); await w.until('!document.getElementById("find").disabled'); },
    mode:v => page.check(`input[name=mode][value=${v}]`),
    model:async (m = 'ai') => { await w.mode(m); await page.click('#openOptions'); await page.fill('#llm', `http://127.0.0.1:${ll}/v1`); await page.click('#saveOptions'); await page.click('#connect'); },
    removed:() => st.calls.filter(c => c.m === 'DELETE') };
  try {
    for (let i = 0; i < 60; i++) { try { await w.req('GET', '/'); break; } catch { await sleep(100); } }
    st.calls.length = 0; await body(w); ck('no script errors', errors, []);
  } catch (e) { bad++; checks.push('  FAIL stopped: ' + e.message.split('\n').slice(0, 4).join(' ')); await page.screenshot({ path:path.join(os.tmpdir(), `similar-fail-${web}.png`) }).catch(() => {}); }
  finally { await ctx.close(); caddy.kill(); a.close(); a.closeAllConnections(); b.close(); b.closeAllConnections(); fs.unlinkSync(conf); console.log(name + '\n' + checks.join('\n')); }
}

const GOOD = { Cookie:'immich_access_token=good' }, ONE = `"${uid(1)}"`;
const TESTS = {
  'visitors who are not signed in': [{}, async ({ st, page, origin, req, ck, until }) => {
    const api = () => st.calls.filter(c => c.p.startsWith('/api/')).map(c => `${c.m} ${c.p}`);
    let seen = false; await page.exposeFunction('sawPage', () => { seen = true; });
    await page.addInitScript(() => { const look = () => { if (location.pathname.startsWith('/tools/') && document.body && !document.body.hidden) window.sawPage(); requestAnimationFrame(look); }; look(); });
    for (const [what, cookies] of [['no cookie', []], ['made-up or expired cookie', [{ name:'immich_access_token', value:'made-up', url:origin }]], ['shared link cookie', [{ name:'immich_shared_link_token', value:'x', url:origin }]]]) {
      await page.context().clearCookies(); await page.context().addCookies(cookies); st.calls.length = 0; await page.goto(origin + TOOL + '/'); await until('location.pathname === "/auth/login"');
      ck(what + ': goes to Immich’s login, and back here after', await page.evaluate('location.search'), '?continue=%2Ftools%2Fcleaner%2F'); ck(what + ': one question to Immich', api(), ['GET /api/users/me']);
    }
    ck('the empty tool never shows', seen, false);
    st.calls.length = 0; const t = await req('DELETE', TOOL + '/trash', { 'X-Asset-Ids':ONE }); ck('trash: Immich refuses', [t.code, st.gone.size], [401, 0]);
    ck('nothing personal in the files', /alex|IMG_|Beach/i.test((await req('GET', TOOL + '/')).text), false);
    st.down = true; await page.goto(origin + TOOL + '/'); await until('!document.body.hidden'); ck('Immich down: says so, no redirect', [/isn’t answering/.test(await page.innerText('#alert')), new URL(page.url()).pathname], [true, TOOL + '/']);
  }],
  'the trash address': [{}, async ({ st, req, ck, removed }) => {
    const del = (ids, more = {}, data) => req('DELETE', TOOL + '/trash', { ...GOOD, ...(ids == null ? {} : { 'X-Asset-Ids':ids }), ...more }, data);
    ck('normal', (await del(ONE)).code, 204); ck('exact body', removed()[0].body, `{"ids":[${ONE}],"force":false}`);
    const n = st.gone.size; st.calls.length = 0;
    await del(ONE, { 'Content-Type':'application/json' }, `{"ids":["${uid(2)}"],"force":true}`); ck('a sent body is thrown away', removed()[0].body, `{"ids":[${ONE}],"force":false}`);
    st.calls.length = 0;
    for (const [what, ids] of [['no ids', null], ['empty', ''], ['force hidden in ids', `${ONE}],"force":true,"x":["`], ['force after ids', `${ONE},"force"`], ['not an id', '"x"'], ['unquoted', uid(1)], ['placeholder', '"{http.request.host}"']]) ck('refused: ' + what, (await del(ids)).code >= 400);
    for (const m of ['POST', 'PUT', 'PATCH']) ck('refused: ' + m, (await req(m, TOOL + '/trash', { ...GOOD, 'X-Asset-Ids':ONE })).code >= 400);
    ck('refused: another path', (await req('DELETE', TOOL + '/api/assets', { ...GOOD, 'X-Asset-Ids':ONE })).code >= 400);
    ck('none of these reached Immich', st.calls.length, 0); ck('one photo in all', st.gone.size, n);
    const o = TOOL + '/original/' + uid(1); st.calls.length = 0; ck('an original: download', [(await req('GET', o, GOOD)).code, st.calls.map(c => c.m + ' ' + c.p)], [200, ['GET /api/assets/' + uid(1) + '/original']]); ck('not without signing in', (await req('GET', o)).code, 401); st.calls.length = 0;
    for (const m of ['PUT', 'DELETE', 'POST', 'PATCH']) ck('original, refused: ' + m, (await req(m, o, GOOD)).code >= 400); for (const p of ['/original/x', '/original/' + uid(1) + '/metadata', '/original/', '/original/' + uid(1) + '%2f..%2f..%2falbums']) ck('refused: ' + p.slice(0, 22), (await req('GET', TOOL + p, GOOD)).code >= 400); ck('and none of it reached Immich', st.calls.length, 0);
    ck('no file outside web/', (await req('GET', TOOL + '/..%2fcleaner.caddy', GOOD)).text.includes('handle_path'), false);
    for (const f of ['cleaner.caddy', 'LOCAL.md', '.git/config', '.env', '..%2f.git/config', '%2e%2e%2fLOCAL.md', '..%5cLOCAL.md']) { const x = await req('GET', `${TOOL}/${f}`, GOOD); ck('not served: ' + f, x.code >= 400 || x.text === '<title>Immich</title>'); }
    ck('Immich itself is untouched', (await req('GET', '/photos')).text, '<title>Immich</title>');
  }],
  'what the page can reach': [{}, async ({ st, page, open, ck, removed }) => {
    await open(); st.calls.length = 0;
    const go = (u, m = 'GET') => page.evaluate(([u, m]) => fetch(u, { method:m, body:m === 'GET' ? undefined : '{}' }).then(r => 'reached ' + r.status, () => 'blocked'), [u, m]);
    for (const [u, m] of [['/api/assets', 'DELETE'], ['/api/trash/empty', 'POST'], ['/api/trash/restore', 'POST'], ['/api/albums/' + uid(5000), 'DELETE'], ['/api/assets/' + uid(1), 'PUT'], ['/api/duplicates/resolve', 'POST'], ['/api/api-keys', 'POST'], ['/api/users', 'GET'], ['https://example.com/', 'GET'], ['http://192.168.1.1/', 'GET']]) ck(`${m} ${u}`, await go(u, m), 'blocked');
    ck('none reached Immich', st.calls.map(c => c.p).filter(p => !['/api/server/features', '/icon.svg'].includes(p)), []); ck('allowed: albums', await go('/api/albums'), 'reached 200');
    ck('inline script', await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.hacked = 1'; document.head.append(s); return !window.hacked; }));
    ck('model address must be this computer', await page.evaluate(() => { document.getElementById('llm').value = 'http://192.168.1.5:8080'; try { llm(); return false; } catch { return true; } })); ck('nothing removed', removed().length, 0);
  }],
  'whole flow': [{ wrongOnce:true, slow:40 }, async ({ st, page, open, find, model, until, ck, removed, shot }) => {
    await open(); await shot('1-start'); await model(); await until('S.model'); await find();
    ck('sets, without the odd one out or other people’s', await page.evaluate('S.sets.map(s => s.photos.length)'), [3, 2, 5, 14, 3]); ck('says so', /belongs to other people/.test(await page.innerText('#message')));
    await page.click('#start'); await until('S.sets[1].status === "running"'); await shot('2-running');
    await until('!S.running && S.times.length', 40000);
    ck('all chosen', await page.evaluate('S.sets.map(s => s.status)'), Array(5).fill('done')); ck('one retry, and rounds for 14', st.asked.map(a => [a.n, a.turns]), [[3, 1], [3, 3], [2, 1], [5, 1], [7, 1], [7, 1], [2, 1], [3, 1]]);
    ck('model gets no names, ids or cookies', st.asked.every(a => !a.body.includes('IMG_') && !a.body.includes(uid(1).slice(0, 13)) && !a.cookie)); ck('gets real pictures', st.asked.every(a => a.body.includes('data:image/jpeg;base64,/9j/')));
    ck('favorite kept', await page.evaluate('S.sets[1].marks[S.sets[1].photos[1].id].keep')); ck('names are text, not markup', await page.locator('#sets b').count(), 0); ck('unsure set flagged, with the reason', [await page.evaluate('FILTERS.look[1](S.sets[2])'), /wasn’t sure: Photos 2 and 5 have the <b>same<\/b> smile\./.test(await page.textContent('#set-3 .head')), /sure/.test(await page.textContent('#set-1 .head')), /sure/.test(await page.textContent('#set-2 .head'))], [true, true, false, false]); await page.evaluate('S.sets[2].was0 = S.sets[2].doubt; S.sets[2].doubt = ""; drawSet(S.sets[2])'); ck('one from before says how to get it', /wasn’t sure\. Ask again to hear why/.test(await page.textContent('#set-3 .head'))); await page.evaluate('S.sets[2].doubt = S.sets[2].was0; drawSet(S.sets[2])'); ck('numbers as on the cards, in parts too', [st.numbers.filter(n => n.length === 7), st.numbers.at(-2), await page.textContent('#set-4 .photo:nth-child(8) .nr')], [[[1, 2, 3, 4, 5, 6, 7], [8, 9, 10, 11, 12, 13, 14]], [1, 8], '8']);
    await page.evaluate('document.getElementById("toasts").replaceChildren()'); await shot('3-done');
    await page.click('#set-1 .photo:nth-child(2) .open'); await shot('4-viewer'); await page.keyboard.press('k'); await page.keyboard.press('ArrowRight'); ck('viewer moved', await page.innerText('#vCount'), '3 / 3'); await page.keyboard.press('Escape');
    ck('K kept photo 2', await page.evaluate('kept(S.sets[0]).length'), 2);
    await page.reload(); await until('S.model'); await page.click('#find'); await until('S.sets.length'); ck('choices survive a reload', await page.evaluate('S.sets.map(s => kept(s).length)'), [2, 2, 1, 1, 1]); ck('doubts too', /wasn’t sure: Photos/.test(await page.textContent('#set-3 .head')));
    const want = await page.evaluate('S.sets.filter(ready).flatMap(s => out(s).map(p => p.id)).sort()');
    await page.click('#trashAll'); await shot('5-confirm'); await page.click('#askNo'); ck('cancel does nothing', removed().length, 0);
    await page.click('#trashAll'); await page.click('#askYes'); await until('!S.trashing && S.undo.length'); await shot('6-trashed');
    ck('exactly the rejected photos', [...st.gone].sort(), want); ck('always force: false', removed().every(c => JSON.parse(c.body).force === false)); ck('a trash check before each', st.calls.filter(c => c.p === '/api/server/features').length >= removed().length);
    await page.click('#undo'); await until('!S.trashing && !S.undo.length'); ck('undo brings all back', st.gone.size, 0);
    const back = st.calls.filter(c => c.p === '/api/trash/restore/assets'); ck('undo names exactly those', JSON.parse(back[0].body).ids.sort(), want);
    await page.click('#openOptions'); await shot('7-options');
  }],
  'no model, by hand, dark': [{ dark:true }, async ({ st, page, open, find, until, ck, removed, shot }) => {
    await open(); await find(); ck('sets', await page.evaluate('S.sets.length'), 5); ck('dark', await page.evaluate('document.documentElement.className'), 'dark');
    await page.click('#set-1 .photo:nth-child(2) .choice [aria-pressed=false] >> nth=-1'); await page.click('#set-1 .photo:nth-child(3) .choice [aria-pressed=false] >> nth=-1'); await shot('8-dark');
    ck('rest are kept', await page.evaluate('S.sets[0].photos.map(p => S.sets[0].marks[p.id].keep)'), [true, false, false]); ck('focus stays put', await page.evaluate('document.activeElement.dataset.focus'), 'Trash' + uid(3));
    await page.click('#set-1 .photo:nth-child(1) .choice [aria-pressed=false] >> nth=-1'); ck('no keeper, no button', await page.locator('#set-1 .danger').count(), 0); await page.click('#set-1 .photo:nth-child(1) .choice [aria-pressed=false] >> nth=-1');
    await page.click('#set-1 .danger'); await until('!S.trashing && S.undo.length'); ck('trashed', [...st.gone].sort(), [uid(2), uid(3)]); await page.click('.toast button'); await until('!S.undo.length && !S.trashing'); ck('undo from the message', st.gone.size, 0);
    st.trash = false; await page.click('#set-1 .danger'); await until('!document.getElementById("alert").hidden && !S.trashing'); ck('trash off: nothing sent', removed().length, 1); ck('trash off: says why', /turned off/.test(await page.innerText('#alert')));
    st.trash = true; st.cut = true; await page.click('#set-1 .danger'); await until('!S.trashing && S.undo.length'); ck('no answer: still undoable', st.gone.size, 2); st.cut = false; await page.click('#undo'); await until('!S.undo.length && !S.trashing'); ck('undone', st.gone.size, 0);
    await page.setViewportSize({ width:390, height:800 }); await page.evaluate('document.getElementById("toasts").replaceChildren()'); await shot('9-phone'); ck('no sideways scrolling', await page.evaluate('document.documentElement.scrollWidth <= 390 && document.getElementById("scroll").scrollWidth <= document.getElementById("scroll").clientWidth'));
  }],
  'signed out halfway': [{ signOutAt:3 }, async ({ st, page, open, find, model, until, ck, removed, asked }) => {
    await open(); await model(); await until('S.model'); await find(); await page.click('#start'); await until('S.running'); await until('!S.running');
    ck('finished sets are kept, the rest wait', await page.evaluate('S.sets.map(s => s.status)'), ['done', 'done', 'done', 'waiting', 'waiting']); ck('says so, with a link', [/signed out/.test(await page.innerText('#alertText')), await page.isVisible('#alertLink')], [true, true]);
    await page.evaluate('warn("")'); await page.click('#trashAll'); await page.click('#askYes'); await until('!S.trashing && !document.getElementById("alert").hidden'); ck('nothing trashed', removed().length, 0);
    st.signedIn = true; await page.click('#start'); await until('S.running'); await until('!S.running'); ck('carries on after signing in', await page.evaluate('S.sets.every(s => s.status === "done")'));
    st.user = OTHER; await page.click('#trashAll'); await page.click('#askYes'); await page.waitForNavigation({ timeout:5000 }).catch(() => {}); await until('S.me'); ck('someone else signs in: starts afresh, nothing trashed', [await page.evaluate('S.sets.length'), removed().length], [0, 0]); ck('and without a question', asked, []);
  }],
  'trash and undo, the hard cases': [{}, async ({ st, page, open, find, pick, until, ck, removed }) => {
    const text = () => page.innerText('#alertText'), flip = (s, p) => page.click(`#set-${s} .photo:nth-child(${p}) .choice [aria-pressed=false] >> nth=-1`), idle = () => until('!S.trashing && !S.finding');
    await open(); await find(); await flip(1, 2); await flip(2, 1); await flip(4, 3); await flip(5, 3);
    await page.click('#set-1 .danger'); await until('S.undo.length === 1 && !S.trashing'); await page.click('#set-2 .danger'); await until('S.undo.length === 2 && !S.trashing');
    await page.click('.toast:nth-child(1) button'); await until('S.undo.length === 1 && !S.trashing'); ck('Undo on a message is about that message', [...st.gone], [uid(4)]);
    await pick(); await page.click('#find'); await idle(); await page.click('#undo'); await until('!S.undo.length && !S.trashing'); ck('Undo survives a new search', st.gone.size, 0);
    await page.click('#find'); await idle(); ck('and the choices are still there', await page.evaluate('S.sets.map(s => out(s).length)'), [1, 0, 0, 1, 1]);
    await page.evaluate('window.kept5 = document.getElementById("set-5"); document.getElementById("set-4").scrollIntoView()'); const top = () => page.evaluate('document.getElementById("set-4").getBoundingClientRect().top');
    st.wait = 300; await page.click('#set-4 .danger'); await until('S.trashing'); const y = await top(); await page.evaluate('keepAll(S.sets[3]); flip(S.sets[3], S.sets[3].photos[0])'); ck('no changes while it is on its way', await page.evaluate('[out(S.sets[3]).length, document.getElementById("sets").inert]'), [1, true]); await idle(); st.wait = 0;
    ck('the list stays put', [await page.evaluate('window.kept5 === document.getElementById("set-5")'), Math.abs(y - await top()) < 2], [true, true]);
    st.trash = false; await page.evaluate('document.getElementById("toasts").replaceChildren()'); await page.click('#set-5 .danger'); await idle(); ck('an error is visible further down too', /turned off/.test(await page.innerText('#toasts'))); st.trash = true;
    const n = removed().length; st.noCheck = true; await page.click('#set-5 .danger'); await idle(); st.noCheck = false; ck('a failed check is not a possible trash', [removed().length - n, /may have moved/.test(await text()), await page.evaluate('S.undo.length')], [0, false, 1]);
    await flip(2, 1); st.lost.add(uid(2)); await page.click('#trashAll'); await page.click('#askYes'); await until('S.sets[4].status === "trashed"'); await idle(); ck('one refused set does not stop the others', await page.evaluate('S.sets.map(s => s.status)'), ['done', 'trashed', 'waiting', 'trashed', 'trashed']); ck('and says which', /Not found/.test(await page.innerText('#set-1')));
    await page.click('#undo'); await idle(); ck('a failed Undo claims nothing', [/didn’t work/.test(await text()), /are still in/.test(await text())], [true, false]); st.lost.clear();
    st.wait = 300; await page.click('#find'); await until('S.finding'); ck('old sets are locked during a search', await page.evaluate('[document.getElementById("sets").inert, document.getElementById("trashAll").disabled]'), [true, true]); await idle();
  }],
  'album picker': [{ dark:true }, async ({ st, page, open, until, ck, shot }) => {
    await open(); ck('nothing chosen yet', [(await page.innerText('#album')).trim(), await page.isDisabled('#find')], ['Choose an album or dates', true]); await page.click('#album');
    const seen = () => page.evaluate('[...document.querySelectorAll("#albumList section")].map(s => [s.querySelector("h3").firstChild.textContent, ...[...s.querySelectorAll("b")].map(b => b.textContent)])');
    ck('by month, newest first', await seen(), [['August 2026', 'Beach & <i>sun</i>', 'City weekend'], ['January 2026', 'Winter walk'], ['December 2025', 'Garden', 'Cover is gone'], ['No photos yet', 'Just made']]);
    await until('document.querySelectorAll("#albumList img.cover").length === 4 && [...document.querySelectorAll("#albumList img.cover")].every(i => i.naturalWidth)'); ck('covers, and a placeholder where there is none', await page.locator('#albumList span.cover').count(), 2);
    ck('names are text', await page.locator('#albumList i').count(), 0); ck('an empty album can’t be chosen', await page.isDisabled(`[data-album="${uid(5002)}"]`)); ck('says whose it is', /Shared by Sam/.test(await page.innerText(`[data-album="${uid(5004)}"]`))); await shot('10-albums');
    await page.fill('#albumSearch', 'WALK'); ck('search', await seen(), [['January 2026', 'Winter walk']]); await page.keyboard.press('Enter'); ck('Enter in the search keeps it open', await page.evaluate('document.getElementById("albums").open'));
    await page.click('#albumList .album'); ck('chosen', [/Winter walk/.test(await page.innerText('#album')), await page.isDisabled('#find')], [true, false]); await shot('11-picked');
    await page.reload(); await until('!document.getElementById("album").disabled'); ck('remembered', /Winter walk/.test(await page.innerText('#album')));
    await page.setViewportSize({ width:390, height:800 }); await page.click('#album'); await page.waitForTimeout(200); await shot('12-albums-phone'); ck('fits a phone', await page.evaluate('document.querySelector("#albums .body").scrollWidth <= document.querySelector("#albums .body").clientWidth'));
  }],
  'both pick, then compare': [{ slow:30 }, async ({ st, page, open, find, model, mode, until, ck, removed, shot }) => {
    const text = s => page.innerText(s), flip = (s, p) => page.click(`#set-${s} .photo:nth-child(${p}) .choice [aria-pressed=false] >> nth=-1`);
    await open(); ck('starts with you, and no AI in sight', [await page.isChecked('input[value=me]'), await page.isVisible('#modelRow')], [true, false]); await find(); ck('no AI buttons', [await page.isVisible('#start'), await page.locator('#sets .primary').count()], [false, 0]);
    await model('both'); await until('S.model'); await page.click('#start'); await until('S.running'); ck('only says where it is', /^The AI is looking at set \d$/.test(await page.innerText('#live')));
    await flip(1, 1); await flip(1, 3); ck('you can pick while it works', await page.evaluate('[S.running, out(S.sets[0]).length]'), [true, 2]); await shot('13-blind'); await until('!S.running');
    await flip(2, 1); await flip(2, 1); ck('its picks stay hidden', [/Eyes open|Soft focus/.test(await text('#sets')), await page.locator('.photo.differ').count(), await page.isVisible('#trashAll'), await page.locator('#sets .danger').count()], [false, 0, false, 0]);
    ck('but it says they are there', /The AI has picked/.test(await text('#set-1')) && /You: 2 of 5 sets/.test(await text('#counts')) && /AI: 5 of 5 sets/.test(await text('#counts')));
    await page.click('#set-1 .open'); ck('not in the viewer either', /Eyes|IMG_1001/.exec(await text('#vWhy'))[0], 'IMG_1001'); await page.keyboard.press('Escape');
    await page.click('#compare'); ck('shows where you differ', [await page.locator('#sets .set').count(), await page.locator('.photo.differ').count(), /You differ on 2 photos in 1 set/.test(await text('#counts'))], [1, 2, true]); ck('with both picks and its reason', [/AI: keep[\s\S]*You: trash/.test(await page.textContent('#set-1 .photo:nth-child(1)')), /Eyes open/.test(await page.textContent('#set-1 .photo:nth-child(1)')), /Both: trash/.test(await page.textContent('#set-1 .photo:nth-child(3)'))], [true, true, true]); await shot('14-compare');
    ck('your picks are the ones that count', await page.evaluate('out(S.sets[0]).map(p => p.id)'), [uid(1), uid(3)]);
    await page.click('#set-1 [data-focus=take]'); ck('take its picks', await page.evaluate('[out(S.sets[0]).map(p => p.id), differ(S.sets[0]).length]'), [[uid(2), uid(3)], 0]); await page.click('#set-1 [data-focus=take]'); ck('and go back', await page.evaluate('out(S.sets[0]).map(p => p.id)'), [uid(1), uid(3)]);
    await page.click('#filters button:first-child'); ck('sets you skipped', /You haven’t picked yet/.test(await page.textContent('#set-3')) && await page.locator('#set-3 .danger').count() === 0);
    await page.click('#trashAll'); ck('warns that you differ', /differ on 2 photos/.test(await text('#askText'))); await page.click('#askYes'); await until('S.undo.length && !S.trashing'); ck('trashes yours', [...st.gone].sort(), [uid(1), uid(3)]);
    await page.click('#undo'); await until('!S.undo.length && !S.trashing'); await page.evaluate('S.sets.forEach(s => { s.meWas = s.me; s.me = null; }); drawStatus()'); ck('never stuck in the comparison', await page.isDisabled('#compare'), false); await page.evaluate('S.sets.forEach(s => { s.me = s.meWas; }); drawStatus()'); await mode('ai'); ck('the AI’s own picks are untouched', await page.evaluate('S.sets.map(s => kept(s).length)'), [1, 2, 1, 1, 1]); await flip(1, 2);
    await page.reload(); await until('S.model'); await page.click('#find'); await until('S.sets.length && !S.finding'); ck('all of it survives a reload', await page.evaluate('[S.mode, kept(S.sets[0]).length]'), ['ai', 2]);
    await mode('both'); await page.click('#compare'); ck('changing its pick is not its opinion', await page.evaluate('[S.sets[0].photos.map(p => aiSays(S.sets[0], p).keep), S.sets[0].photos.map(p => S.sets[0].me[p.id].keep)]'), [[true, false, false], [false, true, false]]);
    await mode('me'); ck('back to only you', [await page.evaluate('S.sets.map(s => s.status)'), await page.isVisible('#modelRow')], [['done', 'done', 'waiting', 'waiting', 'waiting'], false]);
  }],
  'picks from before': [{}, async ({ page, open, find, mode, until, ck }) => {
    await open(); await find(); await page.evaluate(`(() => { const [a, b] = S.sets, marks = (s, why) => Object.fromEntries(s.photos.map((p, i) => [p.id, { keep:!i, why }])); localStorage.setItem(store.key('album-' + S.album.id), JSON.stringify({ [a.key]:{ marks:marks(a, 'Sharp'), sure:true }, [b.key]:{ marks:marks(b, ''), sure:true } })); localStorage.setItem(store.key('options'), JSON.stringify({ connected:true, model:'x', album:S.pick })); })()`);
    await page.reload(); await until('!document.getElementById("album").disabled'); await page.click('#find'); await until('S.sets.length && !S.finding'); ck('AI users stay in AI mode, with its picks', await page.evaluate('[S.mode, S.sets[0].status, !!S.sets[1].ai]'), ['ai', 'done', false]);
    await mode('me'); ck('and yours are yours', await page.evaluate('S.sets.slice(0, 2).map(s => s.status)'), ['waiting', 'done']);
  }],
  'saved choices': [{ think:true, plain:true }, async ({ st, page, open, find, model, until, ck, req }) => {
    await open(); await model(); await until('S.model'); await page.click('#openOptions'); await page.selectOption('#model', 'other-vision'); await page.click('#saveOptions'); await find();
    await page.evaluate('view(S.sets[0], 1)'); const lit = () => page.evaluate('document.querySelector("#viewer .top [aria-pressed=true]")?.textContent || ""'); ck('viewer before', await lit(), ''); await page.evaluate('void run()'); await until('S.sets[0].status === "done"'); ck('viewer follows the model', await lit(), 'Trash'); await page.keyboard.press('Escape');
    await until('!S.running'); ck('answers with a thinking block', await page.evaluate('S.sets.every(s => s.status === "done")'));
    st.modelOff = true; st.fav.add(uid(2)); await page.reload(); await until('!document.getElementById("album").disabled'); await find(); ck('a new favorite is kept', await page.evaluate('S.sets[0].marks[S.sets[0].photos[1].id].keep')); ck('the others are not', await page.evaluate('out(S.sets[0]).length'), 1);
    st.dups = [{ duplicateId:'x', assets:PHOTOS.filter(a => [uid(1), uid(4)].includes(a.id)) }]; const how = async v => { await page.click('#openOptions'); await page.selectOption('#how', v); await page.click('#saveOptions'); await page.click('#find'); await until('!S.finding'); };
    await how('immich'); ck('Immich’s duplicates alone', await page.evaluate('S.sets.map(s => s.photos.length)'), [2]); await page.click('#set-1 .photo:nth-child(2) .choice [aria-pressed=false] >> nth=-1');
    await how('both'); ck('joined with the time-based sets', await page.evaluate('S.sets.map(s => s.photos.length)'), [5, 5, 14, 3]);
    await how('time'); ck('other options don’t cost you choices', await page.evaluate('S.sets.map(s => s.status)'), Array(5).fill('done'));
    st.modelOff = false; await page.reload(); await until('S.model'); ck('the model is remembered', await page.evaluate('document.getElementById("model").value'), 'other-vision');
    await find(); await page.evaluate('Storage.prototype.setItem = () => { throw new Error("full"); }'); await page.click('#set-3 .photo:nth-child(2) .choice [aria-pressed=false] >> nth=-1'); ck('says when nothing can be saved', /storage is full/.test(await page.innerText('#toasts')));
  }],
  'photo size': [{}, async ({ st, page, open, find, model, until, ck }) => {
    const size = async v => { await page.click('#openOptions'); await page.selectOption('#detail', v); await page.click('#saveOptions'); st.asked.length = 0; await page.evaluate('void run(S.sets[0])'); await until('S.running'); await until('!S.running'); return st.asked[0].sizes; };
    st.heic.add(uid(2)); await open(); await model(); await until('S.model'); await find();
    ck('1024', (await size('1024'))[0], [1024, 768]); ck('1440 never enlarges the preview', (await size('1440'))[0], [1280, 960]); ck('no message about size', await page.locator('.toast').count(), 0);
    st.opensHeic = true; ck('original: up to what the model reads, and HEIC untouched', await size('original'), [[2069, 1551], 'HEIC of ' + uid(2), [2069, 1551]]); ck('asked once', st.asked.length, 1); ck('nothing to say', await page.locator('.toast').count(), 0);
    st.opensHeic = false; await size('original'); ck('refused: once more, with the preview', st.asked.map(a => a.sizes[1]), ['HEIC of ' + uid(2), [1280, 960]]); ck('and says so', /didn’t take HEIC/.test(await page.innerText('#toasts'))); ck('picked all the same', await page.evaluate('aiPicked(S.sets[0])'));
    st.opensHeic = true; await page.evaluate('document.querySelectorAll(".toast").forEach(t => t.remove())'); await page.route('**/tools/cleaner/original/*', x => x.fulfill({ status:404, body:'' })); await size('original'); ck('older Caddy file: the preview, and what to do', [st.asked.map(a => a.sizes[1]), /older cleaner.caddy/.test(await page.innerText('#toasts')), await page.evaluate('aiPicked(S.sets[0])')], [[[1280, 960]], true, true]);
    await page.unroute('**/tools/cleaner/original/*'); await page.route('**/tools/cleaner/original/*', x => x.fulfill({ status:400, body:'{"message":"Not found or no asset.download access"}' })); await size('original'); ck('no download access: the preview for that one', st.asked.map(a => a.sizes[1]), [[1280, 960]]);
  }],
  'the AI is kept busy': [{ slow:110, photoWait:200 }, async ({ st, page, open, find, model, until, ck }) => {
    await open(); await model(); await until('S.model'); await find(); st.calls.length = 0; await page.click('#start'); await until('S.running'); await until('!S.running', 30000);
    if (process.env.TIMES) console.log('waits between requests, ms:', st.gaps.join(' '));
    ck('the next photos are ready when it is', st.gaps.every(g => g < 200)); ck('one request at a time', st.most, 1); ck('all sets', await page.evaluate('S.sets.every(aiPicked)'));
    const loads = st.calls.filter(c => c.size === 'preview').map(c => c.p); ck('no photo is loaded twice', loads.length, new Set(loads).size);
  }],
  'two sets at once': [{ slow:150 }, async ({ st, page, open, find, model, until, ck, shot }) => {
    await open(); await model(); await until('S.model'); await page.click('#openOptions'); await page.selectOption('#atOnce', '2'); await page.click('#saveOptions'); await find();
    await page.click('#start'); await until('S.sets.filter(s => s.busy).length === 2'); ck('says which', await page.innerText('#live'), 'The AI is looking at sets 1, 2'); st.slow = 20;
    await until('!S.running'); ck('two, never more', st.most, 2); ck('all sets, once each', [await page.evaluate('S.sets.every(aiPicked)'), st.asked.length], [true, 7]); ck('each got its own answer', await page.evaluate('S.sets.map(s => Object.keys(s.ai).length)'), [3, 2, 5, 14, 3]);
    await page.click('#openOptions'); await page.click('#forget'); await page.click('#closeOptions'); [1, 4, 6].forEach(n => st.bad.add(uid(n))); await page.click('#start'); await until('S.running'); await until('!S.running'); ck('failures stop it here too', [/three failed/.test(await page.innerText('#alertText')), await page.evaluate('S.sets.some(s => s.busy)')], [true, false]);
    st.bad.clear(); await page.click('#start'); await until('S.sets.filter(s => s.busy).length === 2'); await page.click('#start'); await until('!S.running', 3000); ck('pause stops both', await page.evaluate('S.sets.some(s => s.busy)'), false);
  }],
  'viewer': [{}, async ({ page, open, find, until, ck, shot }) => {
    const now = () => page.innerText('#vCount'), rest = async () => { for (let was = -1, x; (x = await page.evaluate('document.getElementById("slides").scrollLeft')) !== was; was = x) await page.waitForTimeout(200); return [await now(), await page.evaluate('(() => { const b = document.getElementById("slides").getBoundingClientRect(), n = document.querySelector("#slides .now").getBoundingClientRect(); return Math.abs(b.x + b.width / 2 - n.x - n.width / 2) < 3; })()')]; };
    await open(); await find(); await page.click('#set-4 .photo:nth-child(2) .open'); ck('a click on the photo opens it, large', [await page.evaluate('document.getElementById("viewer").open'), ...await rest(), await page.evaluate('S.sets[3].status')], [true, '2 / 14', true, 'waiting']);
    for (let n = 0; n < 6; n++) await page.click('#vNext', { delay:5 }); ck('quick clicks: all count, nothing selected', [...await rest(), await page.evaluate('String(getSelection())')], ['8 / 14', true, '']); await shot('15-viewer');
    await page.dblclick('#vPrev'); ck('double click', [...await rest(), await page.evaluate('getSelection().type !== "Range"')], ['6 / 14', true, true]);
    await page.mouse.move(700, 500); await page.mouse.wheel(0, 120); await page.waitForTimeout(250); await page.mouse.wheel(0, 120); ck('wheel forwards', await rest(), ['8 / 14', true]); await page.waitForTimeout(250); await page.mouse.wheel(0, -120); ck('wheel back', await rest(), ['7 / 14', true]);
    await page.evaluate('document.getElementById("slides").scrollTo({ left:middle(9), behavior:"smooth" })'); ck('a swipe', await rest(), ['10 / 14', true]);
    await page.click('#film button:nth-of-type(14)'); ck('the strip', await rest(), ['14 / 14', true]); ck('ends there', await page.isDisabled('#vNext')); await page.keyboard.press('ArrowRight'); ck('and stays', await rest(), ['14 / 14', true]);
    await page.click('#vTrash'); ck('trash from here', await page.evaluate('[out(S.sets[3]).map(p => p.id), document.querySelector("#film button:nth-of-type(14)").className, document.querySelector("#film button:nth-of-type(1)").className]'), [[uid(24)], 'trash', 'keep']);
    await page.keyboard.press('Escape'); await until('!!document.activeElement.dataset.focus').catch(() => {}); ck('back to the photo you were on', await page.evaluate('document.activeElement.dataset.focus'), 'view' + uid(24));
    await page.click('#set-1 .photo:nth-child(2) .choice .yes'); ck('Keep first: only that one stays', await page.evaluate('S.sets[0].photos.map(p => S.sets[0].me[p.id].keep)'), [false, true, false]); await page.click('#set-1 .photo:nth-child(3) .choice .yes'); ck('and a second one', await page.evaluate('kept(S.sets[0]).length'), 2); await page.click('#set-1 .photo:nth-child(3) .choice .yes'); ck('again changes nothing', await page.evaluate('kept(S.sets[0]).length'), 2);
    await page.click('#set-2 .photo:nth-child(1) .choice .yes'); ck('a favorite stays too', await page.evaluate('kept(S.sets[1]).length'), 2); await page.click('#set-3 .photo:nth-child(1) .choice button:last-child'); ck('Trash first: only that one goes', await page.evaluate('out(S.sets[2]).length'), 1);
    await page.setViewportSize({ width:390, height:800 }); await page.click('#set-5 .open'); await rest(); await page.keyboard.press('k'); ck('Keep in the large view: the best one', await page.evaluate('S.sets[4].photos.map(p => S.sets[4].me[p.id].keep)'), [true, false, false]); await shot('16-viewer-phone');
  }],
  'compare with sliders': [{}, async ({ page, open, find, until, ck, shot }) => {
    const see = () => page.evaluate('({ shown:S.view.shown.map(n => n + 1), cuts:S.view.cuts.map(c => Math.round(c * 100)), now:S.view.i + 1 })'), box = () => page.evaluate('(() => { const b = document.getElementById("wipe").getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })()');
    const drag = async (from, to) => { const [x, y, w, t] = await box(); await page.mouse.move(x + w * from, y + t / 2); await page.mouse.down(); await page.mouse.move(x + w * (from + to) / 2, y + t / 2); await page.mouse.move(x + w * to, y + t / 2); await page.mouse.up(); };
    await open(); await find(); await page.click('#set-1 .open'); await page.click('#vWipe'); await until('document.querySelector("#wipe img").naturalWidth && document.getElementById("wipe").clientHeight > 200'); ck('one slider between each two', [await see(), await page.locator('.bar-v').count()], [{ shown:[1, 2, 3], cuts:[0, 33, 67, 100], now:1 }, 2]); await shot('17-wipe');
    const [x, y, w, t] = await box(), top = f => page.evaluate(([x, y]) => +document.elementFromPoint(x, y).closest('.layer').dataset.n + 1, [x + w * f, y + t * .8]); ck('each photo in its own part', [await top(.1), await top(.5), await top(.9)], [1, 2, 3]);
    await drag(1 / 3, .5); ck('drag a slider', (await see()).cuts, [0, 50, 67, 100]); await drag(.5, .9); ck('it pushes the next one', (await see()).cuts, [0, 90, 90, 100]); ck('and shows more', await top(.8), 1);
    await drag(.9, .95); await drag(.9, .2); ck('sliders on one spot come apart', (await see()).cuts, [0, 20, 95, 100]);
    await page.mouse.click(x + w * .5, y + t * .8); ck('click a photo to choose it', (await see()).now, 2); await page.keyboard.press('k'); ck('Keep it', await page.evaluate('kept(S.sets[0]).map(p => p.id)'), [uid(2)]); ck('the tags say so', await page.evaluate('[...document.querySelectorAll(".tag")].map(t => t.className)'), ['tag trash', 'tag keep now', 'tag trash']);
    await page.mouse.move(x + w / 2, y + t / 2); await page.mouse.wheel(0, -500); await page.waitForTimeout(100); ck('the wheel zooms all of them alike', await page.evaluate('[S.view.zoom.z > 1.3, new Set([...document.querySelectorAll("#wipe img")].map(i => i.style.transform)).size, S.view.i]'), [true, 1, 1]); await shot('18-zoom'); await drag(.5, .6); ck('drag to move', await page.evaluate('S.view.zoom.x > -9999 && S.view.i'), 1);
    await page.focus('.bar-v'); await page.keyboard.press('ArrowRight'); ck('sliders by keyboard', (await see()).cuts[1], 22); await page.keyboard.press('Escape');
    await page.click('#set-4 .photo:nth-child(6) .open'); await until('S.view.shown'); ck('remembered; a large set starts with four', (await see()).shown, [5, 6, 7, 8]); await page.click('#film button:nth-of-type(12)'); ck('add one', await see(), { shown:[5, 6, 7, 8, 12], cuts:[0, 20, 40, 60, 80, 100], now:12 }); await page.click('#film button:nth-of-type(5)'); ck('take one out', (await see()).shown, [6, 7, 8, 12]); await shot('19-wipe-many');
    await page.keyboard.press('c'); ck('back to one photo, the same one', [await page.innerText('#vCount'), await page.isVisible('#stage'), await page.isVisible('#vPrev')], ['12 / 14', false, true]); await page.waitForTimeout(300); ck('and it stays', await page.innerText('#vCount'), '12 / 14');
  }],
  'a range of dates': [{ ahead:12 }, async ({ st, page, open, until, ck, shot }) => {
    const search = async () => { await page.click('#find'); await until('!S.finding && S.album'); return page.evaluate('S.sets.map(s => s.photos.length)'); }, dates = async (a, b) => { await page.click('#album'); await page.click('[data-tab=dates]'); await page.fill('#from', a); await page.fill('#to', b); await page.click('#useDates'); };
    await open(); await page.click('#album'); ck('albums first', [await page.isVisible('#albumTab'), await page.isVisible('#datesTab')], [true, false]); await page.click('[data-tab=dates]'); ck('no dates, no button', await page.isDisabled('#useDates'));
    ck('shortcuts', await page.evaluate('presets().map(p => p[0]).join() + presets().every(p => isDay(p[1]) && isDay(p[2]) && p[1] <= p[2])'), 'Today,Last 7 days,Last 30 days,This month,Last month,This yeartrue'); await page.click('#presets button:nth-child(5)'); ck('fill both', await page.evaluate('document.getElementById("from").value.endsWith("-01") && document.getElementById("to").value >= document.getElementById("from").value')); await page.waitForTimeout(150); await shot('20-dates'); await page.keyboard.press('Escape');
    await dates('2026-08-02', '2026-08-03'); ck('says which', /Aug 2 – 3, 2026/.test(await page.innerText('#album'))); ck('only those days, by the date on the photo, also without an album', await search(), [2, 6]); ck('asks for the timeline, not an album', st.asks.at(-1), { visibility:'timeline' }); ck('counts them', /8 photos in 2 sets, out of 8 from Aug 2/.test(await page.innerText('#message')), true);
    await page.click('#set-1 .photo:nth-child(1) .choice .yes'); await dates('2026-08-05', '2026-08-01'); ck('either way round', await page.evaluate('S.range'), { from:'2026-08-01', to:'2026-08-05' }); ck('a longer range, without other people’s', await search(), [3, 2, 6, 14, 3]); ck('picks carry over between ranges', await page.evaluate('S.sets.map(s => s.status)'), ['waiting', 'done', 'waiting', 'waiting', 'waiting']);
    await page.reload(); await until('!document.getElementById("album").disabled'); ck('remembered', /Aug 1 – 5, 2026/.test(await page.innerText('#album'))); await dates('2026-08-04', ''); ck('one date is one day', await search(), [14]); await dates('2024-01-01', '2024-01-02'); ck('nothing there', [await search(), /No similar photos/.test(await page.innerText('#empty'))], [[], true]);
  }],
  'zoom': [{}, async ({ st, page, open, find, until, ck, shot }) => {
    const at = () => page.evaluate('({ photo:S.view.i + 1, z:Math.round(S.view.zoom.z * 10) / 10, on:!!S.view.zooming })'), cursor = () => page.evaluate('getComputedStyle(document.getElementById("slides")).cursor'), rest = () => page.waitForTimeout(450), press = () => page.mouse.click(700, 400, { button:'middle' });
    const eye = () => page.evaluate('(() => { const r = document.querySelector("#slides .now").getBoundingClientRect(); return [Math.round((700 - r.x) / r.width * 100), Math.round((400 - r.y) / r.height * 100), r.width]; })()');
    await open(); await find(); await page.click('#set-4 .photo:nth-child(3) .open'); await rest(); const before = await eye(), c0 = await cursor(); await page.mouse.move(700, 400); await page.mouse.wheel(0, 120); await rest(); ck('the wheel turns pages', await at(), { photo:4, z:1, on:false });
    await press(); ck('pressing it starts zooming, and the cursor says so', [await at(), c0 !== 'zoom-in', await cursor()], [{ photo:4, z:1, on:true }, true, 'zoom-in']); st.calls.length = 0;
    for (let n = 0; n < 4; n++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(60); } const now = await at(), near = await eye(); ck('now it zooms, on the same photo', [now.photo, now.z > 1.3, /×/.test(await page.innerText('#vZoom'))], [4, true, true]); ck('settled first', await page.evaluate('Math.abs(document.getElementById("slides").scrollLeft - middle(S.view.i)) < 1')); ck('towards the pointer', Math.abs(near[0] - before[0]) < 3 && Math.abs(near[1] - before[1]) < 3); await rest(); ck('and gets a sharper photo', st.calls.some(c => c.p.endsWith(uid(14) + '/original'))); await shot('21-zoom');
    await page.keyboard.press('ArrowRight'); await rest(); const still = await eye(); ck('next photo, same spot, same zoom', [await at(), near.every((v, k) => Math.abs(v - still[k]) <= 2)], [{ ...now, photo:5 }, true]);
    const edges = () => page.evaluate('(() => { const r = document.querySelector("#slides .now").getBoundingClientRect(), z = zoomed(); return [r.left - z.left, r.top - z.top, r.right - z.left - z.w, r.bottom - z.top - z.t].map(Math.round); })()'), box = await page.evaluate('(() => { const z = zoomed(); return [z.left, z.top, z.w, z.t]; })()');
    await page.mouse.move(750, 430); const right = await eye(); await page.mouse.move(700, 400); ck('the photo follows the mouse, and comes back', [right[0] > near[0], (await eye()).every((v, k) => Math.abs(v - near[k]) <= 2)], [true, true]);
    await page.mouse.move(box[0] + 1, box[1] + 1); const [l, u] = await edges(); await page.mouse.move(box[0] + box[2] - 1, box[1] + box[3] - 1); const [, , rr, bb] = await edges(); ck('up to every edge', [l, u, rr, bb].every(v => Math.abs(v) <= 3)); await page.mouse.move(20, 400); ck('and never past it', (await edges())[0], 0); ck('cursor still says zoom', await cursor(), 'zoom-in'); await page.mouse.move(700, 400);
    await press(); const mid = await page.evaluate('document.getElementById("viewer").classList.contains("easing")'); await rest(); ck('pressing again glides back out and turns pages again', [mid, await at(), await cursor() !== 'zoom-in', await page.evaluate('document.querySelector("#slides .now").style.transform')], [true, { photo:5, z:1, on:false }, true, '']); await page.mouse.wheel(0, 120); await rest(); ck('really', (await at()).photo, 6);
    await page.keyboard.press('z'); await page.mouse.wheel(0, -240); await page.waitForTimeout(80); await page.keyboard.press('Escape'); await rest(); ck('Escape leaves the zoom first', [await at(), await page.evaluate('document.getElementById("viewer").open')], [{ photo:6, z:1, on:false }, true]);
    await page.keyboard.press('z'); await page.mouse.wheel(0, -240); await page.waitForTimeout(80); await page.keyboard.press('c'); await until('S.wipe && document.querySelector("#wipe img").naturalWidth'); ck('comparing starts unzoomed', await at(), { photo:6, z:1, on:false }); await page.mouse.move(700, 400); await page.mouse.wheel(0, -360); await page.waitForTimeout(80); ck('there the wheel zooms right away', (await at()).z > 1.3); const x0 = await page.evaluate('S.view.zoom.x'); await page.mouse.move(740, 480); ck('there it stays put while you reach for a slider', await page.evaluate('S.view.zoom.x'), x0); await page.mouse.down(); await page.mouse.move(780, 480, { steps:3 }); ck('and drags', [await page.evaluate('S.view.zoom.x') > x0, await page.evaluate('getComputedStyle(document.getElementById("wipe")).cursor')], [true, 'grabbing']); await page.mouse.up(); await page.mouse.move(700, 400); await press(); await rest(); ck('and pressing it resets', (await at()).z, 1);
  }],
  'click beside the photo': [{}, async ({ page, open, find, until, ck }) => {
    const isOpen = () => page.evaluate('document.getElementById("viewer").open'), rest = () => page.waitForTimeout(450), show = async () => { if (!await isOpen()) await page.click('#set-1 .photo:nth-child(2) .open'); await rest(); };
    await page.setViewportSize({ width:1400, height:600 }); await open(); await find(); await show(); await page.mouse.click(700, 250); ck('on the photo: stays', await isOpen()); await page.mouse.click(400, 250); ck('black beside a narrow photo: closes', await isOpen(), false);
    await show(); for (let n = 0; n < 4; n++) { await page.mouse.click(1364, 250); await page.waitForTimeout(60); } await rest(); ck('clicking on past the last photo doesn’t', [await isOpen(), await page.innerText('#vCount')], [true, '3 / 3']);
    await page.setViewportSize({ width:1400, height:1000 }); await rest(); await page.mouse.click(60, 300); await rest(); ck('on a neighbour: goes there', [await isOpen(), await page.innerText('#vCount')], [true, '2 / 3']); await page.click('#vWhy'); ck('text below: stays', await isOpen());
    await page.setViewportSize({ width:1400, height:600 }); await page.keyboard.press('z'); await page.mouse.click(400, 250); ck('not while zooming', await isOpen()); await page.keyboard.press('z'); await rest(); await page.keyboard.press('c'); await until('S.wipe && document.querySelector("#wipe img").naturalWidth && document.getElementById("wipe").clientHeight > 200'); const b = await page.evaluate('(() => { const r = document.getElementById("wipe").getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()');
    await page.mouse.move(b[0] + b[2] / 3, b[1] + b[3] / 2); await page.mouse.down(); await page.mouse.move(20, 250, { steps:4 }); await page.mouse.up(); ck('letting go of a slider out there doesn’t', await isOpen()); await page.mouse.click(20, 250); ck('comparing: beside the photos closes too', await isOpen(), false);
  }],
  'reset picks': [{}, async ({ st, page, open, find, model, until, ck, shot }) => {
    const saved = () => page.evaluate('Object.entries(localStorage).filter(([k]) => k.includes("album-")).map(([k, v]) => Object.keys(JSON.parse(v)).length).sort()'), answer = async yes => { await page.click('#reset'); await page.click(yes ? '#askYes' : '#askNo'); };
    await open(); await model(); await until('S.model'); await find(); ck('nothing to reset yet', await page.isVisible('#reset'), false);
    await page.evaluate('store.write("album-other", { x:{ me:{} } })'); await page.click('input[value=ai]'); await page.click('#start'); await until('S.running'); ck('not while the AI is at work', await page.evaluate('$("reset").hidden || $("reset").disabled')); await until('!S.running'); await shot('22-reset');
    await page.click('#set-1 .head .danger'); if (await page.isVisible('#askYes')) await page.click('#askYes'); await until('S.sets[0].final && !S.trashing'); const calls = st.calls.filter(c => c.m !== 'GET').length;
    await answer(false); ck('asks first', await page.evaluate('S.sets.filter(s => s.ai).length'), 5); await answer(true); await until('!S.sets.some(hasPicks)'); ck('clears these, but not what is in the trash', await page.evaluate('S.sets.map(s => s.status)'), ['trashed', 'waiting', 'waiting', 'waiting', 'waiting']); ck('other albums keep theirs', await saved(), [0, 1]); ck('nothing left to reset', await page.isVisible('#reset'), false); ck('Immich is left alone', st.calls.filter(c => c.m !== 'GET').length, calls);
    await page.click('#start'); await until('S.running'); await until('!S.running'); ck('and the AI can start over', await page.evaluate('S.sets.filter(s => s.status === "done").length'), 4);
  }],
  'skip small sets': [{}, async ({ st, page, open, find, model, until, ck, shot }) => {
    const set = async (n, v) => { await page.click('#openOptions'); await page.fill('#maxKeep', String(n)); await page.selectOption('#small', v); await page.click('#closeOptions'); }, status = () => page.evaluate('S.sets.map(s => s.status)'), left = () => page.evaluate('S.sets.filter(aiMissing).length'), run = async () => { await page.click('#start'); await until('S.running'); await until('!S.running'); };
    await open(); await model(); await until('S.model'); await find(); await page.click('input[value=ai]'); await set(3, 'ask'); ck('off unless chosen', await left(), 5); await set(0, 'skip'); ck('no limit: nothing to skip', await left(), 5); await set(3, 'skip'); ck('at or below the number', await left(), 2);
    await until('/skipped/.test(document.getElementById("counts").textContent)'); ck('counted apart', /0 of 2 sets picked\s*3 skipped/.test(await page.innerText('#counts'))); await run(); ck('only the bigger ones are asked', [await status(), st.asked.some(a => a.sizes.length < 4 && a.sizes.length === 3)], [['waiting', 'waiting', 'done', 'done', 'waiting'], false]); ck('all done, and it says so', [await page.getAttribute('#bar', 'aria-valuenow'), /Skipped, no more than 3 photos/.test(await page.textContent('#set-1 .head')), /Skipped \(3\)/.test(await page.innerText('#filters')), /Not picked yet/.test(await page.innerText('#filters')), await page.isDisabled('#start')], ['100', true, true, false, true]); await shot('23-skipped');
    ck('nothing in them is trashed', await page.evaluate('S.sets.filter(ready).every(s => s.photos.length > 3)')); await page.click('#set-1 .head .primary'); await until('S.running'); await until('!S.running'); ck('one can still be asked by itself', await status(), ['done', 'waiting', 'done', 'done', 'waiting']);
    await page.click('input[value=both]'); ck('comparing: you pick them, the AI doesn’t', [/The AI skips this one/.test(await page.textContent('#set-2 .head')), await page.isVisible('#set-2 .choice')], [true, true]); await page.click('input[value=me]'); ck('by hand: nothing is skipped', await page.evaluate('S.sets.some(skipped)'), false);
    await page.reload(); await until('S.albums.length'); ck('remembered', await page.evaluate('[$("small").value, $("maxKeep").value]'), ['skip', '3']); ck('no trashing', st.calls.filter(c => c.m === 'DELETE').length, 0);
  }],
  'review fixes': [{}, async ({ st, page, open, find, model, mode, until, ck }) => {
    const run = async (n = '') => { await page.evaluate(`void run(${n})`); await until('S.running'); await until('!S.running'); }, rest = () => page.waitForTimeout(450), isOpen = () => page.evaluate('document.getElementById("viewer").open');
    await open(); await page.click('#album'); await page.click('[data-tab=dates]'); await page.fill('#from', '2026-08-01'); await page.fill('#to', '2026-08-02'); await page.focus('#to'); await page.keyboard.press('Enter'); ck('Enter uses the dates', [await page.evaluate('document.getElementById("albums").open'), await page.evaluate('[S.pick, S.range.from, S.range.to]')], [false, ['dates', '2026-08-01', '2026-08-02']]);
    await page.evaluate(`picked('${uid(5000)}')`); st.heic.add(uid(2)); await model(); await until('S.model'); await find(); await page.click('#openOptions'); await page.selectOption('#detail', 'original'); await page.click('#saveOptions'); st.opensHeic = true;
    for (const [code, text] of [[400, 'the prompt with its images is 140000 tokens, more than the context of 131072'], [503, 'too many images are waiting to be encoded; try again shortly']]) { st.refuse = [code, text]; await run('S.sets[0]'); ck(`${code}: fails this set, with its own reason`, [await page.evaluate('[!!S.noHeic, S.sets[0].aiError.includes("' + text + '")]'), await page.locator('.toast', { hasText:'HEIC' }).count()], [[false, true], 0]); }
    ck('worth a look', await page.evaluate('FILTERS.look[1](S.sets[0])')); await page.click('#set-1 .photo:nth-child(1) .choice .yes'); ck('not once you have picked', [await page.evaluate('FILTERS.look[1](S.sets[0])'), await page.locator('#set-1 .flag').count()], [false, 0]); st.refuse = null;
    const yours = 'out(S.sets[0]).map(p => p.id)', want = await page.evaluate(yours); await mode('both'); ck('your picks from AI mode are yours', await page.evaluate(yours), want); await run(); ck('and the AI doesn’t replace them', [await page.evaluate(yours), await page.evaluate('aiPicked(S.sets[0])')], [want, true]);
    await page.evaluate('S.sets[1].me = null; Object.assign(S.sets[1], { ai:allKept(S.sets[1]), hand:true }); saveChoices()'); await find(); ck('saved ones too', await page.evaluate('[!!S.sets[1].me, S.sets[1].ai, S.sets[1].hand]'), [true, null, false]);
    ck('no doubt', await page.evaluate('["None.", "No doubt, photo 2 is clearly the sharpest.", "There is no doubt here", "I’m sure", "No clear winner: 2 and 3 are the same", "No, I can’t tell them apart", "No doubt about 1, but 2 and 3 are equal", "Photos 2 and 3 match", "Not sure about 2"].map(noDoubt)'), [true, true, true, true, false, false, false, false, false]);
    await page.setViewportSize({ width:1400, height:600 }); await mode('me'); await page.evaluate('document.getElementById("set-1").scrollIntoView()'); await page.locator('#set-1 .photo:nth-child(1) .open').dblclick(); await rest(); ck('a double-click opens it, on that photo', [await isOpen(), await page.innerText('#vCount')], [true, '1 / 3']); await rest(); await page.mouse.click(400, 250); ck('a click beside it still closes', await isOpen(), false);
    await page.evaluate('window.mm = matchMedia; window.matchMedia = q => /hover/.test(q) ? { matches:false } : mm(q)'); await page.click('#set-1 .photo:nth-child(2) .open'); await rest(); await page.click('#vZoom'); await page.waitForTimeout(80); const z = await page.evaluate('({ ...S.view.zoom })'); ck('touch: Zoom zooms, to the middle', [z.z, z.x < 0, z.y < 0], [2.5, true, true]);
    await page.evaluate('(() => { const o = t => new PointerEvent(t, { bubbles:true, pointerId:1, pointerType:"touch", clientX:t === "pointermove" ? 760 : 700, clientY:300 }), b = document.getElementById("slides"); b.setPointerCapture = () => {}; b.dispatchEvent(o("pointerdown")); b.dispatchEvent(o("pointermove")); b.dispatchEvent(o("pointerup")); })()'); ck('and a finger moves it', await page.evaluate('S.view.zoom.x') - z.x, 60); await page.click('#vZoom'); await rest(); ck('and back', await page.evaluate('S.view.zoom.z'), 1); await page.keyboard.press('Escape'); await page.evaluate('window.matchMedia = mm');
    st.photoWait = 700; await page.click('#set-4 .photo:nth-child(1) .open'); await rest(); await page.keyboard.press('z'); await page.mouse.move(700, 250); await page.mouse.wheel(0, -500); await page.waitForTimeout(60); await page.evaluate('go(9)'); await page.waitForTimeout(1200); ck('a late preview doesn’t replace the sharp photo', await page.evaluate('/fullsize/.test(document.querySelector("#slides .now").src)'));
  }],
  'model evaluation': [{}, async ({ st, page, open, find, pick, until, ck, shot }) => {
    const rows = () => page.evaluate('[...document.querySelectorAll("#evalRows tr")].map(r => [...r.querySelectorAll("td")].slice(0, 5).map(c => c.textContent))'), picks = () => page.evaluate('JSON.stringify(Object.entries(localStorage).filter(([k]) => k.includes("album-")))');
    await open(); await find(); for (const n of [1, 3]) await page.click(`#set-${n} .photo:nth-child(1) .choice .yes`); const before = await picks(); await page.click('#openOptions'); ck('a way there, in a new tab', [await page.getAttribute('#options a', 'href'), await page.getAttribute('#options a', 'target')], ['#evaluate', '_blank']); await page.click('#closeOptions');
    await page.evaluate('location.hash = "evaluate"'); await until('evaluating && !document.getElementById("album").disabled'); ck('a page of its own', [await page.innerText('#title'), await page.isVisible('#modes'), await page.isVisible('#run'), await page.isVisible('#modelRow'), await page.isDisabled('#evalStart')], ['Model evaluation', false, false, true, true]);
    await page.click('#openOptions'); await page.fill('#llm', st.model); await page.selectOption('#atOnce', '2'); await page.click('#saveOptions'); await page.click('#connect'); await until('S.model'); await page.click('#find'); await until('!S.finding && S.sets.length'); ck('says what it will do', /4 sets, 12 questions. You picked 2 of these/.test(await page.innerText('#evalState'))); ck('no workflow', [await page.isVisible('#sets'), await page.isVisible('#filters')], [false, false]);
    const go = async () => { await page.click('#evalStart'); await until('S.running'); await until('!S.running'); }; await go(); ck('a model that likes the first photo', await rows(), [['100% (8 of 8)', '0 photos', '0% (0 of 4)', '100% (4 of 4)', '100% / 0%']]); ck('shows where', await page.locator('#evalSets section').count(), 4); await until('[...document.querySelectorAll("#evalSets img")].slice(0, 3).every(i => i.naturalWidth)'); await shot('24-evaluation');
    st.fair = true; await page.click('#openOptions'); await page.selectOption('#model', 'other-vision'); await page.click('#saveOptions'); await go(); const [fair] = await rows(); ck('one that goes by the photos', [fair[2], fair[3], (await rows()).length], ['0% (0 of 4)', '0% (0 of 4)', 2]); const [f, l] = fair[4].match(/\d+/g); ck('first and last alike', f, l);
    st.slow = 80; await page.click('#evalStart'); await until('S.running'); await page.click('#evalStart'); await until('!S.running', 5000); ck('stops', (await rows()).length, 2); st.slow = 0; st.refuse = [400, 'too long for the context']; await go(); ck('failures are named, and make no result', [/4 sets left out.*too long/.test(await page.innerText('#evalSay')), (await rows()).length], [true, 2]); st.refuse = null;
    ck('picks are untouched', await picks(), before); ck('nothing trashed', st.calls.filter(c => c.m === 'DELETE').length, 0);
    await page.setViewportSize({ width:390, height:800 }); ck('fits a phone', await page.evaluate('document.getElementById("scroll").scrollWidth <= document.getElementById("scroll").clientWidth')); await page.reload(); await until('!document.getElementById("evalResults").hidden'); ck('results are remembered', (await rows()).length, 2); await page.click('#evalClear'); ck('and can be cleared', await page.isVisible('#evalResults'), false);
  }],
  'failing photos': [{}, async ({ st, page, open, find, model, until, ck }) => {
    await open(); await model(); await until('S.model'); await find(); [1, 4, 6].forEach(n => st.bad.add(uid(n)));
    await page.click('#start'); await until('S.running'); await until('!S.running'); ck('stops after three', await page.evaluate('S.sets.map(s => s.status)'), ['error', 'error', 'error', 'waiting', 'waiting']);
    await page.click('#start'); await until('S.running'); await until('!S.running'); ck('gets past them the next time', await page.evaluate('S.sets.map(s => s.status)'), ['error', 'error', 'error', 'done', 'done']);
    st.bad.clear(); st.calls.length = 0; await page.click('#start'); await until('S.running'); await until('!S.running'); ck('and works once they load', await page.evaluate('S.sets.every(s => s.status === "done")'));
    ck('with a new address, past Immich’s service worker', st.calls.some(c => c.p.includes(uid(1)) && /size=preview.*retry=/.test(c.search)));
  }],
  'model trouble': [{ cors:false }, async ({ st, page, open, find, model, until, ck }) => {
    await open(); ck('no contact before it is asked for', await page.innerText('#modelName'), 'No model connected'); await model(); await until('!document.getElementById("alert").hidden');
    ck('explains allowed origins', /allow requests from http:\/\/immich.localhost/.test(await page.innerText('#alert'))); await find(); ck('grouping works without it', await page.evaluate('S.sets.length'), 5);
    st.cors = true; st.plain = true; st.bad.add(uid(4)); await page.click('#connect'); await until('S.model'); await page.click('#start'); await until('S.running'); await until('!S.running');
    ck('a photo that fails to load skips its set', await page.evaluate('S.sets.map(s => s.status)'), ['done', 'error', 'done', 'done', 'done']); ck('works without the extras', st.asked.some(a => !a.body.includes('response_format')));
    await page.click('#openOptions'); await page.click('#forget'); ck('forgets choices', await page.evaluate('[S.sets.every(s => s.status === "waiting"), Object.keys(localStorage).filter(k => k.includes("album-")).length]'), [true, 0]); await page.click('#closeOptions');
    st.slow = 80; await page.click('#start'); await until('S.sets[0].busy'); await page.click('#start'); await until('!S.running', 5000); ck('pause stops at once, choices intact', await page.evaluate('S.sets[0].status'), 'waiting');
  }],
};
(async () => {
  browser = await chromium.launch(); const t = Date.now();
  const todo = Object.entries(TESTS).filter(([n]) => n.includes(process.argv[2] || ''));      // a few at a time: too many browsers at once upset the timing
  await Promise.all(Array.from({ length:6 }, async () => { for (let x; (x = todo.shift());) await world(x[0], ...x[1]); }));
  await browser.close(); console.log(`\n${bad ? bad + ' failed' : 'All passed'} in ${((Date.now() - t) / 1000).toFixed(0)} s`); process.exit(bad ? 1 : 0);
})();
