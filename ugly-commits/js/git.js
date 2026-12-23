// Finds the repositories in a folder and reads their commits, here in the page. Nothing is run and nothing is sent.
import { Pack, loose, reftable, text, COMMIT, TAG } from './pack.js';

// other people's code, or nothing at all
export const SKIP = new Set(['node_modules', 'bower_components', 'vendor', 'target', 'dist', 'build', 'venv', 'site-packages', '__pycache__', 'Pods']);
const DEEP = 5, OLD = 20000;        // folders down, and how many old commits in a row before we believe the rest are old too

// ---------------------------------------------------------------- folders
// Three ways a browser hands over a folder, all the same here: a name, the folder above, and either list() or blob()
class Folder { constructor(name, up, read) { this.name = name; this.up = up; this.read = read; } list() { return this.all ??= this.read(this).then(l => new Map(l.map(x => [x.name, x]))); } forget() { this.all = undefined; } }
class File_ { constructor(name, up, blob) { this.name = name; this.up = up; this.blob = blob; } }

/** Something dropped: a FileSystemEntry. */
export const fromEntry = (e, up = null) => e.isDirectory ? new Folder(e.name, up, async me => { const r = e.createReader(), all = []; for (;;) { const some = await new Promise((ok, no) => r.readEntries(ok, no)); if (!some.length) return all.map(x => fromEntry(x, me)); all.push(...some); } }) : new File_(e.name, up, () => new Promise((ok, no) => e.file(ok, no)));
/** Something picked with showDirectoryPicker. */
export const fromHandle = (h, up = null) => h.kind === 'directory' ? new Folder(h.name, up, async me => { const all = []; for await (const x of h.values()) all.push(fromHandle(x, me)); return all; }) : new File_(h.name, up, () => h.getFile());
/** Several at once. */
export const together = list => { if (list.length === 1) return list[0]; const f = new Folder('', null, async () => list); for (const x of list) x.up = f; return f; };
/** What <input webkitdirectory> gives: every file there is, in one long list. */
export function fromFiles(files) {
  const tree = (name, up) => { const f = new Folder(name, up, async () => [...f.kids.values()]); f.kids = new Map(); return f; }, top = tree('', null);
  for (const file of files) {
    const way = (file.webkitRelativePath || file.name).split('/'), git = way.indexOf('.git'); if (way.slice(1, git < 0 ? -1 : git).some(x => SKIP.has(x))) continue;
    let f = top; for (const x of way.slice(0, -1)) { let k = f.kids.get(x); if (!k) f.kids.set(x, k = tree(x, f)); f = k; } const name = way[way.length - 1]; f.kids.set(name, new File_(name, f, async () => file));
  }
  const l = [...top.kids.values()]; if (l.length === 1 && l[0].kids) { l[0].up = null; return l[0]; } return top;
}
/** Follows a path from a folder. Undefined if it leads nowhere, or out of what we were given. */
async function go(from, path) { let f = from; for (const x of path.split(/[/\\]/)) { if (!x || x === '.') continue; f = x === '..' ? f?.up : f?.list ? (await f.list()).get(x) : null; if (!f) return; } return f; }
const bytes = async f => new Uint8Array(await (await f.blob()).arrayBuffer());
const words = async (from, path) => { try { const f = await go(from, path); return f?.blob ? text(await bytes(f)) : ''; } catch { return ''; } };

