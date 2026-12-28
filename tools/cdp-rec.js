/* 推荐卡验收：自动弹 → 倒数 → 自动购买 → 自动收起 → 冷却后再弹 → 设置开关 */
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

  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?fresh=1&go=1&noguide=1&nooffline=1' });
  await wait(1400);
  // 开关在模块加载时读取，设完必须 reload 才生效
  await ev(`localStorage.setItem('potato-rec','on');localStorage.setItem('potato-rec-auto','on')`);
  await send('Page.reload'); await wait(2300);
  console.log('1 开局无卡', await card());

  await ev(`__core.addCoins(80)`); await wait(320);
  console.log('2 攒到 80 · 自动弹（未做任何点击）', await card());
  await shot('v6-rec-auto');

  await wait(3400);
  console.log('3 倒数到点自动购买', await ev(`(()=>({peelRange:__core.state.upgrades.peelRange,coins:Math.round(__core.state.coins),
    on:document.getElementById('recCard').classList.contains('on'),toast:[...document.querySelectorAll('.toast')].map(x=>x.textContent)}))()`));

  // 买完有 2.6s 间隔，之后再倒数 3.2s
  await ev(`__core.addCoins(120)`); await wait(6400);
  console.log('4 下一件自动弹并自动买', await ev(`(()=>({knife:__core.state.unlocks.knife1,knifeLv:__core.state.knifeLevel,
    coins:Math.round(__core.state.coins),on:document.getElementById('recCard').classList.contains('on')}))()`));

  // 关自动购买 → 8 秒无人管自动收起 → 12 秒冷却后仍会自动再弹
  await ev(`document.getElementById('btnSet').click();[...document.querySelectorAll('[data-s]')].find(x=>x.dataset.s==='recAuto').click();document.querySelector('[data-m="close"]').click();`);
  await wait(900); await ev(`__core.addCoins(900)`); await wait(700);
  console.log('5 自动购买关 · 展示卡', await card());
  await shot('v6-rec-manual');
  await wait(7900);
  console.log('6 8 秒自动收起（未点击）', await ev(`({on:document.getElementById('recCard').classList.contains('on'),stored:localStorage.getItem('potato-rec-auto')})`));
  await wait(12400);
  console.log('7 冷却后自动再弹（未点击）', await card());

  // ✕ 跳过本件，60 秒内不弹
  await ev(`document.getElementById('recClose').click()`); await wait(1200);
  console.log('8 ✕ 跳过后不再弹本件', await card());

  // reload 清掉 skip，恢复自动购买，手动点卡仍可在倒数窗口内立即买
  await ev(`localStorage.setItem('potato-rec-auto','on')`);
  await send('Page.reload'); await wait(2300);
  await ev(`__core.addCoins(80)`); await wait(350);
  console.log('9 恢复后自动弹', await card());
  console.log('10 手动点卡立即买', await ev(`(()=>{const before=__core.state.coins;document.getElementById('recBuy').click();
    return {spent:before>__core.state.coins,on:document.getElementById('recCard').classList.contains('on')};})()`));

  console.log('11 设置开关', await ev(`(()=>{document.getElementById('btnSet').click();
    const b=[...document.querySelectorAll('[data-s]')].find(x=>x.dataset.s==='recAuto');
    const before=b.textContent;b.click();const after=b.textContent;const v=localStorage.getItem('potato-rec-auto');
    document.querySelector('[data-m="close"]').click();return {before,after,stored:v};})()`));
  console.log('12 运行时错误', await ev(`(window.__errs||[]).join('|')||'none'`));
  ws.close();
})();
