'use strict';
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const DF = ['', 'Easy', 'Medium', 'Hard', 'Insane', 'Extreme'], ROLES = { mod: 'Mod', helper: 'Helper' };
const DISCORD = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" aria-hidden="true"><path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" stroke-width="3" stroke-linecap="round"/></svg>';
let S = null, L = [], undo = [], edit = false, q = '', view = null, msg = '', busy = false, staff = null, mine = null;

const role = () => S.me?.role || '', full = () => role() === 'owner' || role() === 'mod';
// the main list stops at #50; everything below that is legacy and worth no points
const CAP = 50, pts = i => Math.max(0, Math.min(L.length, CAP) - i);
const link = u => /^https:\/\/[^\s"<>]+$/.test(u || '');
const ytId = u => (u || '').match(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/)?.[1];
const slug = n => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
const names = s => [...new Map(s.split(',').map(x => x.trim()).filter(Boolean).map(x => [x.toLowerCase(), x])).values()];
const board = () => { const m = new Map; L.forEach((l, i) => l.by.forEach(p => { const o = m.get(p) || { p, t: 0, n: 0 }; o.t += pts(i); o.n++; m.set(p, o); })); return [...m.values()].sort((a, b) => b.t - a.t); };
const same = n => board().find(o => o.p.toLowerCase() === n.toLowerCase())?.p || n;
const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const opt = v => DF.map(d => `<option value="${d}"${d === (v || '') ? ' selected' : ''}>${d ? d + ' Demon' : 'Not set'}</option>`).join('');
const face = u => u.pic ? `<img class="av" src="${esc(u.pic)}" alt="">` : `<span class="av">${esc((u.player || u.name)[0]?.toUpperCase())}</span>`;
const loginBtn = t => `<a class="b dc" href="/auth/login">${DISCORD}${t}</a>`;

// level picture: ours, then the community thumbnail site, then a drawn one
const hue = n => [...n].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
function drawn(l) {
  let h = hue(l.name) + 97, p = '';
  for (let x = 0; x < 12; x++) { h = (h * 73 + 41) % 1009; const k = h % 4, b = (h >> 3) % 3 + 1; p += k ? k < 3 ? `<path d="M${x * 20} 100V${100 - b * 20}h20V100z"/>` : `<path d="M${x * 20} 100l10-26 10 26z"/>` : ''; }
  return `<svg viewBox="0 0 240 100" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g fill="#0009" stroke="#fff" stroke-width="2">${p}</g></svg><span>${esc(l.name)}</span>`;
}
const art = (l, c = '') => `<div class="art ${c}" style="--h:${hue(l.name)}">${/^\d+$/.test(l.gid || '') ? `<img src="/pics/${l.gid}.webp" data-g="${l.gid}" data-l="${l.id}" alt="${esc(l.name)} gameplay" loading="lazy">` : drawn(l)}</div>`;
document.addEventListener('error', e => {
  const i = e.target;
  if (!i.dataset?.g) return;
  if (!i.dataset.again) { i.dataset.again = 1; i.src = `https://levelthumbs.prevter.me/thumbnail/${i.dataset.g}/small`; }
  else { const l = L.find(x => x.id === i.dataset.l); if (l) i.parentNode.innerHTML = drawn(l); }
}, true);

async function call(path, body) {
  const r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something broke. Try again.');
  return d;
}
let tt;
function toast(t) { let e = $('toast'); if (!e) { e = document.createElement('div'); e.id = 'toast'; e.className = 'toast'; e.setAttribute('role', 'status'); document.body.append(e); } e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => { e.hidden = true; }, 4500); }
async function run(f, done) {
  if (busy) return;
  busy = true; document.body.style.cursor = 'progress';
  try { await f(); if (done) toast(done); } catch (e) { toast(e.message); }
  busy = false; document.body.style.cursor = '';
}
async function load() { S = await call('state'); if (!edit) L = structuredClone(S.levels); }
async function extra() {
  const k = location.hash.slice(1);
  if (k === 'mods' && role()) { staff = await call('staff'); draw(); }
  if (k === 'account' && S.me) { mine = await call('mine'); draw(); }
}
const refresh = async () => { await load(); draw(); await extra(); };

const KEY = 'psds-draft';
function stash() { try { undo.length ? sessionStorage.setItem(KEY, JSON.stringify({ ver: S.ver, L })) : sessionStorage.removeItem(KEY); } catch {} }
const change = f => { undo.push(JSON.stringify(L)); f(); msg = ''; stash(); draw(); };
const move = (i, to) => { to = Math.max(0, Math.min(L.length - 1, to)); if (to !== i) change(() => L.splice(to, 0, L.splice(i, 1)[0])); else draw(); };