// ---------------------------------------------------------------- repositories
// not "has refs": an <input> leaves empty folders out, and that one is empty when everything is packed
const isGit = l => l.has('HEAD') && (l.has('commondir') || l.has('config'));
/** A .git file points at the real one. The path is often a full one, and a browser won't say where our folder is, so look for our folder's name in it. */
async function pointed(folder, root) {
  const to = (await words(folder, '.git')).match(/^gitdir: (.+?)\s*$/m)?.[1]; if (!to) return; if (!/^([/\\]|[A-Za-z]:)/.test(to)) return go(folder, to);
  const way = to.split(/[/\\]/); for (const r of root.name ? [root] : [...(await root.list()).values()]) for (let i = way.length - 1; i >= 0; i--) if (way[i] === r.name) { const f = await go(r, way.slice(i + 1).join('/')); if (f?.list) return f; }
}
/** Every repository in there: [{ name, git, heads }]. Some are inside other ones. */
async function find(root, out, tell) {
  const repos = new Map(), add = async (name, dir) => {
    const l = await dir.list(); if (!isGit(l)) return false; const common = l.has('commondir') ? await go(dir, (await words(dir, 'commondir')).trim()) : dir; if (!common?.list) return false;
    const r = repos.get(common) || { name, git: common, heads: new Set() }; r.heads.add(dir); if (common === dir) r.name = name; repos.set(common, r); tell(repos.size); return true;
  };
  const look = async (f, deep) => {
    let l; try { l = await f.list(); } catch (e) { if (f === root) throw e; return []; }
    const g = l.get('.git'); try { if (!g) { if (f === root && isGit(l)) { await add(f.name, f); return []; } } else { const dir = g.list ? g : await pointed(f, root); if (!(dir && await add(f.name, dir)) && !g.list) out.elsewhere.push(f.name); } } catch { out.broken.push(f.name); }
    return deep < DEEP ? [...l.values()].filter(x => x.list && !x.name.startsWith('.') && !SKIP.has(x.name)).map(x => [x, deep + 1]) : [];
  };
  // a few at a time. Folders answer slowly, and there can be thousands
  const todo = [[root, 0]]; let busy = 0; await new Promise((ok, no) => { const more = () => { while (busy < 12 && todo.length) { busy++; const [f, d] = todo.shift(); out.stop?.throwIfAborted(); look(f, d).then(l => { todo.push(...l); busy--; more(); }).catch(no); } if (!busy) ok(); }; try { more(); } catch (e) { no(e); } });
  return [...repos.values()];
}

