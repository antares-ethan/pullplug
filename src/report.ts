import type { Report } from './scan.js';

export function render(report: Report) {
  const data = JSON.stringify(report).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Pullplug · Outage report</title>
<style>
*{box-sizing:border-box}body{background:#101316;color:#f4f5f5;margin:auto;width:min(1240px,92%);font:15px/1.5 system-ui,sans-serif;--gold:#ffbf54;--line:#34393e;--muted:#a7b0b9}
header,.bar,.brand,nav,.line{display:flex;align-items:center;gap:12px}header,.bar,.line{justify-content:space-between}
header{padding:21px 0;border-bottom:1px solid var(--line)}.brand{font-size:23px;font-weight:740;letter-spacing:-1px}svg{color:var(--gold)}
code,small,.tag,footer{font:13px/1.5 ui-monospace,Consolas,monospace;color:var(--muted);overflow-wrap:anywhere}
small,.tag{font-size:11px;text-transform:uppercase;letter-spacing:1.4px;font-weight:bold}.tag{color:var(--gold)}
main{display:grid;grid-template-columns:minmax(275px,29%) 1fr;gap:4%;padding:34px 0}
section,aside{min-width:0}h1{font-size:clamp(28px,3vw,42px);line-height:1.12;letter-spacing:-.045em;margin:10px 0}
#rows{display:grid;gap:10px;margin:26px 0}
button{font:inherit;color:inherit;background:transparent;border:1px solid transparent;border-radius:8px;cursor:pointer;transition:background .15s,transform .15s}
button:hover{background:#24292d}button:active{transform:translateY(1px)}
#rows button{padding:16px;text-align:left;border-color:var(--line);min-width:0;overflow-wrap:anywhere}
#rows button[aria-pressed=true]{background:#202327;border-color:var(--gold)}
strong{font-size:18px;letter-spacing:-.4px}b{color:var(--tone);display:block;font-size:14px;margin-top:8px}
b:before{content:'';display:inline-block;width:8px;height:8px;margin-right:8px;border-radius:50%;background:currentColor}
.blocked{--tone:#ff8978}.visual{--tone:var(--gold)}.unchanged{--tone:#68d9b3}
.bar{margin-bottom:16px;flex-wrap:wrap}nav{border:1px solid var(--line);border-radius:8px;gap:2px;padding:3px}
nav button{padding:7px 13px;border-radius:5px;font-size:14px;color:var(--muted)}
nav [aria-pressed=true]{background:#373c41;color:white}
#stage{position:relative;aspect-ratio:1.6;overflow:hidden;border-radius:9px;isolation:isolate;background:#1c2024}
img,input,#divider{position:absolute;inset:0;width:100%;height:100%;margin:0}#before{clip-path:inset(0 calc(100% - var(--x)) 0 0)}
#divider{left:var(--x);width:3px;background:var(--gold);box-shadow:0 0 5px #0006}
#divider:before{content:"‹ ›";display:grid;place-items:center;position:absolute;top:50%;width:42px;height:42px;transform:translate(-50%,-50%);background:var(--gold);color:#15191c;border-radius:50%;font:bold 21px Arial}
input{opacity:0;cursor:ew-resize}#stage:focus-within{outline:2px solid var(--gold);outline-offset:4px}
#evidence{display:flex;flex-wrap:wrap;gap:14px 36px;margin:20px 0}#evidence span{display:block;margin-top:3px;font-weight:620}
p{color:var(--muted);font-size:14px;max-width:58ch;overflow-wrap:anywhere}
footer{border-top:1px solid var(--line);padding:18px 0 28px}a{color:var(--gold)}
@media(max-width:800px){main{display:block;padding:20px 0}#rows{margin:14px 0;gap:6px}#rows button{padding:10px 12px}#rows button code{display:none}#rows button b{margin-top:2px}nav button{min-height:44px;padding:6px 9px}.bar{margin-top:20px}header{flex-wrap:wrap;padding:12px 0}header code{font-size:11px}#evidence{gap:10px 20px}strong{font-size:16px}}
</style></head><body>
<header><div class="brand"><svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M14 7l5-5m1 11 5-5M10 6l12 12m-2-2-4 4a6 6 0 0 1-8-9l4-3M7 20l-5 5"/></svg>Pullplug</div><code id="site"></code></header>
<main><aside><small class="tag" id="mode"></small><h1>Outage report</h1><code id="summary"></code>
<div id="rows"></div><p id="note"></p></aside>
<section><div class="bar"><strong id="title"></strong>
<nav aria-label="Screenshot view"><button id="base">Baseline</button><button id="split">Compare</button><button id="fault">Outage</button></nav></div>
<div id="stage"><img id="after" alt="Selected capture"><img id="before" alt="Baseline"><div id="divider"></div>
<input type="range" id="slider" aria-label="Baseline on left, selected capture on right" min="0" max="100"></div>
<div id="evidence" aria-live="polite"></div><code id="detail"></code></section></main>
<footer>Trial only · No clicks issued · Screenshots may contain sensitive content · <a href="report.json">View JSON</a></footer>
<script>
const report = ${data};
const el = id => document.getElementById(id);
const put = (id, content) => el(id).textContent = content;
const { baseline, repeat, scenarios } = report;
const labels = { blocked:'Control blocked', visual:'Visual change', unchanged:'No change detected', missed:'No interception', inconclusive:'Inconclusive' };
put('site',baseline.origin);
put('mode',report.demo ? 'Offline demo' : 'Local run');
put('summary',scenarios.length+' of '+report.discovered+' origins tested');
put('note', scenarios.length ?
  'Two baselines · '+report.noisePercent+'% unstable pixels excluded. Visual threshold '+report.visualThreshold+'%.' :
  report.status === 'baseline-failed' ? 'Baseline failed. Check the selector, readiness and redirects before testing outages.' :
  'No eligible cross-origin responses in the first load. Check the page or increase --settle.');
el('before').src = baseline.file;
const slider = el('slider');
function position(value) {
  el('stage').style.setProperty('--x',value+'%');
}
function view(id) {
  for (const button of document.querySelectorAll('nav button')) button.setAttribute('aria-pressed',button.id===id);
  slider.hidden = el('divider').hidden = id !== 'split';
  slider.value = 50;
  position(id==='base'?100:id==='fault'?0:50);
}
slider.oninput = () => position(slider.value);
for(const button of document.querySelectorAll('nav button')) button.onclick = () => view(button.id);
function add(parent,tag,value) {
  const child = document.createElement(tag);
  child.textContent = value;
  parent.append(child);
  return child;
}
function select(row, button) {
  for(const item of el('rows').children) item.setAttribute('aria-pressed',item===button);
  const proof = row ? row.evidence : repeat;
  put('title',row ? labels[row.outcome] : 'Baseline check');
  el('after').src = proof?.file || baseline.file;
  el('fault').textContent = row ? 'Outage' : 'Repeat';
  el('split').hidden = el('fault').hidden = !proof;
  view(proof?'fault':'base');
  el('evidence').replaceChildren();
  function fact(key,value) {
    const field = add(el('evidence'),'div','');
    add(field,'small',key);
    add(field,'span',value);
  }
  fact('Trial',baseline.check+' → '+(proof?.check ?? 'unknown'));
  if(row) {
    fact('Intercepted',proof?.hits ?? 'unknown');
    fact('Pixels changed',row.changedPercent == null ? 'unknown' : row.changedPercent.toFixed(3)+'%');
  }
  if(proof?.suppressed) fact('Other methods denied',proof.suppressed);
  put('detail',row ? [row.origin,row.types.join(', '),row.reason].filter(Boolean).join(' · ') : repeat.origin);
}
for(const row of scenarios) {
  const button = add(el('rows'),'button','');
  button.className = row.outcome;
  add(button,'strong',row.name);
  if(report.demo) add(add(button,'div',''),'code',row.origin);
  add(button,'b',labels[row.outcome]);
  button.onclick = () => select(row,button);
}
select(scenarios[0],el('rows').firstChild);
</script></body></html>`;
}