function shell() {
  $('app').innerHTML = `<nav class="band"><div class="in"><a class="logo" href="#list">PSDS</a><div class="tabs"><a href="#list" id="t1">Demon list</a><a href="#legacy" id="t4">Legacy</a><a href="#stats" id="t2">Stats viewer</a><a href="#mods" id="t3">Mods</a></div><span id="who"></span></div></nav>
<main class="main band"><div class="in cols" id="cols"><div><div id="home"><div class="box" id="lgb" hidden><h2 class="rh">Legacy list</h2><p class="rh">Demons that got pushed past #${CAP}. They keep their records but aren't worth points anymore.</p></div><input id="q" type="search" placeholder="Search levels" aria-label="Search levels"><div id="addbox"></div><ol id="list"></ol><p class="note" id="none" hidden>No levels match.</p></div><div id="page"></div></div>
<aside id="side"></aside></div><p class="foot">Level pictures come from the community Level Thumbnails project. Showcases belong to their YouTube channels.</p></main>
<div class="save band" id="save" hidden><div class="in"><span id="st" role="status"></span><button class="b ghost" id="un">Undo</button><button class="b ghost" id="no">Cancel</button><button class="b" id="ok">Save</button></div></div>`;
  $('q').oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
  $('list').onchange = onEdit; $('list').onclick = onEditClick; $('addbox').onsubmit = onAdd;
  $('un').onclick = () => { L = JSON.parse(undo.pop()); msg = ''; stash(); draw(); };
  $('no').onclick = () => { L = structuredClone(S.levels); undo = []; edit = false; msg = ''; stash(); draw(); };
  $('ok').onclick = () => run(async () => { await call('list', { levels: L, ver: S.ver }); undo = []; stash(); edit = false; await refresh(); }, 'Saved');
  $('page').onsubmit = onForm; $('page').onclick = onPageClick; $('page').onchange = onPageChange;
}

function sidebar() {
  const box = (t, h) => `<div class="box"><h3>${t}</h3>${h}</div>`, me = S.me;
  $('who').innerHTML = me ? `<a class="me" href="#account" aria-label="Your account">${face(me)}</a>` : `<a class="b dc" href="/auth/login">${DISCORD}Log in</a>`;
  $('t3').innerHTML = 'Mods' + (S.waiting ? `<span class="bdg">${S.waiting}</span>` : '');
  $('side').innerHTML = (role() ? box('Edit the list', `<p>${full() ? 'Add levels, new victors, IDs and videos.' : 'Add new victors and videos.'}</p><button class="b" id="e">Edit list</button>`) : '')
    + box('Submit a record', me ? '<p>Beat something on the list? Send the video and a mod will check it.</p><a class="b" href="#account">Submit a record</a>' : `<p>Log in to send in the demons you've beaten.</p>${loginBtn('Log in with Discord')}`)
    + box('Stats viewer', '<p>See who has the most points and everything they\'ve beaten.</p><a class="b" href="#stats">Open the stats viewer</a>')
    + box('Top players', board().slice(0, 3).map((o, i) => `<p><b>#${i + 1}</b> <a href="#player-${slug(o.p)}">${esc(o.p)}</a> ${o.t}</p>`).join('') || '<p>Nobody yet.</p>')
    + box('List mods', S.staff.map(m => `<p><b>${esc(m.name)}</b>${m.role === 'mod' ? '' : ` (${esc(m.role)})`}</p>`).join('') || '<p>No mods yet.</p>')
    + box('How points work', `<p>#1 is worth ${pts(0)} points and the last demon on the main list is worth 1. Everyone who beats a demon gets all of its points.</p><p>Demons past #${CAP} go to the legacy list and are worth 0.</p><p>Names go in the order people beat the level, so the first name is the first victor.</p>`);
  const e = $('e'); if (e) e.onclick = () => { edit = true; msg = ''; if (location.hash.length > 1 && location.hash !== '#list') location.hash = 'list'; draw(); };
}

