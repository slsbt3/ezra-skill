// A fixed place in the office for a worker (skill 9.06: desks do not move when a worker comes or goes).
// "seat" in projects.json: 0 is the first desk (the first row, on the right). A worker keeps its seat; one that leaves for the archive
// leaves its place empty, and a new one takes the lowest place no active worker holds, so no other desk moves on the board.
// The fixed desk above the punch clock ("desk": "punch") has no seat.
//   node seat.js <id>      gives the worker a seat if it has none, or if another active worker already holds its seat
//   node seat.js --list    the seats, by place
// register.js calls assign() for every worker that registers. EZRA_DIR may point elsewhere (tests).
const fs = require('fs'), path = require('path');
const EZRA = process.env.EZRA_DIR || path.resolve(__dirname, '..');

// Gives proj a free seat when it needs one; returns the seat. arr: all the projects (archived ones too).
function assign(arr, proj) {
  if (!proj || proj.id === 'ezra' || proj.desk === 'punch') return null;
  const held = new Set(arr.filter(p => p !== proj && p.id !== 'ezra' && !p.archived && p.desk !== 'punch' && Number.isInteger(p.seat)).map(p => p.seat));
  if (!Number.isInteger(proj.seat) || proj.seat < 0 || held.has(proj.seat)) { let k = 0; while (held.has(k)) k++; proj.seat = k; }
  return proj.seat;
}
module.exports = { assign };

if (require.main === module) {
  const pf = path.join(EZRA, 'projects.json'), raw = fs.readFileSync(pf, 'utf8'), pj = JSON.parse(raw.replace(/^﻿/, '')), arr = Array.isArray(pj) ? pj : pj.projects;
  const a = process.argv[2];
  if (!a || a === '--list') {
    for (const p of arr.filter(p => Number.isInteger(p.seat)).sort((x, y) => x.seat - y.seat)) console.log(p.seat + '\t' + (p.archived ? '(ארכיון) ' : '') + p.emoji + ' ' + p.id);
  } else {
    const proj = arr.find(p => p.id === a); if (!proj) { console.error('שגיאה: "' + a + '" לא ב־projects.json'); process.exit(2); }
    const before = proj.seat, s = assign(arr, proj);
    if (s === null) console.log(a + ': בלי מקום (עזרא, או השולחן הקבוע מעל השעון)');
    else if (s === before) console.log(a + ': המקום ' + s + ', בלי שינוי');
    else {
      const st = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
      fs.copyFileSync(pf, pf + '.bak-' + st); fs.writeFileSync(pf + '.tmp', JSON.stringify(pj, null, 1)); fs.renameSync(pf + '.tmp', pf);
      console.log(a + ': המקום ' + s + (before === undefined ? '' : ' (היה ' + before + ')'));
    }
  }
}
