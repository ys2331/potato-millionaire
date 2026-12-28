const http = require('http'), fs = require('fs'), cp = require('child_process');
const get = p => new Promise(r => http.get({ host: '127.0.0.1', port: 9222, path: p }, x => { let s = ''; x.on('data', d => s += d); x.on('end', () => r(JSON.parse(s))); }));
(async () => {
  const t = (await get('/json')).find(x => x.type === 'page' && x.url.includes('index.html'));
  const ws = new WebSocket(t.webSocketDebuggerUrl); let id = 0; const p = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  const send = (method, params) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?fresh=1' }); await wait(2000);
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/Users/71918/WorkBuddy/2026-12-28-18-15-42/final-splash.png', Buffer.from(s.result.data, 'base64'));
  console.log('splash display:', await ev("document.getElementById('splash').style.display"));
  console.log('errors:', await ev("(window.__errs||[]).join('|')||'none'"));
  ws.close();
})();
