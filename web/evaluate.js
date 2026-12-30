'use strict';
// The model evaluation page, at #evaluate. It asks the model about your own sets, three times each, and changes nothing:
// no picks are saved and nothing is trashed. It borrows the photo picker and the model connection from app.js.
const REVIEWED = 'evaluations', evaluating = location.hash === '#evaluate';
const E = { rows:[], stop:null, asked:0, total:0 };
addEventListener('hashchange', () => location.reload());

const yourPicks = s => s.me || (s.hand ? s.ai : null);
// The sets you picked yourself come first, so that there is something to compare with. Always the same ones, so that models meet the same sets.
const testSets = () => { const fit = S.sets.filter(s => !s.final && s.photos.length <= BATCH); return [...fit.filter(yourPicks), ...fit.filter(s => !yourPicks(s))].slice(0, +$('evalCount').value); };
const sameKeep = (a, b) => a.every((k, i) => k === b[i]);
const share = (n, of) => of ? `${Math.round(n / of * 100)}% (${n} of ${of})` : '–';

async function evaluate() {
  if (E.stop) { E.stop.abort(); return drawEvaluation(); }
  const sets = testSets(); if (!sets.length || !S.model || S.finding || S.running) return;
  S.running = true; S.stop = E.stop = new AbortController(); S.noHeic = false; S.smaller = new Set(); const { signal } = E.stop, began = performance.now();
  Object.assign(E, { rows:[], asked:0, total:sets.length * 3 }); $('evalSets').replaceChildren(); $('evalSay').textContent = ''; warn(''); $('find').disabled = $('album').disabled = true; drawStatus();
  const settings = { model:$('model').value, size:$('detail').selectedOptions[0].textContent.split(',')[0], thinking:$('effort').selectedOptions[0].textContent };
  let at = 0, failed = 0, fatal = null;
  const ask = async photos => {     // numbered as they are shown; the answer is which of them it keeps
    const d = await decide(photos, photos.map((_, i) => i + 1), most(), signal, () => null), keep = [];
    for (const p of d.photos) keep[p.number - 1] = p.keep;
    E.asked++; drawEvaluation(); return keep;
  };
  await Promise.all(Array.from({ length:+$('atOnce').value || 1 }, async () => {
    while (at < sets.length && !signal.aborted && !fatal) {
      const set = sets[at++];
      try {
        const once = await ask(set.photos), again = await ask(set.photos), turned = (await ask([...set.photos].reverse())).reverse(), yours = yourPicks(set);
        E.rows.push({ set, once, again, turned, yours:yours && set.photos.map(p => yours[p.id].keep) });
      } catch (e) {
        if (signal.aborted) break;
        if (e instanceof Fatal) { if (!fatal) warn(e.message, e instanceof SignedOut); fatal = e; }
        else { failed++; $('evalSay').textContent = `${plural(failed, 'set')} left out. The last reason: ${e.message}`; }
      }
    }
  }));
  if (E.rows.length) finishEvaluation({ ...settings, size:settings.size + (S.noHeic || S.smaller.size ? ', some at preview size' : ''), seconds:(performance.now() - began) / 1000 / E.asked });
  prepared.clear(); S.running = false; S.stop = E.stop = null; $('find').disabled = $('album').disabled = false; drawStatus();
}
function finishEvaluation(about) {
  const { rows } = E, N = rows.length, count = f => rows.filter(f).length, picked = rows.filter(r => r.yours), both = picked.flatMap(r => r.once.map((k, i) => [k, r.yours[i]]));
  const result = { ...about, when:Date.now(), from:S.album.name, sets:N,
    again:count(r => !sameKeep(r.once, r.again)), turned:count(r => !sameKeep(r.once, r.turned)),
    // The oldest and newest photo of every set were each shown first once and last once, so these two should come out alike.
    first:count(r => r.once[0]) + count(r => r.turned.at(-1)), last:count(r => r.once.at(-1)) + count(r => r.turned[0]),
    photos:both.length, agree:both.filter(([ai, you]) => ai === you).length, lost:both.filter(([ai, you]) => !ai && you).length };
  const old = store.read(REVIEWED).list || []; store.write(REVIEWED, { list:[result, ...old].slice(0, 30) });
  drawResults(); drawChanged();
}
function drawEvaluation() {
  if (!evaluating || !S.me) return;
  const n = testSets().length, busy = !!E.stop, mine = testSets().filter(yourPicks).length;
  $('evalStart').disabled = busy ? E.stop.signal.aborted : !S.model || !n || S.finding; $('evalStart').replaceChildren(icon(busy ? 'pause' : 'wand'), busy ? E.stop.signal.aborted ? 'Stopping…' : 'Stop' : 'Test this model'); $('evalCount').disabled = busy;
  $('evalState').textContent = busy ? `${E.asked} of ${E.total} answers` : !S.sets.length ? 'Choose photos and find similar ones first.' : !S.model ? 'Connect a model first.' : `Ready: ${plural(n, 'set')}, ${plural(n * 3, 'question')}. You picked ${mine || 'none'} of these sets yourself.`;
}
function drawResults() {
  const list = store.read(REVIEWED).list || [], cell = (label, text) => h('td', { 'data-l':label }, text);
  $('evalResults').hidden = !list.length;
  $('evalRows').replaceChildren(...list.map(r => h('tr', {}, h('th', { scope:'row' }, r.model, h('small', {}, `${r.size}, thinking: ${r.thinking.toLowerCase()}`), h('small', {}, `${r.from}, ${plural(r.sets, 'set')}, ${new Date(r.when).toLocaleString(undefined, { dateStyle:'medium', timeStyle:'short' })}`)),
    cell('Agrees with you', share(r.agree, r.photos)), cell('Trashes one you kept', r.photos ? plural(r.lost, 'photo') : '–'), cell('Changed when asked again', share(r.again, r.sets)), cell('Changed when reversed', share(r.turned, r.sets)),
    cell('Kept when first / last', `${Math.round(r.first / r.sets * 50)}% / ${Math.round(r.last / r.sets * 50)}%`), cell('Per answer', clock(r.seconds)))));
}
function drawChanged() {            // the sets worth looking at: where an answer didn't hold, or isn't yours
  const mark = (name, keep) => h('span', { className:keep ? 'yes' : 'no' }, `${name}: ${keep ? 'keep' : 'trash'}`), list = E.rows.filter(r => !sameKeep(r.once, r.again) || !sameKeep(r.once, r.turned) || (r.yours && !sameKeep(r.once, r.yours))).sort((a, b) => S.sets.indexOf(a.set) - S.sets.indexOf(b.set));
  $('evalSets').replaceChildren(h('h2', {}, list.length ? `Sets where the answers differ (${list.length})` : 'All answers were the same'), ...list.map(r => h('section', { className:'card' }, h('div', { className:'medium' }, `Set ${S.sets.indexOf(r.set) + 1}`),
    h('div', { className:'evalStrip' }, ...r.set.photos.map((p, i) => h('div', {}, h('img', { src:photoUrl(p), alt:p.file, loading:'lazy' }), mark('Once', r.once[i]), mark('Again', r.again[i]), mark('Reversed', r.turned[i]), r.yours && mark('You', r.yours[i])))))));
}
if (evaluating) {
  document.body.classList.add('evaluating'); $('evaluation').hidden = false; document.title = $('title').textContent = 'Model evaluation';
  $('intro').textContent = 'See how far you can trust a model with your own photos. This changes nothing: no picks are saved and nothing is trashed.';
  $('evalStart').onclick = evaluate; $('evalCount').onchange = drawEvaluation; $('evalClear').onclick = () => { store.write(REVIEWED, {}); drawResults(); };
}
