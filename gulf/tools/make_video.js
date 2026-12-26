// GulfDues short videos for TikTok / Instagram Reels / WhatsApp Status (2026-10-24) - ready to post, no editing:
// the owner has no time to edit, so every frame is drawn here (an HTML scene in headless Chrome, frame by frame) and
// joined into an MP4 (H.264, 720x1280, 24 fps, no sound - a sound can be picked in the app). Each video comes with a
// caption + hashtags file.
//   node gulf/tools/make_video.js            -> every video in gulf/videos/*.json -> gulf/videos/out/<slug>.mp4 + .txt
//   node gulf/tools/make_video.js uae-gratuity-5-years   -> only that one
// A video file (gulf/videos/<slug>.json): { "slug", "caption", "scenes": [ ... ] } with scenes of these kinds:
//   { "type": "hook", "text": "...", "sub": "...", "sec": 3 }
//   { "type": "number", "label": "...", "value": 17500, "prefix": "AED ", "note": "...", "sec": 4 }
//   { "type": "chart", "title": "...", "bars": [["1 year", 3500], ...], "unit": "AED", "sec": 5 }
//   { "type": "steps", "title": "...", "items": ["...", "..."], "sec": 5 }
//   { "type": "cta", "text": "...", "url": "gulfdues.com", "sec": 3 }
// Optional "look": "dark" (default, deep teal) or "bright" (gold background, dark text, first number much bigger) - the Shorts experiment E4
// (gulf/videos/EXPERIMENTS.md, 2026-12-16).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ffmpeg = require('ffmpeg-static');
// playwright: this PC uses the copy in qa/node_modules; GitHub (shorts-daily.yml) installs its own next to this file
let chromium;
try { ({ chromium } = require(path.join(__dirname, '..', '..', 'qa', 'node_modules', 'playwright'))); } catch (e) { ({ chromium } = require('playwright')); }
const logo = require(path.join(__dirname, '..', 'brand', 'logo'));

const W = 720, H = 1280, FPS = 24;
const DIR = path.join(__dirname, '..', 'videos');
const OUT = path.join(DIR, 'out');
// CHROME=auto (GitHub, shorts-daily.yml) -> playwright's own Chromium; on this PC the fixed Windows copy
const CHROME = process.env.CHROME || 'C:\\Users\\Mr.INFINITY\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe';

