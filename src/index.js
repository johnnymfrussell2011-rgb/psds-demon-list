import { SCHEMA } from './schema.js';
import { cleanList, cleanName, diff, goodLink, helperOk } from './list.js';
import SEED from './seed.json';

const DAY = 86400000, STAY = 30 * DAY;
const RANK = { '': 0, helper: 1, mod: 2, owner: 3 };

class Bad extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const json = (d, status = 200, headers = {}) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
const go = (to, cookies = []) => { const h = new Headers({ location: to, 'cache-control': 'no-store' }); cookies.forEach(c => h.append('set-cookie', c)); return new Response(null, { status: 302, headers: h }); };
const cookie = (req, n) => (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(n + '='))?.slice(n.length + 1) || '';
const setCookie = (url, n, v, secs) => `${n}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${secs}${url.protocol === 'https:' ? '; Secure' : ''}`;
const token = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

let ready;
function setup(db) {
  return (ready ||= (async () => {
    await db.batch(SCHEMA.map(q => db.prepare(q)));
    await db.prepare(`INSERT OR IGNORE INTO doc (key, val, ver) VALUES ('list', ?, 1)`).bind(JSON.stringify(cleanList(SEED))).run();
  })().catch(e => { ready = null; throw e; }));
}

const shown = u => u.player || u.name;
const pic = u => (u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : '');
const pub = u => ({ id: u.id, name: u.name, player: u.player, role: u.role, pic: pic(u) });

async function viewer(req, db) {
  const t = cookie(req, 'psds');
  if (!/^[0-9a-f]{64}$/.test(t)) return null;
  return db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user WHERE s.hash = ? AND s.expires > ?`).bind(await sha(t), Date.now()).first();
}
const getList = async db => { const r = await db.prepare(`SELECT val, ver FROM doc WHERE key = 'list'`).first(); return { levels: JSON.parse(r.val), ver: r.ver }; };
async function saveList(db, levels, ver) {
  const r = await db.prepare(`UPDATE doc SET val = ?, ver = ver + 1 WHERE key = 'list' AND ver = ?`).bind(JSON.stringify(levels), ver).run();
  if (!r.meta.changes) throw new Bad('Someone else changed the list first. Reload to get their version.', 409);
}
const addLog = (db, who, what) => db.prepare(`INSERT INTO log (who, what, t) VALUES (?, ?, ?)`).bind(shown(who), JSON.stringify(what), Date.now()).run();

// ---- Discord login

async function login(url, env) {
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) return go('/#login-setup');
  const state = token();
  const q = new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, response_type: 'code', redirect_uri: url.origin + '/auth/callback', scope: 'identify', state });
  return go(`https://discord.com/oauth2/authorize?${q}`, [setCookie(url, 'psds_state', state, 600)]);
}

