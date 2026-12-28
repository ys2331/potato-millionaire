/* 推荐卡验收
 * A 默认：自动弹 → 8 秒自动收起（绝不代买）→ 冷却再弹 → 手动点卡才买
 * B 可选：设置里开「自动购买」→ 3 秒倒数自动买 → 间隔再推 → ✕ 跳过 → 关掉回到自动收起
 * 注意：开关在模块加载时读取，改 localStorage 后必须 Page.reload。
 */
const http = require('http'), fs = require('fs');
const OUT = 'C:/Users/71918/WorkBuddy/2026-12-28-18-15-42/';
const get = p => new Promise(r => http.get({ host: '127.0.0.1', port: 9222, path: p }, x => { let s = ''; x.on('data', d => s += d); x.on('end', () => r(JSON.parse(s))); }));
(async () => {
  const t = (await get('/json')).find(x => x.type === 'page' && x.url.includes('index.html'));
  const ws = new WebSocket(t.webSocketDebuggerUrl); let id = 0; const p = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  const send = (method, params) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(OUT + n + '.png', Buffer.from(s.result.data, 'base64')); };
  const card = () => ev(`(()=>{const c=document.getElementById('recCard');return {on:c.classList.contains('on'),name:document.getElementById('recName').textContent,
    foot:document.getElementById('recFoot').textContent,bar:document.getElementById('recBar').style.width,
    coins:Math.round(__core.state.coins),err:(window.__errs||[]).join('|')||'none'};})()`);
  const reload = async (prep) => { await ev(prep); await send('Page.reload'); await wait(2300); };

  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?fresh=1&go=1&noguide=1&nooffline=1' });
  await wait(1400);
  await reload(`localStorage.setItem('potato-rec','on');localStorage.removeItem('potato-rec-auto')`);
  console.log('A1 默认（无 potato-rec-auto 键）开局', await card());

  await ev(`__core.addCoins(80)`); await wait(350);
  console.log('A2 默认自动弹', await card());
  await shot('v7-rec-default');

  await wait(3600);
  console.log('A3 过了 3.2 秒也没替玩家买', await ev(`(()=>({peelRange:__core.state.upgrades.peelRange,
    coins:Math.round(__core.state.coins),on:document.getElementById('recCard').classList.contains('on'),
    autoToasts:[...document.querySelectorAll('.toast')].filter(x=>x.textContent.includes('自动购买')).length}))()`));
  await wait(4700);
  console.log('A4 8 秒自动收起（未点击）', await ev(`({on:document.getElementById('recCard').classList.contains('on'),peelRange:__core.state.upgrades.peelRange,coins:Math.round(__core.state.coins)})`));
  await wait(12400);
  console.log('A5 冷却后自动再弹', await card());
  console.log('A6 手动点卡才买', await ev(`(()=>{const b=__core.state.coins;document.getElementById('recBuy').click();
    return {spent:b>__core.state.coins,peelRange:__core.state.upgrades.peelRange,on:document.getElementById('recCard').classList.contains('on')};})()`));

  // 显式开启自动购买
  await reload(`localStorage.setItem('potato-rec','on');localStorage.setItem('potato-rec-auto','on')`);
  console.log('B1 开启后开局无卡', await card());
  await ev(`__core.addCoins(80)`); await wait(320);
  console.log('B2 自动弹 + 倒数', await card());
  await shot('v6-rec-auto');

  await wait(3400);
  console.log('B3 倒数到点自动购买', await ev(`(()=>({peelRange:__core.state.upgrades.peelRange,coins:Math.round(__core.state.coins),
    on:document.getElementById('recCard').classList.contains('on'),toast:[...document.querySelectorAll('.toast')].map(x=>x.textContent)}))()`));

  // 买完有 2.6s 间隔，之后再倒数 3.2s
  await ev(`__core.addCoins(120)`); await wait(6400);
  console.log('B4 下一件自动弹并自动买', await ev(`(()=>({knife:__core.state.unlocks.knife1,knifeLv:__core.state.knifeLevel,
    coins:Math.round(__core.state.coins),on:document.getElementById('recCard').classList.contains('on')}))()`));

  // 设置里关掉自动购买 → 8 秒自动收起 → 冷却后仍自动再弹
  await ev(`document.getElementById('btnSet').click();[...document.querySelectorAll('[data-s]')].find(x=>x.dataset.s==='recAuto').click();document.querySelector('[data-m="close"]').click();`);
  await wait(900); await ev(`__core.addCoins(900)`); await wait(700);
  console.log('B5 关自动购买 · 展示卡', await card());
  await shot('v6-rec-manual');
  await wait(7900);
  console.log('B6 8 秒自动收起', await ev(`({on:document.getElementById('recCard').classList.contains('on'),stored:localStorage.getItem('potato-rec-auto')})`));
  await wait(12400);
  console.log('B7 冷却后自动再弹', await card());
  await ev(`document.getElementById('recClose').click()`); await wait(1200);
  console.log('B8 ✕ 跳过后不再弹本件', await card());

  console.log('B9 设置开关', await ev(`(()=>{document.getElementById('btnSet').click();
    const b=[...document.querySelectorAll('[data-s]')].find(x=>x.dataset.s==='recAuto');
    const before=b.textContent;b.click();const after=b.textContent;const v=localStorage.getItem('potato-rec-auto');
    const info=[...document.querySelectorAll('.brk b')].map(x=>x.textContent).find(x=>x.includes('不代买'));
    document.querySelector('[data-m="close"]').click();return {before,after,stored:v,info};})()`));
  console.log('B10 运行时错误', await ev(`(window.__errs||[]).join('|')||'none'`));
  ws.close();
})();