function draw() {
  sidebar(); route();
  // editing and searching cover both lists; otherwise each tab shows its own
  const leg = location.hash === '#legacy' && !edit;
  const show = L.map((l, i) => [l, i]).filter(([l, i]) => q ? l.name.toLowerCase().includes(q) : edit || (i >= CAP) === leg);
  const cut = j => show[j][1] >= CAP && (!leg || q) && (!j || show[j - 1][1] < CAP) ? '<li><h2 class="rh">Legacy list</h2></li>' : '';
  $('lgb').hidden = !leg;
  $('side').hidden = edit; $('cols').style.gridTemplateColumns = edit ? 'minmax(0,1fr)' : ''; $('none').hidden = show.length > 0;
  $('none').textContent = q || !leg ? 'No levels match.' : `Nothing here yet. The list has ${L.length} demons, and a demon moves here when it drops below #${CAP}.`;
  $('list').innerHTML = show.map(([l, i]) => {
    const by = `<label class="w">Beaten by, first one first<input id="b${i}" data-k="by" value="${esc(l.by.join(', '))}"></label>`, vid = `<label class="w">Video link<input id="v${i}" data-k="video" placeholder="https://" value="${esc(l.video)}"></label>`;
    if (edit && !full()) return `<li class="ed" data-i="${i}" style="grid-template-columns:1fr"><b>#${i + 1} – ${esc(l.name)}</b>${by}${vid}</li>`;
    if (edit) return `<li class="ed" data-i="${i}"><label>Rank<input id="r${i}" data-k="rank" type="number" min="1" max="${L.length}" value="${i + 1}"></label><label>Level<input id="n${i}" data-k="name" maxlength="60" value="${esc(l.name)}"></label>${by}<label class="w">Published by<input id="c${i}" data-k="creator" maxlength="40" value="${esc(l.creator)}"></label><label class="w">Level ID<input id="d${i}" data-k="gid" inputmode="numeric" value="${esc(l.gid)}"></label><label class="w">Difficulty<select id="f${i}" data-k="diff">${opt(l.diff)}</select></label>${vid}<div class="ac"><button class="b ghost" data-a="up" aria-label="Move ${esc(l.name)} up"${i ? '' : ' disabled'}>▲</button><button class="b ghost" data-a="down" aria-label="Move ${esc(l.name)} down"${i < L.length - 1 ? '' : ' disabled'}>▼</button><button class="b bad" data-a="del" aria-label="Remove ${esc(l.name)}">Remove</button></div></li>`;
    return `<li><a class="row" href="#level-${slug(l.name)}">${art(l)}<div><div class="nm">#${i + 1} – ${esc(l.name)}</div><div class="by">${l.creator ? `published by ${esc(l.creator)}` : 'publisher not set'}</div><div class="pts">${i >= CAP ? 'Legacy' : `${pts(i)} point${pts(i) === 1 ? '' : 's'}`}${l.by.length ? ` · first beaten by ${esc(l.by[0])}` : ''}</div></div></a></li>`;
  }).map((h, j) => cut(j) + h).join('');
  if (edit && full() && !$('an')) $('addbox').innerHTML = `<form class="ed add"><label>Rank<input id="ar" type="number" min="1" value="1"></label><label>New level<input id="an" maxlength="60" required></label><label class="w">Beaten by<input id="ab" placeholder="Otto, Cam"></label><label class="w">Published by<input id="ac" maxlength="40"></label><label class="w">Level ID<input id="ad" inputmode="numeric"></label><label class="w">Difficulty<select id="af">${opt()}</select></label><label class="w">Video link<input id="av" placeholder="https://"></label><div class="ac"><button class="b">Add level</button></div></form>`;
  if (!edit) $('addbox').innerHTML = '';
  $('save').hidden = !edit; $('un').disabled = $('ok').disabled = !undo.length;
  $('st').textContent = msg || (undo.length ? `${undo.length} change${undo.length === 1 ? '' : 's'} not saved yet` : 'Change anything, then hit Save');
}

