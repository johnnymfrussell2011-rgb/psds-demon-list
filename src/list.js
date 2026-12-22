// Checking a list that was sent in, and describing what changed.
export const DIFFS = ['', 'Easy', 'Medium', 'Hard', 'Insane', 'Extreme'];
const str = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
export const goodLink = u => typeof u === 'string' && u.length <= 300 && /^https:\/\/[^\s"<>]+$/.test(u);
export const cleanName = v => str(v, 24).replace(/,/g, '');

export function cleanList(raw) {
  if (!Array.isArray(raw) || raw.length > 500) throw new Error('That list is not valid.');
  const names = new Set(), ids = new Set();
  return raw.map(l => {
    const name = str(l?.name, 60);
    if (!name) throw new Error('Every level needs a name.');
    if (names.has(name)) throw new Error(`${name} is on the list twice.`);
    names.add(name);
    const video = str(l.video, 300);
    if (video && !goodLink(video)) throw new Error('Video links have to start with https://');
    let id = typeof l.id === 'string' && /^[a-z0-9]{6,16}$/.test(l.id) ? l.id : '';
    if (!id || ids.has(id)) id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    ids.add(id);
    const by = [], seen = new Set();
    for (const p of Array.isArray(l.by) ? l.by.slice(0, 300) : []) {
      const n = cleanName(p);
      if (n && !seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); by.push(n); }
    }
    return { id, name, by, creator: str(l.creator, 40), gid: str(String(l.gid ?? ''), 12).replace(/\D/g, ''), diff: DIFFS.includes(l.diff) ? l.diff : '', video };
  });
}

// helpers may only change victors and videos
export function helperOk(a, b) {
  return a.length === b.length && a.every((x, i) => ['id', 'name', 'creator', 'gid', 'diff'].every(k => x[k] === b[i][k]));
}

export function diff(a, b) {
  const o = [], A = new Map(a.map((l, i) => [l.id, [l, i]])), B = new Map(b.map((l, i) => [l.id, [l, i]]));
  for (const [id, [l, i]] of B) if (!A.has(id)) o.push(`added ${l.name} at #${i + 1}`);
  for (const [id, [l]] of A) if (!B.has(id)) o.push(`removed ${l.name}`);
  const left = a.filter(l => B.has(l.id)).map(l => l.id), want = b.filter(l => A.has(l.id)).map(l => l.id);
  for (let i = 0; i < want.length; i++) {
    if (left[i] === want[i]) continue;
    // either this level moved up, or the one in its place moved down
    const down = left[i + 1] === want[i], id = down ? left[i] : want[i];
    left.splice(left.indexOf(id), 1);
    left.splice(want.indexOf(id), 0, id);
    o.push(`moved ${B.get(id)[0].name} to #${B.get(id)[1] + 1}`);
    if (down) i--;
    if (o.length > 60) break;
  }
  for (const [id, [l]] of B) {
    const x = A.get(id)?.[0];
    if (!x) continue;
    const add = l.by.filter(p => !x.by.includes(p)), rem = x.by.filter(p => !l.by.includes(p));
    if (x.name !== l.name) o.push(`renamed ${x.name} to ${l.name}`);
    if (add.length) o.push(`added ${add.join(', ')} on ${l.name}`);
    if (rem.length) o.push(`took ${rem.join(', ')} off ${l.name}`);
    if (!add.length && !rem.length && l.by.join() !== x.by.join()) o.push(`reordered victors on ${l.name}`);
    if (x.video !== l.video) o.push(`changed the video for ${l.name}`);
    if (['creator', 'gid', 'diff'].some(k => x[k] !== l[k])) o.push(`changed the info for ${l.name}`);
  }
  return o.length > 14 ? [...o.slice(0, 14), `and ${o.length - 14} more`] : o;
}
