// A worker registers itself with Ezra (skill 9.06).
// The worker hook tells a session it does not know, once, how to run this. One command writes:
//   hooks\map.json      bySession[<session>] = <worker id>, so the hook knows the session from its next turn
//   projects.json       address (the local_ id), sessionTitle, cwd, link, remoteControl, registeredAt; "archived" ends
//   hooks\state\register-YYYY-MM-DD.jsonl, which Ezra sees in the timer (REG lines)
// node register.js <worker id> --session <session id from the hook> [--address local_…] [--title "<session name>"]
//                  [--cwd "<folder>"] [--link <url>] [--rc on|off] [--force]
// A session already mapped to another worker is refused without --force. Ezra's id is refused.
const fs = require('fs'), path = require('path');
let CFG = {}; try { CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'hooks', 'hook-config.json'), 'utf8').replace(/^\uFEFF/, '')); } catch (e) { /* none */ }
const EZRA = process.env.EZRA_DIR || CFG.ezraDir || path.resolve(__dirname, '..');
const ROOT = process.env.EZRA_ROOT || CFG.root || path.resolve(EZRA, '..', '..');
const HOOKS = path.join(EZRA, 'hooks'), STATE = path.join(HOOKS, 'state');

const pad = n => String(n).padStart(2, '0');
function isoNow(d = new Date()) {
  const o = -d.getTimezoneOffset(), s = o >= 0 ? '+' : '-', a = Math.abs(o);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${s}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
const stamp = (d = new Date()) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const writeJson = (f, o, sp) => { const t = JSON.stringify(o, null, sp); JSON.parse(t); fs.writeFileSync(f + '.tmp', t); fs.renameSync(f + '.tmp', f); };

// One writer at a time (two workers registering together): a lock folder, taken for at most ~5 s, stale after 30 s.
function withLock(fn) {
  const lk = path.join(HOOKS, '.register.lock'), until = Date.now() + 5000;
  for (;;) {
    try { fs.mkdirSync(lk); break; } catch (e) {
      try { if (Date.now() - fs.statSync(lk).mtimeMs > 30000) { fs.rmdirSync(lk); continue; } } catch (x) { /* gone */ }
      if (Date.now() > until) throw new Error('another registration is running; try again in a few seconds');
      const t = Date.now() + 100; while (Date.now() < t) { /* wait */ }
    }
  }
  try { return fn(); } finally { try { fs.rmdirSync(lk); } catch (e) { /* gone */ } }
}

function register(id, o) {
  const sid = String(o.session || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sid)) throw new Error('--session must be the session id the hook gave you');
  if (!id || id === 'ezra') throw new Error('give your worker id (not ezra)');
  if (o.address && !/^local_[0-9a-f-]{36}$/i.test(o.address)) throw new Error('--address must look like local_<uuid> (from get_session "self")');
  if (o.rc && !/^(on|off)$/.test(o.rc)) throw new Error('--rc is on or off');
  return withLock(() => {
    const pf = path.join(EZRA, 'projects.json'), pj = readJson(pf), arr = Array.isArray(pj) ? pj : pj.projects;
    const proj = arr.find(p => p.id === id); if (!proj) throw new Error(`"${id}" is not in projects.json; ask Ezra to add the worker first`);
    const mf = path.join(HOOKS, 'map.json'); let map = {}; try { map = readJson(mf); } catch (e) { /* new */ }
    map.bySession = map.bySession || {};
    if ((map.ignore || []).includes(sid)) throw new Error('this session is Ezra\'s (ignore list); not a worker');
    const was = map.bySession[sid];
    if (was && was !== id && !o.force) throw new Error(`this session is already registered as "${was}"; if that is wrong, ask Ezra`);
    const now = isoNow(), st = stamp();
    if (was !== id) { fs.copyFileSync(mf, mf + '.bak-' + st); map.bySession[sid] = id; writeJson(mf, map, 1); }
    fs.copyFileSync(pf, pf + '.bak-' + st);
    const when = now.slice(8, 10) + '/' + now.slice(5, 7) + ' ' + now.slice(11, 16);
    if (o.address) proj.address = `${o.address} (נרשם לבד ${when}${o.cwd ? ', ‏' + o.cwd : ''})`;
    if (o.title) proj.sessionTitle = o.title;
    if (o.cwd) proj.cwd = o.cwd;
    if (o.link) proj.link = o.link;
    if (o.rc) proj.remoteControl = o.rc;
    proj.session = sid; proj.registeredAt = now;
    if (proj.archived) { proj.archivedBefore = [proj.archivedBefore, proj.archived, 'פעיל שוב מ־' + when + ' (נרשם לבד)'].filter(Boolean).join(' | '); delete proj.archived; }
    // A fixed place in the office (skill 9.06): a worker with no seat, or whose seat another active worker holds, gets the lowest free one.
    try { require('./seat.js').assign(arr, proj); } catch (e) { /* no seat.js: the board gives a place by order */ }
    writeJson(pf, pj, 1);
    try { fs.unlinkSync(path.join(STATE, 'unknown', sid + '.json')); } catch (e) { /* was not there */ }
    fs.mkdirSync(STATE, { recursive: true });
    fs.appendFileSync(path.join(STATE, 'register-' + now.slice(0, 10) + '.jsonl'), JSON.stringify({ t: now, id, sid: sid.slice(0, 8), address: o.address || '', title: o.title || '', cwd: o.cwd || '', rc: o.rc || '', seat: proj.seat, was: was || '' }) + '\n');
    return { id, sid, was: was || null };
  });
}

module.exports = { register };

if (require.main === module) {
  const a = process.argv.slice(2), opt = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : undefined; };
  try {
    const r = register(a[0], { session: opt('session'), address: opt('address'), title: opt('title'), cwd: opt('cwd'), link: opt('link'), rc: opt('rc'), force: a.includes('--force') });
    console.log(`נרשמת כ־${r.id}${r.was === r.id ? ' (כבר היית רשום, הפרטים עודכנו)' : ''}. מהתור הבא ה־hook מכיר את השיחה, ועזרא רואה את זה בטיימר.`);
  } catch (e) { console.error('שגיאה: ' + e.message); process.exitCode = 2; }
}
