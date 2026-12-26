// Control Room PART 2 (2026-12-01): what the owner put ON HOLD / skipped in https://control.rmkdevelopers.com.
// Our workflows ask the Report Inbox with GitHub's own signed token (no key stored anywhere):
//   node tools/control_flags.cjs paused     -> agent keys on hold, one line, space-separated (e.g. "guides shorts_upload")
//   node tools/control_flags.cjs skipped    -> Short slugs to pass over, space-separated
//   node tools/control_flags.cjs is <key>   -> exit 0 = <key> is ON HOLD, exit 1 = running
// FAILS CLOSED: if the flags cannot be read (no token, worker down, odd answer) it prints "ALL" for paused (and exits 3
// for "is") so the caller HOLDS the work. Holding loses nothing - held branches simply wait for the next run.
// Keys (fixed list, report-inbox/src/controlroom.js CONTROL_AGENTS): guides seo perf shorts_embed shorts_upload
// shorts_producer keywords results law.
const INBOX = 'https://rmk-report-inbox.rmk-developers.workers.dev';
const KEY = /^[a-z_]{1,30}$/, SLUG = /^[a-z0-9-]{1,80}$/;

async function read() {
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, req = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !req) throw new Error('no GitHub id-token (needs permissions: id-token: write)');
  const t = await fetch(url + '&audience=rmk-report-inbox', { headers: { Authorization: 'bearer ' + req } }).then((r) => r.json());
  if (!t || !t.value) throw new Error('GitHub gave no token');
  const r = await fetch(INBOX + '/v1/control/flags', { headers: { Authorization: 'Bearer ' + t.value }, signal: AbortSignal.timeout(15000) });
  // 404 = this worker version has no flags route yet (Part 2 committed, deploy waiting for the owner's OK): nothing can
  // be on hold then, so the robots run as before. Every OTHER problem (401, 5xx, timeout, odd JSON) holds the work.
  if (r.status === 404) { console.error('control flags route not deployed yet (404) - nothing on hold'); return { paused: [], skipped: [] }; }
  if (!r.ok) throw new Error('flags answered ' + r.status);
  const j = await r.json();
  if (!j || !Array.isArray(j.paused) || !Array.isArray(j.skipped)) throw new Error('odd answer');
  return { paused: j.paused.filter((k) => typeof k === 'string' && KEY.test(k)), skipped: j.skipped.filter((s) => typeof s === 'string' && SLUG.test(s)) };
}

(async () => {
  const [cmd, arg] = process.argv.slice(2);
  let f;
  try { f = await read(); } catch (e) {
    console.error('control flags NOT readable (' + e.message + ') - holding the work to be safe');
    if (cmd === 'paused') { console.log('ALL'); return; }
    if (cmd === 'is') process.exit(3);
    if (cmd === 'skipped') { console.log(''); return; }
    process.exit(2);
  }
  if (cmd === 'paused') console.log(f.paused.join(' '));
  else if (cmd === 'skipped') console.log(f.skipped.join(' '));
  else if (cmd === 'is') process.exit(f.paused.includes(arg) ? 0 : 1);
  else { console.log('usage: node tools/control_flags.cjs paused|skipped|is <key>'); process.exit(2); }
})();
