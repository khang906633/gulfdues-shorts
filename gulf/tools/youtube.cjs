// GulfDues Shorts -> YouTube on its own (owner 2026-11-29: "aap video bana kr khud hi upload kro gye"; 1 a day, in the
// cloud, because his PC is off while he travels from 5 Dec). YouTube Data API v3 with OAuth - never his password.
//   node gulf/tools/youtube.cjs auth            ONE TIME on this PC: browser opens, owner picks the GulfDues channel and
//                                               taps Allow -> refresh token saved in RMK-Developer-Keys (never printed)
//   node gulf/tools/youtube.cjs check           which channel the token uploads to (must be GulfDues)
//   node gulf/tools/youtube.cjs secrets         copies the 3 values into GitHub secrets with gh (nothing printed)
//   node gulf/tools/youtube.cjs next            the next Short to upload (TRACKER.csv row without a youtube_url)
//   node gulf/tools/youtube.cjs upload <slug>   uploads gulf/videos/out/<slug>.mp4, writes the link into TRACKER.csv,
//                                               e-mails the owner
//   node gulf/tools/youtube.cjs stats [slug]    retention loop: views_48h / viewed_pct / avg_pct_viewed into TRACKER.csv
// Keys: env YT_CLIENT_ID / YT_CLIENT_SECRET / YT_REFRESH_TOKEN (GitHub secrets) or, on this PC,
// %USERPROFILE%\RMK-Developer-Keys\youtube-client.json (Google's Desktop client file) + youtube-token.json.
// Quota: one upload = 1,600 of the free 10,000 units a day.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

const CHANNEL = 'UCrjDQFqiMnqdoyaXuRjadCw';   // GulfDues (gulfdues-youtube-channel memory)
const VIDEOS = path.join(__dirname, '..', 'videos');
const TRACKER = path.join(VIDEOS, 'TRACKER.csv');
const KEYS = path.join(process.env.USERPROFILE || process.env.HOME || '', 'RMK-Developer-Keys');
// yt-analytics.readonly = the retention loop (stats): read-only views / watch share of our own channel (2026-11-29)
const SCOPES = 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly';
const INBOX = 'https://rmk-report-inbox.rmk-developers.workers.dev';

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
function client() {
  if (process.env.YT_CLIENT_ID) return { id: process.env.YT_CLIENT_ID, secret: process.env.YT_CLIENT_SECRET };
  const j = readJson(path.join(KEYS, 'youtube-client.json'));
  const c = j && (j.installed || j.web);
  if (!c) throw new Error('no client: put Google\'s Desktop OAuth client JSON in ' + path.join(KEYS, 'youtube-client.json'));
  return { id: c.client_id, secret: c.client_secret };
}
function refreshToken() {
  if (process.env.YT_REFRESH_TOKEN) return process.env.YT_REFRESH_TOKEN;
  const t = readJson(path.join(KEYS, 'youtube-token.json'));
  if (!t || !t.refresh_token) throw new Error('no refresh token: run  node gulf/tools/youtube.cjs auth');
  return t.refresh_token;
}
async function accessToken() {
  const c = client();
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, refresh_token: refreshToken(), grant_type: 'refresh_token' }) });
  const b = await r.json();
  // invalid_grant = token revoked or expired (consent screen left in "Testing" kills it after 7 days)
  if (!b.access_token) throw new Error('token refresh failed: ' + (b.error || r.status) + (b.error === 'invalid_grant' ? ' - run auth again (consent screen must be In production)' : ''));
  return b.access_token;
}
async function api(tok, url) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + tok } });
  const b = await r.json();
  if (!r.ok) throw new Error('YouTube ' + r.status + ': ' + JSON.stringify(b.error && b.error.message || b).slice(0, 300));
  return b;
}
async function myChannel(tok) {
  const b = await api(tok, 'https://www.googleapis.com/youtube/v3/channels?part=id,snippet&mine=true');
  return (b.items || []).map((c) => ({ id: c.id, title: c.snippet.title }));
}