function levelPage(l, i) {
  const lk = (j, t, n) => L[j] ? `<a href="#level-${slug(L[j].name)}" aria-label="${n}: ${esc(L[j].name)}">${t}</a>` : '', y = ytId(l.video);
  return `<div class="box"><div class="ti">${lk(i - 1, '‹', 'Previous')}<h1>#${i + 1} – ${esc(l.name)}</h1>${lk(i + 1, '›', 'Next')}</div><p class="sub">${[l.creator && `published by ${esc(l.creator)}`, l.by.length && `first beaten by <a href="#player-${slug(l.by[0])}">${esc(l.by[0])}</a>`].filter(Boolean).join(', ')}</p>${y ? `<iframe class="yt" src="https://www.youtube-nocookie.com/embed/${y}" title="${esc(l.name)} showcase" allow="fullscreen; encrypted-media; picture-in-picture" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>` : art(l, 'big')}<dl class="facts">${l.gid ? `<div><dt>Level ID</dt><dd>${esc(l.gid)}</dd></div>` : ''}${l.diff ? `<div><dt>In-game difficulty</dt><dd>${esc(l.diff)} Demon</dd></div>` : ''}<div><dt>Points</dt><dd>${i >= CAP ? '0 (legacy)' : pts(i)}</dd></div></dl>${link(l.video) ? `<a class="b vid" href="${esc(l.video)}" target="_blank" rel="noopener">${y ? 'Open on YouTube' : 'Watch the showcase'}</a>` : ''}</div>
<div class="box"><h2 class="rh">Records</h2>${l.by.length ? `<p class="rh">${l.by.length} ${l.by.length === 1 ? 'person has' : 'people have'} beaten this demon</p><table><tr><th>Order</th><th>Player</th><th>Progress</th></tr>${l.by.map((p, j) => `<tr><td>${j + 1}</td><td><a href="#player-${slug(p)}">${esc(p)}</a></td><td>100%</td></tr>`).join('')}</table>` : '<p class="rh">Nobody has beaten this one yet.</p>'}</div>`;
}
function statsPage(k) {
  const b = board(), o = b.find(o => slug(o.p) === k.slice(7)) || b[0];
  if (!o) return '<p class="note">No records yet.</p>';
  const done = L.map((l, i) => [l, i]).filter(([l]) => l.by.includes(o.p)), first = done.filter(([l]) => l.by[0] === o.p).length;
  return `<div class="box"><h2 class="rh">Stats viewer</h2><div class="st"><ol>${b.map((x, j) => `<li><a class="pl" href="#player-${slug(x.p)}" aria-current="${x === o}"><b>#${j + 1}</b>${esc(x.p)}<i>${x.t}</i></a></li>`).join('')}</ol><div><h2>${esc(o.p)}</h2><dl class="facts"><div><dt>Rank</dt><dd>#${b.indexOf(o) + 1}</dd></div><div><dt>Points</dt><dd>${o.t}</dd></div><div><dt>Demons beaten</dt><dd>${o.n}</dd></div><div><dt>First victor on</dt><dd>${first}</dd></div><div><dt>Hardest demon</dt><dd>${esc(done[0][0].name)}</dd></div></dl>${DF.slice(1).reverse().concat('').map(d => [d, done.filter(([l]) => (l.diff || '') === d)]).filter(x => x[1].length).map(([d, a]) => `<h3>${d ? d + ' Demons' : 'Other demons'}</h3><div class="ds">${a.map(([l, i]) => `<a href="#level-${slug(l.name)}">#${i + 1} ${esc(l.name)}</a>`).join(' · ')}</div>`).join('')}</div></div></div>`;
}
function accountPage() {
  const me = S.me;
  if (!me) return `<div class="box"><h2 class="rh">Sign up or log in</h2><p class="rh">Use your Discord account. There's no password to make, and the site only sees your Discord name and picture.</p><p class="rh">${loginBtn('Continue with Discord')}</p></div>`;
  const taken = S.levels.filter(l => !l.by.some(p => p.toLowerCase() === me.player.toLowerCase()));
  return `<div class="box"><h2 class="rh">Your account</h2><div class="row2" style="margin-bottom:16px">${face(me)}<b>${esc(me.name)}</b><span>${me.role === 'owner' ? 'Owner' : ROLES[me.role] || 'Player'}</span></div>
<form class="frm" id="fp"><label>Your name on the list<input id="pn" maxlength="24" required value="${esc(me.player)}" placeholder="Like Otto or Cam"></label><button class="b">Save name</button></form></div>
<div class="box"><h2 class="rh">Submit a record</h2>${me.player ? `<form class="frm" id="fs"><label>Level<select id="sl" required><option value="">Pick one</option>${taken.map(l => `<option value="${l.id}">#${S.levels.indexOf(l) + 1} ${esc(l.name)}</option>`).join('')}</select></label><label>Video of you beating it<input id="sv" type="url" required placeholder="https://"></label><label>Anything the mods should know<input id="sn" maxlength="200" placeholder="Not required"></label><button class="b">Send it</button></form>` : '<p class="rh">Save your name first, then you can send in records.</p>'}</div>
${mine?.length ? `<div class="box"><h2 class="rh">Your records</h2>${mine.map(s => `<div class="sub1"><div><b>${esc(s.level_name)}</b><small>${esc(when(s.t))}</small></div><span class="tag ${esc(s.status)}">${s.status === 'waiting' ? 'Waiting for a mod' : s.status === 'accepted' ? 'Accepted' : 'Not accepted'}</span></div>`).join('')}</div>` : ''}
<div class="box"><div class="row2"><button class="b ghost" data-m="out">Log out</button>${me.role === 'owner' ? '' : '<button class="b ghost" data-m="bye">Delete my account</button>'}</div></div>`;
}
function modsPage() {
  const list = `<div class="box"><h2 class="rh">List mods</h2>${S.staff.map(m => `<div class="mod"><b>${esc(m.name)}</b><span>${m.role === 'owner' ? 'Owner' : ROLES[m.role]}</span><span></span></div>`).join('') || '<p class="rh">No mods yet.</p>'}<p style="margin-top:14px"><b>Mods</b> can change everything on the list. <b>Helpers</b> can add victors and videos, and check records.</p></div>`;
  if (!role()) return list;
  if (!staff) return list + '<p class="note">Loading...</p>';
  const rk = (id, v) => `<select data-u="${esc(id)}" aria-label="Rank"><option value=""${v ? '' : ' selected'}>Player</option>${Object.entries(ROLES).map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
  return `<div class="box"><h2 class="rh">Records to check</h2>${staff.subs.map(s => `<div class="sub1"><div><b>${esc(s.player)}</b> on <b>${esc(s.level_name)}</b><small>Discord: ${esc(s.discord)} · ${esc(when(s.t))}</small>${s.note ? `<small>"${esc(s.note)}"</small>` : ''}<a href="${esc(s.video)}" target="_blank" rel="noopener noreferrer">Watch the video</a></div><div class="two"><button class="b" data-m="yes" data-n="${s.id}">Accept</button><button class="b ghost" data-m="no" data-n="${s.id}">Reject</button></div></div>`).join('') || '<p class="rh">Nothing to check right now.</p>'}</div>`
    + (staff.users ? `<div class="box"><h2 class="rh">Everyone who signed up</h2><p>Pick a rank to make someone a mod. It saves right away.</p>${staff.users.map(u => `<div class="mod"><div class="row2">${face(u)}<div><b>${esc(u.player || u.name)}</b>${u.player ? `<small style="display:block;color:var(--soft)">Discord: ${esc(u.name)}</small>` : ''}</div></div>${u.role === 'owner' ? '<span>Owner</span>' : rk(u.id, u.role)}<span></span></div>`).join('')}</div>` : '')
    + list + `<div class="box"><h2 class="rh">Mod log</h2>${staff.log.length ? `<ol class="lg">${staff.log.map(e => `<li><b>${esc(e.who)}</b> ${e.what.map(esc).join('; ')}<small>${esc(when(e.t))}</small></li>`).join('')}</ol>` : '<p class="rh">No changes yet.</p>'}</div>`;
}

function route() {
  const k = location.hash.slice(1), i = k.startsWith('level-') ? L.findIndex(l => slug(l.name) === k.slice(6)) : -1, stats = k === 'stats' || k.startsWith('player-');
  const html = i >= 0 ? levelPage(L[i], i) : stats ? statsPage(k) : k === 'account' ? accountPage() : k === 'mods' ? modsPage()
    : k === 'login-failed' ? `<div class="box"><h2 class="rh">Login didn't work</h2><p class="rh">Discord didn't let us in. Try it again.</p><p class="rh">${loginBtn('Try again')}</p></div>`
    : k === 'login-expired' ? `<div class="box"><h2 class="rh">Login was cancelled or ran out of time</h2><p class="rh">Start again from here.</p><p class="rh">${loginBtn('Try again')}</p></div>`
    : k === 'login-secret' ? `<div class="box"><h2 class="rh">The Discord secret is out of date</h2><p class="rh">It looks like a real secret, but Discord turned it down. It may be an old one, or from a different Discord app.</p><p class="rh">If you just changed it, try again.</p><p class="rh">${loginBtn('Try again')}</p></div>`
    : k === 'login-paste' ? `<div class="box"><h2 class="rh">That isn't a Discord secret</h2><p class="rh">What got pasted into Cloudflare is the wrong length. Copy the Client Secret from Discord again.</p><p class="rh">If you just changed it, try again.</p><p class="rh">${loginBtn('Try again')}</p></div>`
    : k === 'login-id' ? '<div class="box"><h2 class="rh">That\'s the Client ID, not the secret</h2><p class="rh">The owner needs to copy the Client Secret from Discord into Cloudflare.</p></div>'
    : k === 'login-setup' ? '<div class="box"><h2 class="rh">Login isn\'t set up yet</h2><p class="rh">The owner still has to add the Discord keys.</p></div>' : '';
  $('home').hidden = !!html; $('page').innerHTML = html;
  const cur = stats ? 't2' : k === 'mods' ? 't3' : k === 'account' ? '' : !edit && (k === 'legacy' || i >= CAP) ? 't4' : 't1';
  for (const t of ['t1', 't2', 't3', 't4']) $(t).setAttribute('aria-current', t === cur ? 'page' : 'false');
  if (view !== null && view !== k && !(stats && /^(stats|player-)/.test(view))) scrollTo(0, 0);
  view = k;
}