// the page: every scene is drawn by setTime(t) from the time alone, so each frame is exact (no real-time animation)
function page(v) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;font-family:"Segoe UI",Arial,sans-serif}
body{background:linear-gradient(160deg,#0b3d4f 0%,#082c39 70%,#061f29 100%);color:#fff}
.brand{position:absolute;top:44px;left:0;right:0;text-align:center;font-weight:800;font-size:30px;letter-spacing:.5px}
.brand b{display:inline-block;width:54px;height:54px;margin-right:12px;vertical-align:middle}.brand b svg{width:100%;height:100%}
.scene{position:absolute;inset:150px 56px 150px;display:flex;flex-direction:column;justify-content:center;opacity:0}
h1{font-size:62px;line-height:1.15;margin:0 0 26px}
.sub{font-size:36px;line-height:1.35;color:#cfe0e7}
.label{font-size:38px;color:#cfe0e7;margin-bottom:18px}
.num{font-size:96px;font-weight:900;color:#f2c14e;line-height:1;white-space:nowrap}
.note{font-size:32px;color:#cfe0e7;margin-top:30px;line-height:1.35}
.title{font-size:44px;font-weight:800;margin-bottom:34px;line-height:1.2}
.bar{display:flex;align-items:center;margin:16px 0;font-size:28px}
.bar span{width:150px;color:#cfe0e7}
.bar i{height:46px;border-radius:8px;background:#f2c14e;display:block}
.bar em{font-style:normal;font-weight:800;margin-left:14px;white-space:nowrap}
.step{display:flex;gap:20px;align-items:center;font-size:34px;margin:18px 0;line-height:1.3}
.step b{flex:none;width:58px;height:58px;border-radius:50%;background:#f2c14e;color:#0b3d4f;display:grid;place-items:center;font-size:30px}
.cta h1{text-align:center}.url{margin-top:30px;text-align:center;font-size:44px;font-weight:800;color:#0b3d4f;background:#f2c14e;border-radius:18px;padding:24px 10px}
.foot{position:absolute;bottom:56px;left:0;right:0;text-align:center;font-size:24px;color:#9fbac5}
body.bright{background:linear-gradient(160deg,#ffd76a 0%,#f2c14e 70%,#e5ad2e 100%);color:#082c39}
.bright .sub,.bright .label,.bright .note,.bright .bar span{color:#24414d}.bright .num{color:#082c39}.bright .foot{color:#3d5560}
.bright .hook h1{font-size:104px;line-height:1.05}.bright .bar i{background:#0b3d4f}.bright .step b{background:#0b3d4f;color:#f2c14e}.bright .url{background:#0b3d4f;color:#f2c14e}
</style></head><body class="${v.look === 'bright' ? 'bright' : 'dark'}"><div class="brand"><b>${logo.mark()}</b>GulfDues</div><div id="stage"></div><div class="foot">Estimate under the published law. Not legal advice.</div>
<script>
var V=${JSON.stringify(v)};
var fmt=function(n){return Math.round(n).toLocaleString('en-US');};
var ease=function(p){p=Math.max(0,Math.min(1,p));return 1-Math.pow(1-p,3);};
var stage=document.getElementById('stage'),els=[];
V.scenes.forEach(function(s){var d=document.createElement('div');d.className='scene '+s.type;var h='';
 if(s.type==='hook')h='<h1>'+s.text+'</h1>'+(s.sub?'<div class="sub">'+s.sub+'</div>':'');
 if(s.type==='number')h='<div class="label">'+s.label+'</div><div class="num"></div>'+(s.note?'<div class="note">'+s.note+'</div>':'');
 if(s.type==='chart')h='<div class="title">'+s.title+'</div>'+s.bars.map(function(b){return '<div class="bar"><span>'+b[0]+'</span><i></i><em></em></div>';}).join('');
 if(s.type==='steps')h='<div class="title">'+s.title+'</div>'+s.items.map(function(x,i){return '<div class="step"><b>'+(i+1)+'</b><div>'+x+'</div></div>';}).join('');
 if(s.type==='cta')h='<h1>'+s.text+'</h1><div class="url">'+s.url+'</div>';
 d.innerHTML=h;stage.appendChild(d);els.push(d);});
window.total=V.scenes.reduce(function(a,s){return a+s.sec;},0);
window.setTime=function(t){var start=0;V.scenes.forEach(function(s,i){var d=els[i],lt=t-start,on=lt>=0&&lt<s.sec;
 var fade=on?Math.min(1,lt/0.35,(s.sec-lt)/0.35):0;d.style.opacity=fade;d.style.transform='translateY('+(on?(1-ease(lt/0.5))*40:0)+'px)';
 if(on){var p=ease((lt-0.3)/(s.sec*0.55));
  if(s.type==='number')d.querySelector('.num').textContent=(s.prefix||'')+fmt(s.value*p);
  if(s.type==='chart'){var max=Math.max.apply(null,s.bars.map(function(b){return b[1];}))||1;d.querySelectorAll('.bar').forEach(function(r,k){var q=ease((lt-0.3-k*0.25)/1.2);r.querySelector('i').style.width=(330*s.bars[k][1]/max*q+4)+'px';r.querySelector('em').textContent=q>0.05?(s.unit?s.unit+' ':'')+fmt(s.bars[k][1]*q):'';});}
  if(s.type==='steps')d.querySelectorAll('.step').forEach(function(r,k){var q=ease((lt-0.3-k*0.45)/0.5);r.style.opacity=q;r.style.transform='translateX('+(1-q)*-30+'px)';});}
 start+=s.sec;});};
</script></body></html>`;
}

// Voiceover (2026-10-25: the owner chose Kokoro's "am_adam"): a scene with "say" gets that sentence spoken, and the
// scene lasts at least as long as its voice. Kokoro runs locally (G:\dev-tools\kokoro-models\say.py, Apache-2.0).
// On GitHub: KOKORO_PY=python3, KOKORO_SAY=gulf/tools/say.py (model files from KOKORO_MODEL / KOKORO_VOICES)
const KOKORO_PY = process.env.KOKORO_PY || 'G:\\dev-tools\\tts-venv\\Scripts\\python.exe';
const KOKORO_SAY = process.env.KOKORO_SAY || 'G:\\dev-tools\\kokoro-models\\say.py';
function speak(text, wav, voice) {
  const r = require('child_process').spawnSync(KOKORO_PY, [KOKORO_SAY, text, wav, voice || 'am_adam', '1.0'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('voice failed: ' + (r.stderr || '').slice(-300));
  return parseFloat(r.stdout.trim().split(/\s+/).pop());
}
function run(args) {
  const r = require('child_process').spawnSync(ffmpeg, args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('ffmpeg: ' + (r.stderr || '').slice(-400));
}

async function make(browser, file) {
  const v = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.mkdirSync(OUT, { recursive: true });
  // the voice first: it decides how long each scene is
  const voiced = [];
  let at = 0;
  v.scenes.forEach((s, i) => {
    if (s.say) {
      const wav = path.join(OUT, v.slug + '_' + i + '.wav');
      const d = speak(s.say, wav, v.voice);
      s.sec = Math.max(s.sec || 0, Math.round((d + 0.6) * 10) / 10);
      voiced.push({ wav, at: at + 0.25 });
    }
    at += s.sec;
  });
  const p = await browser.newPage({ viewport: { width: W, height: H } });
  await p.setContent(page(v), { waitUntil: 'load' });
  const total = await p.evaluate(() => window.total);
  const frames = Math.round(total * FPS);
  const mp4 = path.join(OUT, v.slug + '.mp4');
  const silent = voiced.length ? path.join(OUT, v.slug + '_silent.mp4') : mp4;
  const ff = spawn(ffmpeg, ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'medium', '-crf', '20', '-movflags', '+faststart', silent], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = ''; ff.stderr.on('data', (d) => { err += d; });
  const done = new Promise((ok, no) => ff.on('close', (c) => (c === 0 ? ok() : no(new Error('ffmpeg failed: ' + err.slice(-400))))));
  for (let i = 0; i < frames; i++) {
    await p.evaluate((t) => window.setTime(t), i / FPS);
    const png = await p.screenshot({ type: 'png' });
    if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await done;
  await p.close();
  if (voiced.length) {
    // each sentence placed at its scene's start, mixed into one track as long as the video, then joined (AAC)
    const ins = [], graph = [];
    voiced.forEach((x, i) => { ins.push('-i', x.wav); const ms = Math.round(x.at * 1000); graph.push('[' + (i + 1) + ':a]adelay=' + ms + '|' + ms + '[a' + i + ']'); });
    graph.push(voiced.map((x, i) => '[a' + i + ']').join('') + 'amix=inputs=' + voiced.length + ':normalize=0,apad=whole_dur=' + total + '[aout]');
    run(['-y', '-i', silent].concat(ins, ['-filter_complex', graph.join(';'), '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-t', String(total), '-movflags', '+faststart', mp4]));
    fs.rmSync(silent, { force: true });
    voiced.forEach((x) => fs.rmSync(x.wav, { force: true }));
  }
  fs.writeFileSync(path.join(OUT, v.slug + '.txt'), (v.title ? 'TITLE: ' + v.title + '\n\nDESCRIPTION:\n' : '') + v.caption + '\n');
  return { slug: v.slug, seconds: total, mb: (fs.statSync(mp4).size / 1048576).toFixed(1) };
}

(async () => {
  const only = process.argv[2];
  const files = fs.readdirSync(DIR).filter((f) => /\.json$/.test(f) && (!only || f === only + '.json')).map((f) => path.join(DIR, f));
  const browser = await chromium.launch({ executablePath: CHROME === 'auto' ? undefined : CHROME, headless: true, args: ['--disable-gpu'] });
  for (const f of files) console.log(await make(browser, f));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