// ---- TRACKER.csv (quoted fields with commas) ----
function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; } else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const csvCell = (s) => (/[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
function tracker() {
  const rows = parseCsv(fs.readFileSync(TRACKER, 'utf8'));
  const head = rows.shift();
  return { head, rows: rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] || '']))) };
}
function saveTracker(t) {
  fs.writeFileSync(TRACKER, [t.head.join(',')].concat(t.rows.map((r) => t.head.map((h) => csvCell(r[h] || '')).join(','))).join('\n') + '\n');
}
// oldest planned first; a video JSON that has no TRACKER row yet comes after them. A Short the owner SKIPPED in the
// Control Room (env CONTROL_SKIP, space-separated slugs from tools/control_flags.cjs) is passed over, never deleted.
const skipped = () => new Set(String(process.env.CONTROL_SKIP || '').split(/[\s,]+/).filter(Boolean));
function next() {
  const t = tracker(), skip = skipped();
  const have = new Set(t.rows.map((r) => r.slug));
  const waiting = t.rows.filter((r) => !r.youtube_url && !skip.has(r.slug) && fs.existsSync(path.join(VIDEOS, r.slug + '.json')))
    .sort((a, b) => (a.planned_day + a.slot).localeCompare(b.planned_day + b.slot));
  if (waiting.length) return waiting[0].slug;
  const extra = fs.readdirSync(VIDEOS).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((s) => !have.has(s) && !skip.has(s)).sort();
  return extra[0] || '';
}
function left() {
  const t = tracker();
  return t.rows.filter((r) => !r.youtube_url && fs.existsSync(path.join(VIDEOS, r.slug + '.json'))).length;
}

async function upload(slug) {
  const v = readJson(path.join(VIDEOS, slug + '.json'));
  const mp4 = path.join(VIDEOS, 'out', slug + '.mp4');
  if (!v) throw new Error('no gulf/videos/' + slug + '.json');
  if (!fs.existsSync(mp4)) throw new Error('not rendered: ' + mp4);
  const tok = await accessToken();
  const ch = await myChannel(tok);
  if (!ch.some((c) => c.id === CHANNEL)) throw new Error('token is for ' + JSON.stringify(ch) + ', not GulfDues ' + CHANNEL + ' - NOT uploaded');
  const tags = [...new Set((v.caption.match(/#\w+/g) || []).map((h) => h.slice(1)))].concat(['GulfDues']);
  const meta = {
    snippet: { title: (v.title || v.hook).slice(0, 100), description: v.caption.slice(0, 4900), tags, categoryId: '27', defaultLanguage: 'en', defaultAudioLanguage: 'en' },
    status: { privacyStatus: process.env.YT_PRIVACY || 'public', selfDeclaredMadeForKids: false, embeddable: true },
  };
  const size = fs.statSync(mp4).size;
  const start = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=true', {
    method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4' },
    body: JSON.stringify(meta) });
  if (!start.ok) throw new Error('upload start ' + start.status + ': ' + (await start.text()).slice(0, 300));
  const put = await fetch(start.headers.get('location'), { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(size) }, body: fs.readFileSync(mp4) });
  const b = await put.json().catch(() => ({}));
  if (!put.ok || !b.id) throw new Error('upload ' + put.status + ': ' + JSON.stringify(b).slice(0, 300));
  const url = 'https://youtube.com/shorts/' + b.id;
  const privacy = b.status && b.status.privacyStatus;
  // TRACKER: link + the real day
  const t = tracker();
  let r = t.rows.find((x) => x.slug === slug);
  if (!r) { r = { slug, page: v.page || '', hook_type: v.hook_type || '', hook_score: String(v.hook_score || ''), title: meta.snippet.title, slot: 'day' }; t.rows.push(r); }
  r.youtube_url = url; r.planned_day = new Date().toISOString().slice(0, 10);
  saveTracker(t);
  console.log('uploaded ' + slug + ' -> ' + url + ' (privacy: ' + privacy + ')');
  if (fs.existsSync(process.env.GITHUB_OUTPUT || '')) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'url=' + url + '\nprivacy=' + privacy + '\n');
  await mail(slug, meta.snippet.title, url, privacy, v.page);
  return url;
}