/** The tables of a reftable. Git tidies up by itself, also while we're reading: it writes a new table, then a new list, and throws the old tables away. So if one is gone, start again from the list. */
async function tables(h) {
  for (let i = 0; ; i++) try {
    const list = await go(h, 'reftable/tables.list'), out = []; if (!list) return out;
    for (const t of text(await bytes(list)).split('\n')) if (t.trim()) out.push(await bytes(await go(h, 'reftable/' + t.trim()))); return out;
  } catch (e) { if (i === 4) throw e; await new Promise(r => setTimeout(r, 20 << i)); (await go(h, 'reftable')).forget(); }
}
/** What a repository's own files say: which commits its branches are at, and who has been working in it. */
async function open(r) {
  const cfg = await words(r.git, 'config'), l = await r.git.list(), wide = /^\s*objectformat\s*=\s*"?sha256/im.test(cfg) ? 32 : 20, refs = new Map(), who = new Set(), id = new RegExp(`^[0-9a-f]{${wide * 2}}`);
  const mail = cfg.split(/^\s*(?=\[)/m).filter(s => /^\[user\]/i.test(s)).map(s => s.match(/^\s*email\s*=\s*"?([^"#;\n]+)/im)?.[1].trim()); for (const m of mail) if (m) who.add(m);
  const trees = l.has('worktrees') ? [...(await l.get('worktrees').list()).values()].filter(x => x.list) : [], heads = new Set([...r.heads, r.git, ...trees]);
  for (const line of (await words(r.git, 'packed-refs')).split('\n')) { const [h, name] = line.split(' '); if (name && id.test(h)) refs.set(name.trim(), h); }
  const down = async (f, name) => { for (const x of (await f.list()).values()) if (x.list) await down(x, name + x.name + '/'); else { const h = (await words(f, x.name)).match(id); if (h) refs.set(name + x.name, h[0]); } }; if (l.get('refs')?.list) await down(l.get('refs'), 'refs/');
  let n = 0; for (const h of heads) {
    n++; const at = (await words(h, 'HEAD')).match(id); if (at) refs.set('HEAD ' + n, at[0]);
    // the log of where HEAD has been is written on this computer only, so the names in it are yours
    for (const line of (await words(h, 'logs/HEAD')).split('\n')) { const m = line.split('\t')[0].match(/<([^<>]+)> \d+ [+-]\d+$/); if (m) who.add(m[1]); }
    for (const t of await tables(h)) reftable(t, (name, x) => { const k = name === 'HEAD' ? 'HEAD ' + n : name; if (x) refs.set(k, x); else refs.delete(k); }, m => who.add(m));
  }
  // a stash isn't a commit, and neither is a note
  const tips = new Set([...refs].filter(([name]) => name !== 'refs/stash' && !name.startsWith('refs/notes/')).map(([, h]) => h));
  return { ...r, wide, tips, who, shallow: new Set((await words(r.git, 'shallow')).split('\n').filter(x => id.test(x)).map(x => x.trim())) };
}

/** Reads commits by name, from wherever this repository keeps them. */
class Store {
  constructor(r) { this.r = r; this.packs = []; this.dirs = []; }
  async open() { try { await this.list(); } catch { await this.anew(); } return this; }
  /** What we listed may have moved into a pack since, or into another one. Once is enough: some things really aren't here. */
  async anew() { this.again = true; for (const d of this.dirs) d.forget(); await this.list(); }
  async list() {
    this.packs = []; this.dirs = []; const main = await go(this.r.git, 'objects'); if (main?.list) this.dirs.push(main);
    // a clone can borrow from another repository on the same computer
    for (let i = 0; i < this.dirs.length && i < 5; i++) for (const p of (await words(this.dirs[i], 'info/alternates')).split('\n')) if (p.trim()) { const d = /^([/\\]|[A-Za-z]:)/.test(p) ? null : await go(this.dirs[i], p.trim()); if (d?.list && !this.dirs.includes(d)) this.dirs.push(d); }
    for (const d of this.dirs) { const p = await go(d, 'pack'); if (!p?.list) continue; const l = await p.list(); for (const [name, f] of l) { const pack = name.endsWith('.idx') && l.get(name.slice(0, -4) + '.pack'); if (pack) this.packs.push(await new Pack(await f.blob(), await pack.blob(), this.r.wide).open()); } }
  }
  get = async id => {
    try { const o = await this.look(id); if (o || this.again) return o; } catch (e) { if (this.again) throw e; }
    await this.anew(); return this.look(id);
  };
  async look(id) {
    for (let i = 0; i < this.packs.length; i++) { const p = this.packs[i], at = await p.find(id); if (at < 0) continue; if (i) { this.packs.splice(i, 1); this.packs.unshift(p); } return p.at(at, this.get); }
    for (const d of this.dirs) { const f = await go(d, id.slice(0, 2) + '/' + id.slice(2)); if (f?.blob) return loose(await bytes(f)); }
  }
  /** The commit a branch or tag stands for. Null if it stands for something else, undefined if it isn't here. */
  async commit(id) { for (let i = 0; i < 9; i++) { const o = await this.get(id); if (!o) return; const [kind, b] = o; if (!b) return null; if (kind === COMMIT) return { id, ...parse(b) }; const m = text(b.subarray(0, 100)).match(/^object ([0-9a-f]+)\n/); if (kind !== TAG || !m) return null; id = m[1]; } return null; }
}
const DAY = 86400, date = t => new Date(t * 1000).toISOString().slice(0, 10);
/** Whose, when, and what came before. The day is the author's own, wherever they were. */
function parse(b) {
  let end = 0; while (end < b.length && !(b[end] === 10 && b[end + 1] === 10)) end++; const up = []; let name = '', mail = '', day = '', when = 0;
  for (const line of text(b.subarray(0, end)).split('\n')) {
    if (line.startsWith('parent ')) up.push(line.slice(7)); else if (line[0] === ' ') continue;
    else { const m = line.match(/^(author|committer) (.*?) ?<(.*)> (-?\d+) ([+-])(\d\d)(\d\d)/); if (!m) continue; if (m[1] === 'committer') { when = +m[4]; break; } name = m[2]; mail = m[3]; const t = +m[4] + (m[5] === '-' ? -60 : 60) * (m[6] * 60 + +m[7]); if (Math.abs(t) < 8e12) day = date(t); }
  }
  return { up, name, mail, day, when };
}

/** Reads a year of commits from every repository in a folder, or in several.
 *  { repositories, commits: [{ name, mail, day }], who: [emails], broken, elsewhere, shallow: [names] } */
export async function commits(root, { from, to, tell = () => {}, stop } = {}) {
  const out = { repositories: 0, commits: [], who: [], broken: [], elsewhere: [], shallow: [], stop }, start = Date.parse(from) / 1000 - 2 * DAY; let slept = performance.now(), n = 0;
  // stay out of the way of the page
  const breathe = async () => { if (performance.now() - slept < 12) return; tell(out.repositories, n); await (globalThis.scheduler?.yield ? scheduler.yield() : new Promise(r => setTimeout(r))); stop?.throwIfAborted(); slept = performance.now(); };
  const found = await find(root, out, k => tell(k, 0)), open_ = [], who = new Set(); stop?.throwIfAborted();
  for (const m of (await words(root, '.gitconfig')).matchAll(/^\s*email\s*=\s*"?([^"#;\n]+)/gim)) who.add(m[1].trim().toLowerCase());
  for (const r of found) { try { const o = await open(r); open_.push(o); for (const m of o.who) who.add(m.toLowerCase()); } catch { out.broken.push(r.name); } await breathe(); }
  for (const m of who) if (/^no-?reply@/.test(m)) who.delete(m);       // a machine, not a person
  out.who = [...who]; out.repositories = open_.length;
  const known = new Set(), mine = c => !who.size || who.has(c.mail.toLowerCase());
  for (const r of open_) {
    const seen = new Set(), heap = []; let old = 0, missing = 0, cut = false;
    try {
      const store = await new Store(r).open();
      const meet = async id => { if (seen.has(id) || known.has(id)) return; const c = await store.commit(id); if (!c) { if (c === undefined) missing++; return; } if (seen.has(c.id) || known.has(c.id)) return; seen.add(id); seen.add(c.id); push(heap, c); };
      for (const id of r.tips) { await meet(id); await breathe(); }
      while (heap.length && old < OLD) {
        const c = pop(heap); if (c.day >= from && c.day <= to) { out.commits.push(c); if (mine(c)) n++; } old = c.when < start && !(c.day >= from) ? old + 1 : 0;
        if (r.shallow.has(c.id)) { cut ||= c.day >= from; continue; }
        for (const id of c.up) await meet(id); await breathe();
      }
      if (missing && !seen.size) throw 0; if (cut) out.shallow.push(r.name); else if (missing) out.broken.push(r.name);
      // the same commit is often in several clones. It counts once, and what's behind it needn't be read again
      if (!missing && !r.shallow.size) for (const id of seen) known.add(id);
      else out.loose = true;
    } catch (e) { if (stop?.aborted) throw e; out.broken.push(r.name); if (!seen.size) out.repositories--; }
  }
  if (out.loose) { const once = new Set(); out.commits = out.commits.filter(c => !once.has(c.id) && once.add(c.id)); } delete out.loose; delete out.stop; tell(out.repositories, n); return out;
}
// newest first, the way git walks
function push(h, c) { let i = h.push(c) - 1; while (i) { const u = (i - 1) >> 1; if (h[u].when >= c.when) break; h[i] = h[u]; i = u; } h[i] = c; }
function pop(h) { const top = h[0], c = h.pop(); if (h.length) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= h.length) break; if (k + 1 < h.length && h[k + 1].when > h[k].when) k++; if (h[k].when <= c.when) break; h[i] = h[k]; i = k; } h[i] = c; } return top; }

/** People, busiest first, for when we can't tell which one is you. The same name with two emails is one person. */
export function people(list) {
  const by = new Map(); for (const c of list) { const k = c.name.trim().toLowerCase() || c.mail.toLowerCase(), p = by.get(k) || { name: c.name.trim() || c.mail, mails: new Set(), n: 0 }; p.n++; p.mails.add(c.mail.toLowerCase()); by.set(k, p); }
  return [...by.values()].sort((a, b) => b.n - a.n);
}