function onEdit(e) {
  const r = e.target.closest('[data-i]'); if (!r) return;
  const i = +r.dataset.i, k = e.target.dataset.k, v = e.target.value.trim();
  if (k === 'rank') return move(i, (parseInt(v) || i + 1) - 1);
  if (k === 'name' && (!v || L.some((l, j) => j !== i && l.name === v))) { msg = v ? 'That name is already on the list' : ''; return draw(); }
  if (k === 'video' && v && !link(v)) { msg = 'Video links have to start with https://'; return draw(); }
  change(() => { L[i][k] = k === 'by' ? names(v).map(same) : v; });
}
function onEditClick(e) {
  const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
  const i = +e.target.closest('[data-i]').dataset.i;
  a === 'del' ? change(() => L.splice(i, 1)) : move(i, i + (a === 'up' ? -1 : 1));
}
function onAdd(e) {
  e.preventDefault();
  const name = $('an').value.trim(), video = $('av').value.trim();
  if (!name) return;
  if (L.some(l => l.name === name)) { msg = 'That name is already on the list'; return draw(); }
  if (video && !link(video)) { msg = 'Video links have to start with https://'; return draw(); }
  const at = Math.max(0, Math.min(L.length, (parseInt($('ar').value) || 1) - 1));
  const l = { id: crypto.randomUUID().replace(/-/g, '').slice(0, 12), name, by: names($('ab').value).map(same), creator: $('ac').value.trim(), gid: $('ad').value.replace(/\D/g, ''), diff: $('af').value, video };
  $('addbox').innerHTML = '';
  change(() => L.splice(at, 0, l)); msg = `Added ${name} at #${at + 1}. Hit Save to keep it`; draw();
}
function onForm(e) {
  e.preventDefault();
  if (e.target.id === 'fp') { const player = same($('pn').value.trim()); run(async () => { await call('player', { player }); await refresh(); }, 'Name saved'); }
  if (e.target.id === 'fs') { const b = { level: $('sl').value, video: $('sv').value.trim(), note: $('sn').value }; run(async () => { await call('submit', b); await refresh(); }, 'Sent. A mod will check it'); }
}
function onPageClick(e) {
  const b = e.target.closest('[data-m]'); if (!b) return;
  const a = b.dataset.m;
  if (a === 'yes' || a === 'no') run(async () => { await call('decide', { id: +b.dataset.n, ok: a === 'yes' }); await refresh(); }, a === 'yes' ? 'Accepted' : 'Rejected');
  if (a === 'out') run(async () => { await call('logout', {}); mine = staff = null; location.hash = 'list'; await refresh(); }, 'Logged out');
  if (a === 'bye') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Really delete it?'; b.classList.add('bad'); } else run(async () => { await call('delete-me', {}); mine = staff = null; location.hash = 'list'; await refresh(); }, 'Account deleted'); }
}
function onPageChange(e) { const id = e.target.dataset.u; if (id) run(async () => { try { await call('role', { id, role: e.target.value }); } finally { await refresh(); } }, 'Rank saved'); }

addEventListener('hashchange', () => { draw(); extra().catch(e => toast(e.message)); });
load().then(() => {
  shell();
  if (role()) try { const d = JSON.parse(sessionStorage.getItem(KEY)); if (d && d.ver === S.ver) { undo = [JSON.stringify(L)]; L = d.L; edit = true; msg = 'Your unsaved changes are still here'; } else sessionStorage.removeItem(KEY); } catch {}
  draw(); return extra();
}).catch(e => { const b = $('boot'); if (b) b.textContent = `Couldn't load the list. ${e.message}`; else toast(e.message); });