// e-mail to the owner through the Report Inbox (GitHub: OIDC, no key; this PC: inbox key)
async function mail(slug, title, url, privacy, page) {
  try {
    let tok;
    if (process.env.ACTIONS_ID_TOKEN_REQUEST_URL) {
      const r = await fetch(process.env.ACTIONS_ID_TOKEN_REQUEST_URL + '&audience=rmk-report-inbox', { headers: { Authorization: 'bearer ' + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN } });
      tok = (await r.json()).value;
    } else { const k = readJson(path.join(KEYS, 'report-inbox.json')) || {}; tok = k.read_key || k.READ_KEY || k.readKey; }
    const lines = ['Short: ' + url, 'Title: ' + title, 'Privacy: ' + privacy, page ? 'Its page: https://gulfdues.com' + page : '', 'Shorts still waiting: ' + left()];
    if (privacy !== 'public') lines.push('', 'It is NOT public: open YouTube Studio on your phone and set it to Public (if Studio says locked, tell Murshad).');
    const r = await fetch(INBOX + '/v1/notify/publish', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ site: 'gulfdues.com', title: 'YouTube Short uploaded: ' + title, by: process.env.GITHUB_ACTIONS ? 'Shorts robot (automatic)' : 'Murshad', lines: lines.filter((x) => x !== '') }) });
    const b = await r.json().catch(() => ({}));
    console.log('mail: ' + (r.ok && b.sent !== false ? 'sent' : 'NOT sent (' + r.status + ')'));
  } catch (e) { console.log('mail: not sent (' + e.message + ')'); }
}

