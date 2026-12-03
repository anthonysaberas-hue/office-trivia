/* Opens the app over file:// in headless Edge and checks what only matters outside a web server:
   the scripts load, autosave works, and the host → display window link carries state. */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const root = path.resolve(__dirname, '..');
const fileUrl = (f) => 'file:///' + path.join(root, f).replace(/\\/g, '/');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-smoke-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function listTargets() {
  for (let i = 0; i < 50; i++) {
    try { return await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch { await sleep(200); }
  }
  throw new Error('Edge did not open its debugging port');
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  let id = 0;
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
  return new Promise((resolve, reject) => {
    ws.onerror = reject;
    ws.onopen = () => resolve({
      evaluate(expression) {
        return new Promise((r) => {
          const n = ++id;
          pending.set(n, r);
          ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
        }).then((d) => {
          const ex = d.result.exceptionDetails;
          if (ex) throw new Error((ex.exception && ex.exception.description) || ex.text);
          return d.result.result.value;
        });
      },
      close() { ws.close(); },
    });
  });
}

async function main() {
  const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-popup-blocking', fileUrl('index.html')], { stdio: 'ignore' });
  const results = [];
  const check = (name, ok, detail) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
  try {
    await sleep(1500);
    const hostTarget = (await listTargets()).find((t) => t.type === 'page' && t.url.endsWith('index.html'));
    const host = await connect(hostTarget.webSocketDebuggerUrl);
    for (let i = 0; i < 50 && !(await host.evaluate(`!!window.__trivia`)); i++) await sleep(200);
    check('host scripts loaded', await host.evaluate('!!(window.TriviaGame && window.TriviaQuestions && window.TriviaView && window.XLSX && window.__trivia)'));
    await host.evaluate(`(() => {
      const rows = [];
      for (const l of ['Easy', 'Medium', 'Hard']) for (let i = 1; i <= 3; i++) rows.push({ Category: 'Geo', Level: l, Question: 'Geo ' + l + ' ' + i + '?', Answer: 'A' + i });
      window.__trivia.startGame(['Smoke Red', 'Smoke Blue'], TriviaQuestions.parseRows(rows));
      window.__trivia.openDisplay();
    })()`);
    await sleep(1500);
    check('game autosaved to localStorage', await host.evaluate(`localStorage.getItem('office-trivia-save-v1') !== null`));
    const displayTarget = (await listTargets()).find((t) => t.type === 'page' && t.url.endsWith('display.html'));
    check('display window opened', !!displayTarget);
    if (displayTarget) {
      const display = await connect(displayTarget.webSocketDebuggerUrl);
      const text = await display.evaluate(`document.getElementById('stage').textContent`);
      check('display shows the game', text.includes('Smoke Red'), text.slice(0, 60));
      await host.evaluate(`window.__trivia.dispatch({ type: 'BEGIN' })`);
      await sleep(500);
      check('display follows host actions', (await display.evaluate(`document.querySelectorAll('#stage .card').length`)) === 1);
      display.close();
    }
    host.close();
  } finally {
    spawnSync('taskkill', ['/pid', String(edge.pid), '/T', '/F']);
  }
  if (results.includes(false)) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