async function callback(req, url, env, db) {
  const clear = setCookie(url, 'psds_state', '', 0), state = cookie(req, 'psds_state'), code = url.searchParams.get('code');
  if (!code || !state || state !== url.searchParams.get('state')) return go('/#login-expired', [clear]);
  const secret = (env.DISCORD_CLIENT_SECRET || '').trim();
  if (secret === env.DISCORD_CLIENT_ID) return go('/#login-id', [clear]);
  const api = env.DISCORD_API || 'https://discord.com/api/v10';
  const tr = await fetch(api + '/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, client_secret: secret, grant_type: 'authorization_code', code, redirect_uri: url.origin + '/auth/callback' }) });
  if (!tr.ok) {
    const why = (await tr.json().catch(() => ({}))).error;
    console.error('discord token', tr.status, why);
    // real Discord secrets are 32 characters, so anything else is a bad paste
    return go(why !== 'invalid_client' ? '/#login-failed' : /^[\w-]{32}$/.test(secret) ? '/#login-secret' : '/#login-paste', [clear]);
  }
  const { access_token } = await tr.json();
  const ur = await fetch(api + '/users/@me', { headers: { authorization: 'Bearer ' + access_token } });
  if (!ur.ok) return go('/#login-failed', [clear]);
  const d = await ur.json(), id = String(d.id), name = String(d.global_name || d.username || 'Player').slice(0, 32);
  if (!/^\d{5,25}$/.test(id)) return go('/#login-failed', [clear]);
  const avatar = /^[a-z0-9_]{10,60}$/i.test(d.avatar || '') ? d.avatar : null, now = Date.now();
  const isNew = !(await db.prepare(`SELECT 1 FROM users WHERE id = ?`).bind(id).first());
  await db.prepare(`INSERT INTO users (id, name, avatar, created) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, avatar = excluded.avatar`).bind(id, name, avatar, now).run();
  // the first person to ever log in owns the site
  await db.prepare(`UPDATE OR IGNORE users SET role = 'owner' WHERE id = ? AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'owner') AND NOT EXISTS (SELECT 1 FROM users WHERE id != ?)`).bind(id, id).run();
  const t = token();
  await db.batch([
    db.prepare(`DELETE FROM sessions WHERE expires < ?`).bind(now),
    db.prepare(`INSERT INTO sessions (hash, user, expires) VALUES (?, ?, ?)`).bind(await sha(t), id, now + STAY),
  ]);
  return go(isNew ? '/#account' : '/', [clear, setCookie(url, 'psds', t, STAY / 1000)]);
}

// ---- API

async function api(req, url, env, db) {
  const path = url.pathname.slice(5), me = await viewer(req, db), rank = RANK[me?.role || ''];
  const need = n => { if (!me) throw new Bad('Log in first.', 401); if (rank < n) throw new Bad("You're not allowed to do that.", 403); };

  if (req.method === 'GET') {
    if (path === 'state') {
      const [{ levels, ver }, staff, w] = await Promise.all([getList(db), db.prepare(`SELECT * FROM users WHERE role != '' ORDER BY created`).all(), rank ? db.prepare(`SELECT COUNT(*) n FROM subs WHERE status = 'waiting'`).first() : null]);
      return json({ levels, ver, me: me && pub(me), staff: staff.results.map(u => ({ name: shown(u), role: u.role })), waiting: w?.n || 0, setup: !!(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET) });
    }
    if (path === 'mine') { need(0); return json((await db.prepare(`SELECT id, player, level_name, video, status, t FROM subs WHERE user = ? ORDER BY id DESC LIMIT 30`).bind(me.id).all()).results); }
    if (path === 'staff') {
      need(1);
      const [subs, log, users] = await Promise.all([
        db.prepare(`SELECT s.*, u.name AS discord FROM subs s JOIN users u ON u.id = s.user WHERE s.status = 'waiting' ORDER BY s.id LIMIT 100`).all(),
        db.prepare(`SELECT who, what, t FROM log ORDER BY id DESC LIMIT 100`).all(),
        rank === 3 ? db.prepare(`SELECT * FROM users ORDER BY role = '', created LIMIT 500`).all() : null,
      ]);
      return json({ subs: subs.results, log: log.results.map(l => ({ ...l, what: JSON.parse(l.what) })), users: users && users.results.map(pub) });
    }
    throw new Bad('Not found.', 404);
  }

  if (req.method !== 'POST') throw new Bad('Not found.', 404);
  // only this site's own pages may send changes
  if (req.headers.get('origin') !== url.origin) throw new Bad('Not allowed.', 403);
  if (Number(req.headers.get('content-length') || 0) > 400000) throw new Bad('Too big.', 413);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') throw new Bad('Nothing was sent.');

  if (path === 'logout') {
    await db.prepare(`DELETE FROM sessions WHERE hash = ?`).bind(await sha(cookie(req, 'psds'))).run();
    return json({ ok: 1 }, 200, { 'set-cookie': setCookie(url, 'psds', '', 0) });
  }
  if (path === 'player') {
    need(0);
    const p = cleanName(body.player);
    if (!p) throw new Bad('Type the name you want on the list.');
    if (await db.prepare(`SELECT 1 FROM users WHERE lower(player) = lower(?) AND id != ?`).bind(p, me.id).first()) throw new Bad('Someone already uses that name.');
    await db.prepare(`UPDATE users SET player = ? WHERE id = ?`).bind(p, me.id).run();
    return json({ ok: 1 });
  }
  if (path === 'delete-me') {
    need(0);
    if (me.role === 'owner') throw new Bad("The owner can't delete their account.");
    await db.batch(['sessions WHERE user', 'subs WHERE user', 'users WHERE id'].map(q => db.prepare(`DELETE FROM ${q} = ?`).bind(me.id)));
    return json({ ok: 1 }, 200, { 'set-cookie': setCookie(url, 'psds', '', 0) });
  }
  if (path === 'submit') {
    need(0);
    if (!me.player) throw new Bad('Set your player name first.');
    const l = (await getList(db)).levels.find(l => l.id === body.level), video = String(body.video || '').trim();
    if (!l) throw new Bad('Pick a level.');
    if (!goodLink(video)) throw new Bad('Add a video link that starts with https://');
    if (l.by.some(p => p.toLowerCase() === me.player.toLowerCase())) throw new Bad(`You're already on ${l.name}.`);
    const mine = (await db.prepare(`SELECT level FROM subs WHERE user = ? AND status = 'waiting'`).bind(me.id).all()).results;
    if (mine.some(s => s.level === l.id)) throw new Bad('You already sent that one. A mod has to check it.');
    if (mine.length >= 10) throw new Bad('You have 10 records waiting. Let the mods catch up first.');
    await db.prepare(`INSERT INTO subs (user, player, level, level_name, video, note, t) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(me.id, me.player, l.id, l.name, video, String(body.note || '').trim().slice(0, 200), Date.now()).run();
    return json({ ok: 1 });
  }
  if (path === 'decide') {
    need(1);
    const s = await db.prepare(`SELECT * FROM subs WHERE id = ? AND status = 'waiting'`).bind(Number(body.id) || 0).first();
    if (!s) throw new Bad('Someone already handled that one.', 409);
    if (body.ok) {
      const { levels, ver } = await getList(db), l = levels.find(l => l.id === s.level);
      if (!l) throw new Bad("That level isn't on the list anymore.");
      if (!l.by.some(p => p.toLowerCase() === s.player.toLowerCase())) { l.by.push(s.player); await saveList(db, levels, ver); }
    }
    await db.prepare(`UPDATE subs SET status = ?, by = ? WHERE id = ?`).bind(body.ok ? 'accepted' : 'rejected', shown(me), s.id).run();
    await addLog(db, me, [`${body.ok ? 'accepted' : 'rejected'} ${s.player}'s record on ${s.level_name}`]);
    return json({ ok: 1 });
  }
  if (path === 'list') {
    need(1);
    const cur = await getList(db);
    if (body.ver !== cur.ver) throw new Bad('Someone else changed the list first. Reload to get their version.', 409);
    let next;
    try { next = cleanList(body.levels); } catch (e) { throw new Bad(e.message); }
    if (rank < 2 && !helperOk(cur.levels, next)) throw new Bad('Helpers can only change victors and videos.', 403);
    const what = diff(cur.levels, next);
    if (what.length) { await saveList(db, next, cur.ver); await addLog(db, me, what); }
    return json({ ok: 1 });
  }
  if (path === 'role') {
    need(3);
    const role = body.role, u = await db.prepare(`SELECT * FROM users WHERE id = ?`).bind(String(body.id)).first();
    if (!u || u.role === 'owner' || !['', 'helper', 'mod'].includes(role)) throw new Bad("Can't change that.");
    await db.prepare(`UPDATE users SET role = ? WHERE id = ?`).bind(role, u.id).run();
    await addLog(db, me, [role ? `made ${shown(u)} a ${role}` : `removed ${shown(u)} from the mods`]);
    return json({ ok: 1 });
  }
  throw new Bad('Not found.', 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (!/^\/(api|auth)\//.test(url.pathname)) return env.ASSETS.fetch(req);
      await setup(env.DB);
      if (url.pathname === '/auth/login') return await login(url, env);
      if (url.pathname === '/auth/callback') return await callback(req, url, env, env.DB);
      if (url.pathname.startsWith('/api/')) return await api(req, url, env, env.DB);
      return json({ error: 'Not found.' }, 404);
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Something broke. Try again.' }, 500);
    }
  },
};