// AUTO-EMBED (owner 2026-11-29): a Short goes on the page it was made from only once YouTube says it is PUBLIC and
// processed; never a private one; max 2 Shorts per page. "Already done" = its id is in the page file, so TRACKER.csv
// is not touched here. Guide -> a ::short line (markdown.js); calculator -> ${short(...)} in its pages.js block.
// Where: after the line holding the JSON's "embed_after" text (must be unique in that page), else before the page's
// 2nd heading (guide: 2nd "# "/"## ", calculator: 2nd "<h2>"). shorts-daily.yml pushes the change as claude/shorts-<date>
// -> the publish queue (allowed files + full gate) puts it live.
const cleanCaption = (s) => String(s).replace(/[<>"`$\\|{}]/g, '').replace(/'/g, '’').replace(/\s+/g, ' ').trim().slice(0, 220);
function placeAt(lines, from, to, anchor, isHead) {
  if (anchor) {
    const hits = [];
    for (let i = from; i < to; i++) if (lines[i].includes(anchor)) hits.push(i);
    if (hits.length === 1) return hits[0] + 1;
  }
  let heads = 0;
  for (let i = from; i < to; i++) if (isHead(lines[i]) && ++heads === 2) return i;
  return -1;
}
function embedOne(row, v, id) {
  const page = row.page || v.page || '';
  const caption = cleanCaption(v.embed_caption || v.title || row.title);
  let m;
  if ((m = /^\/guides\/([\w-]+)\/$/.exec(page))) {
    const f = path.join(__dirname, '..', 'content', 'guides', m[1] + '.md');
    if (!fs.existsSync(f)) return 'no guide file ' + m[1];
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    if (lines.some((l) => l.includes(id))) return 'already on the page';
    if (lines.filter((l) => /^::short /.test(l)).length >= 2) return 'page already has 2 Shorts';
    let body = 0;   // skip the front matter
    if (lines[0].trim() === '---') body = lines.findIndex((l, i) => i > 0 && l.trim() === '---') + 1;
    // guide headings are "# " or "## " (markdown.js); no anchor -> before the 2nd heading (after the first section)
    let at = placeAt(lines, body, lines.length, v.embed_after, (l) => /^#{1,2} /.test(l));
    if (at < 0) at = lines.length;
    // after an anchor line: go to the end of its paragraph / list
    if (v.embed_after && at > 0 && lines[at - 1].includes(v.embed_after)) while (at < lines.length && lines[at].trim() !== '') at++;
    lines.splice(at, 0, '', '::short ' + id + ' | ' + caption, '');
    fs.writeFileSync(f, lines.join('\n').replace(/\n{3,}/g, '\n\n'));
    return 'EMBEDDED in gulf/content/guides/' + m[1] + '.md';
  }
  const f = path.join(__dirname, '..', 'src', 'pages.js');
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  const start = lines.findIndex((l) => l.startsWith("  path: '" + page + "',"));
  if (!page || start < 0) return 'no page block for ' + page;
  let end = lines.findIndex((l, i) => i > start && /^  path: '/.test(l));
  if (end < 0) end = lines.length;
  const block = lines.slice(start, end).join('\n');
  if (block.includes(id)) return 'already on the page';
  if ((block.match(/\$\{short\('/g) || []).length >= 2) return 'page already has 2 Shorts';
  const at = placeAt(lines, start, end, v.embed_after, (l) => l.startsWith('<h2>'));
  if (at < 0) return 'no place found on ' + page + ' (add embed_after to the JSON)';
  lines.splice(at, 0, "${short('" + id + "', '" + caption + "')}");
  fs.writeFileSync(f, lines.join('\n'));
  return 'EMBEDDED in gulf/src/pages.js (' + page + ')';
}
async function embed() {
  const t = tracker();
  const since = Date.now() - 45 * 864e5;
  const rows = t.rows.filter((r) => /shorts\/([\w-]{11})/.test(r.youtube_url) && Date.parse(r.planned_day) >= since);
  if (!rows.length) { console.log('embed: nothing uploaded in the last 45 days'); return; }
  const ids = rows.map((r) => /shorts\/([\w-]{11})/.exec(r.youtube_url)[1]);
  const b = await api(await accessToken(), 'https://www.googleapis.com/youtube/v3/videos?part=status&id=' + ids.join(','));
  const st = Object.fromEntries((b.items || []).map((x) => [x.id, x.status]));
  // gulf/videos/NO-EMBED.txt: one slug per line (+ # reason) for Shorts whose words a later law check proved wrong;
  // they stay on YouTube with a pinned correction but are never put on a page (Murshad 2026-12-21)
  const noEmbedFile = path.join(VIDEOS, 'NO-EMBED.txt');
  const noEmbed = new Set((fs.existsSync(noEmbedFile) ? fs.readFileSync(noEmbedFile, 'utf8') : '').split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim()).filter(Boolean));
  rows.forEach((r, i) => {
    const id = ids[i], s = st[id];
    if (noEmbed.has(r.slug)) { console.log('embed: ' + r.slug + ' ' + id + ': on NO-EMBED.txt - not embedded'); return; }
    if (!s || s.privacyStatus !== 'public' || s.uploadStatus !== 'processed') { console.log('embed: ' + r.slug + ' ' + id + ' not public yet (' + (s ? s.privacyStatus + '/' + s.uploadStatus : 'not found') + ') - skipped'); return; }
    const v = readJson(path.join(VIDEOS, r.slug + '.json')) || {};
    console.log('embed: ' + r.slug + ' ' + id + ': ' + embedOne(r, v, id));
  });
}

// INTAKE (shorts-daily.yml, before picking): the cloud "GulfDues Shorts producer" routine can push only claude/*
// branches, so it pushes claude/shortsq-<date> with new gulf/videos/<slug>.json files + TRACKER rows. Taken from each
// such branch: ONLY json files that main does not have yet (checked: slug = file name, scenes, title, caption with
// gulfdues.com, page exists) and TRACKER rows with new slugs. Nothing else from the branch is ever used.
function intake() {
  const git = (a) => spawnSync('git', a, { encoding: 'utf8', cwd: path.join(__dirname, '..', '..') });
  git(['fetch', '-q', 'origin', '+refs/heads/claude/shortsq-*:refs/remotes/origin/claude/shortsq-*']);
  const branches = git(['for-each-ref', '--format=%(refname:strip=3)', 'refs/remotes/origin/claude/shortsq-*']).stdout.split('\n').filter(Boolean);
  const t = tracker();
  const done = [];
  for (const b of branches) {
    const names = git(['ls-tree', '--name-only', 'origin/' + b, 'gulf/videos/']).stdout.split('\n').filter((f) => /^gulf\/videos\/[a-z0-9-]+\.json$/.test(f));
    const other = parseCsv(git(['show', 'origin/' + b + ':gulf/videos/TRACKER.csv']).stdout || '');
    const head = other.shift() || [];
    let took = 0;
    for (const f of names) {
      const slug = path.basename(f, '.json');
      if (fs.existsSync(path.join(VIDEOS, slug + '.json'))) continue;
      let v; try { v = JSON.parse(git(['show', 'origin/' + b + ':' + f]).stdout); } catch (e) { console.log('intake: ' + f + ' bad JSON - skipped'); continue; }
      const page = v.page || '';
      const pageOk = /^\/guides\/[\w-]+\/$/.test(page) ? fs.existsSync(path.join(__dirname, '..', 'content', 'guides', page.split('/')[2] + '.md'))
        : fs.readFileSync(path.join(__dirname, '..', 'src', 'pages.js'), 'utf8').includes("  path: '" + page + "',");
      const why = v.slug !== slug ? 'slug != file name' : !Array.isArray(v.scenes) || v.scenes.length < 3 ? 'no scenes'
        : !v.title || !v.caption || !/gulfdues\.com/.test(v.caption) ? 'title/caption missing' : !pageOk ? 'page ' + page + ' not found' : '';
      if (why) { console.log('intake: ' + slug + ' skipped (' + why + ')'); continue; }
      fs.writeFileSync(path.join(VIDEOS, slug + '.json'), JSON.stringify(v, null, 2) + '\n');
      const row = other.find((r) => r[0] === slug);
      const rec = row ? Object.fromEntries(head.map((h, i) => [h, row[i] || ''])) : { slug, page, hook_type: v.hook_type || '', hook_score: String(v.hook_score || ''), title: v.title, experiment: v.experiment || '' };
      rec.youtube_url = ''; rec.views_48h = ''; rec.viewed_pct = ''; rec.avg_pct_viewed = '';
      rec.planned_day = rec.planned_day || '9999-12-31';   // no date -> after the dated ones
      if (!t.rows.some((r) => r.slug === slug)) t.rows.push(rec);
      took++; console.log('intake: + ' + slug + ' (' + page + ') from ' + b);
    }
    done.push(b + ' (' + took + ' new)');
  }
  saveTracker(t);
  console.log('intake: ' + (done.length ? done.join(', ') : 'no producer branch'));
  if (fs.existsSync(process.env.GITHUB_OUTPUT || '')) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'branches=' + branches.join(' ') + '\n');
}

// RETENTION LOOP (owner 2026-11-29: "jinki RETENTION ziyada hy uss trha create krne hain"): YouTube Analytics API v2
// fills the TRACKER columns the shorts-producer ranks hook types by.
//   views_48h      = views on the real upload day (YouTube publishedAt, Pacific date) + the next day (filled once, when the Short is 4+ days old: data lags ~2-3 days)
//   viewed_pct     = engagedViews / views x 100 for that same window. PROXY: the API has NO Studio "viewed vs swiped
//                    away" metric (checked 2026-11-29); engaged view = played past the first frame (the pre-March-2025
//                    Shorts view), plain view = every start/replay. Filled once, with views_48h.
//   avg_pct_viewed = averageViewPercentage from the upload day to today (refreshed every run; can be > 100 on loops)
// Missing scope (old token) -> says so and changes nothing.
const isoDay = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => isoDay(new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5));
async function report(tok, id, from, to) {
  const u = 'https://youtubeanalytics.googleapis.com/v2/reports?' + new URLSearchParams({ ids: 'channel==MINE', startDate: from, endDate: to,
    metrics: 'views,engagedViews,averageViewPercentage', filters: 'video==' + id });
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + tok } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = JSON.stringify(b.error && (b.error.message || b.error) || b).slice(0, 300);
    if (r.status === 403 || r.status === 401) throw Object.assign(new Error('Analytics ' + r.status + ': ' + msg), { scope: true });
    throw new Error('Analytics ' + r.status + ': ' + msg);
  }
  const h = (b.columnHeaders || []).map((c) => c.name);
  const row = (b.rows || [])[0] || [];
  const get = (n) => (h.indexOf(n) >= 0 ? Number(row[h.indexOf(n)]) || 0 : 0);
  return { views: get('views'), engaged: get('engagedViews'), avgPct: get('averageViewPercentage') };
}
async function stats(only) {
  const t = tracker();
  const today = isoDay(new Date());
  const rows = t.rows.filter((r) => /shorts\/([\w-]{11})/.test(r.youtube_url) && /^\d{4}-\d\d-\d\d$/.test(r.planned_day) && r.planned_day < today && (!only || r.slug === only));
  if (!rows.length) { console.log('stats: no uploaded Short to read'); return; }
  const tok = await accessToken();
  // the REAL upload day (planned_day can be the plan, not the upload: old Shorts were uploaded by hand later), as a
  // Pacific-time date because YouTube Analytics days are Pacific time
  const ids = rows.map((r) => /shorts\/([\w-]{11})/.exec(r.youtube_url)[1]);
  const pub = {};
  for (let i = 0; i < ids.length; i += 50) {
    const b = await api(tok, 'https://www.googleapis.com/youtube/v3/videos?part=snippet&id=' + ids.slice(i, i + 50).join(','));
    (b.items || []).forEach((x) => { pub[x.id] = new Date(x.snippet.publishedAt).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); });
  }
  let changed = 0;
  for (const r of rows) {
    const id = /shorts\/([\w-]{11})/.exec(r.youtube_url)[1];
    const day = pub[id];
    if (!day) { console.log('stats: ' + r.slug + ' ' + id + ' not found on YouTube - skipped'); continue; }
    try {
      const before = [r.views_48h, r.viewed_pct, r.avg_pct_viewed].join('|');
      if (!r.views_48h && addDays(day, 4) <= today) {
        const w = await report(tok, id, day, addDays(day, 1));
        r.views_48h = String(w.views);
        r.viewed_pct = w.views ? (w.engaged / w.views * 100).toFixed(1) : '';
      }
      const life = await report(tok, id, day, today);
      if (life.views) r.avg_pct_viewed = life.avgPct.toFixed(1);
      const after = [r.views_48h, r.viewed_pct, r.avg_pct_viewed].join('|');
      if (after !== before) changed++;
      console.log('stats: ' + r.slug + ' ' + id + ' views_48h=' + (r.views_48h || '-') + ' viewed_pct=' + (r.viewed_pct || '-') + ' avg_pct_viewed=' + (r.avg_pct_viewed || '-'));
    } catch (e) {
      if (e.scope) { console.log('stats: ' + e.message + '\nstats: the token has no yt-analytics.readonly yet - owner: add the scope + enable YouTube Analytics API, run  node gulf/tools/youtube.cjs auth  and update the YT_REFRESH_TOKEN secret. Nothing changed.'); return; }
      console.log('stats: ' + r.slug + ' - ' + e.message);
    }
  }
  saveTracker(t);
  console.log('stats: ' + changed + ' row(s) changed');
}

// one-time consent on this PC: loopback redirect, the code never leaves the machine
function auth() {
  const c = client();
  const srv = http.createServer();
  srv.listen(0, '127.0.0.1', () => {
    const redirect = 'http://127.0.0.1:' + srv.address().port + '/';
    const u = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: c.id, redirect_uri: redirect, response_type: 'code', scope: SCOPES, access_type: 'offline', prompt: 'consent' });
    console.log('A browser opens. Sign in, choose the GulfDues channel, tap Allow.\nIf it does not open, paste this link in Chrome:\n' + u);
    spawnSync('rundll32', ['url.dll,FileProtocolHandler', u]);
    srv.on('request', async (req, res) => {
      const code = new URL(req.url, redirect).searchParams.get('code');
      if (!code) { res.end('No code - close this tab and run auth again.'); return; }
      const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: c.id, client_secret: c.secret, redirect_uri: redirect, grant_type: 'authorization_code' }) });
      const b = await r.json();
      if (!b.refresh_token) { res.end('Google gave no refresh token - run auth again.'); console.log('FAILED: ' + (b.error || r.status)); srv.close(); return; }
      fs.mkdirSync(KEYS, { recursive: true });
      fs.writeFileSync(path.join(KEYS, 'youtube-token.json'), JSON.stringify({ refresh_token: b.refresh_token, saved: new Date().toISOString() }));
      res.end('Done. You can close this tab. GulfDues can now upload Shorts.');
      console.log('saved ' + path.join(KEYS, 'youtube-token.json') + ' (not printed)');
      srv.close();
    });
  });
}

// GitHub secrets from the key files, through stdin so nothing is printed or saved in the shell history
// No gh on this PC (2026-11-29) -> the owner runs it in his own window: each value goes to the CLIPBOARD (never on the
// screen), he pastes it on github.com > Settings > Secrets and variables > Actions > New repository secret, presses Enter.
async function secrets() {
  const c = client();
  const list = [['YT_CLIENT_ID', c.id], ['YT_CLIENT_SECRET', c.secret], ['YT_REFRESH_TOKEN', refreshToken()]];
  const gh = spawnSync('gh', ['--version']).status === 0;
  const rl = gh ? null : require('readline').createInterface({ input: process.stdin, output: process.stdout });
  if (!gh) console.log('Open: https://github.com/khang906633/alpha-retail-app-source/settings/secrets/actions/new  (Settings > Secrets and variables > Actions)');
  for (const [name, val] of list) {
    if (gh) {
      const r = spawnSync('gh', ['secret', 'set', name], { input: val, encoding: 'utf8', cwd: path.join(__dirname, '..', '..') });
      console.log(name + ': ' + (r.status === 0 ? 'set' : 'FAILED ' + (r.stderr || r.error || '').toString().slice(0, 200)));
      continue;
    }
    spawnSync('clip', { input: val });
    await new Promise((ok) => rl.question('\nName: ' + name + '\nThe value is COPIED - paste it (Ctrl+V) into "Secret", tap "Add secret", then press Enter here. ', ok));
  }
  if (rl) { spawnSync('clip', { input: ' ' }); rl.close(); console.log('\nAll 3 done. Clipboard cleared.'); }
}

(async () => {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'auth') return auth();
  if (cmd === 'secrets') return secrets();
  if (cmd === 'next') { console.log(next()); return; }
  if (cmd === 'left') { console.log(left()); return; }
  if (cmd === 'check') { const ch = await myChannel(await accessToken()); console.log(JSON.stringify(ch) + (ch.some((x) => x.id === CHANNEL) ? '  OK: GulfDues' : '  NOT GulfDues - run auth again and pick the GulfDues channel')); return; }
  if (cmd === 'embed') { await embed(); return; }
  if (cmd === 'intake') { intake(); return; }
  if (cmd === 'stats') { await stats(arg); return; }
  if (cmd === 'upload') { await upload(arg || next()); return; }
  console.log('usage: node gulf/tools/youtube.cjs auth|check|secrets|next|left|embed|intake|stats [slug]|upload [slug]');
})().catch((e) => { console.error('ERROR: ' + e.message); process.exit(1); });
