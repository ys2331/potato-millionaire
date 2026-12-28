/* ============================================================
 * game.js — UI 编排 / 主循环 / 弹窗 / 引导 / 导演模式
 * ============================================================ */
(function () {
  'use strict';
  const C = window.PotatoCore, A = window.PotatoAudio, R = window.PotatoRenderer;
  const fmt = C.fmt, clamp = C.clamp;
  const $ = id => document.getElementById(id);
  const W = 720, H = 1560;

  let core, rend, started = false, drawerType = null, modalEl = null, guideIdx = 0;
  let displayCoins = 0, lastSave = 0, lastUi = 0, commentTimer = 0, hintTimer = 0;
  let tutorialActive = false;

  /* ---------- 缩放 ---------- */
  function fit() {
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
    $('stage').style.transform = 'scale(' + s + ')';
  }
  window.addEventListener('resize', fit); fit();

  /* ---------- 通用 ---------- */
  function toast(msg, gold) {
    const box = $('toasts');
    while (box.children.length >= 3) box.removeChild(box.firstChild); // 同类限流，最多 3 条不糊屏
    const d = document.createElement('div'); d.className = 'toast' + (gold ? ' gold' : ''); d.textContent = msg;
    box.appendChild(d);
    setTimeout(() => { d.style.transition = 'opacity .35s,transform .35s'; d.style.opacity = '0'; d.style.transform = 'translateY(-16px)'; setTimeout(() => d.remove(), 380); }, 2400);
  }
  function hint(msg) { const e = $('sceneHint'); e.textContent = msg; e.classList.add('show'); clearTimeout(hintTimer); hintTimer = setTimeout(() => e.classList.remove('show'), 1900); }
  function closeHudMenu() { $('hudMenu').classList.remove('on'); }
  function rectOf(el) { const r = el.getBoundingClientRect(), st = $('stage').getBoundingClientRect();
    const s = st.width / W; return { x: (r.left - st.left) / s, y: (r.top - st.top) / s, w: r.width / s, h: r.height / s }; }

  /* ---------- 弹窗 ---------- */
  function modal(inner, opts) {
    closeModal(); closeHudMenu();
    $('toasts').innerHTML = '';            // 弹屏时清掉飘着的 toast，结算/庆祝界面不被引流
    $('tutorial').style.display = 'none';   // 引导卡不压在弹屏上
    const m = document.createElement('div'); m.className = 'modal';
    const card = document.createElement('div'); card.className = 'mcard glass';
    card.innerHTML = inner;
    const conf = document.createElement('div'); conf.id = 'confetti'; card.appendChild(conf);
    m.appendChild(card); $('modalRoot').appendChild(m);
    modalEl = m;
    if (opts && opts.onClose) { m.addEventListener('click', e => { if (e.target === m && !(opts.noMask)) { closeModal(); opts.onClose(); } }); }
    return card;
  }
  function closeModal() { if (modalEl) { modalEl.remove(); modalEl = null; } $('tutorial').style.display = ''; }
  function confetti(card, n) {
    const box = card.querySelector('#confetti'); if (!box) return;
    for (let i = 0; i < (n || 26); i++) {
      const p = document.createElement('i');
      const sz = 10 + Math.random() * 12;
      p.style.cssText = 'position:absolute;left:' + (Math.random() * 100) + '%;top:-30px;width:' + sz + 'px;height:' + (sz * 1.5) + 'px;' +
        'background:' + ['#FF6B9D', '#FFC24A', '#FFF0B0', '#4FC08D', '#FF9DC4'][i % 5] + ';border-radius:3px;' +
        'animation:fall ' + (1.8 + Math.random() * 1.6) + 's linear ' + (Math.random() * .9) + 's forwards;transform:rotate(' + (Math.random() * 360) + 'deg)';
      box.appendChild(p);
    }
    if (!document.getElementById('cfkey')) {
      const st = document.createElement('style'); st.id = 'cfkey';
      st.textContent = '@keyframes fall{to{transform:translateY(1500px) rotate(720deg);opacity:.15}}'; document.head.appendChild(st);
    }
  }

  /* ---------- 顶栏 ---------- */
  function updateTop() {
    const s = core.state;
    displayCoins += (s.coins - displayCoins) * .22;
    if (Math.abs(s.coins - displayCoins) < 1) displayCoins = s.coins;
    $('coins').textContent = fmt(Math.max(0, displayCoins));
    for (const st of ['peel', 'chop', 'cook']) {
      const cap = core.stockCap(st);
      $('n-' + st).textContent = s.stock[st];
      $('cap-' + st).textContent = '/' + cap;
      $('chip-' + st).classList.toggle('full', s.stock[st] >= cap);
    }
    const g = core.goal;
    $('goalTitle').textContent = g.cur.title;
    $('goalFill').style.width = (clamp(g.pct, 0, 1) * 100).toFixed(1) + '%';
    $('repTag').textContent = '口碑 ' + Math.round(s.reputation);
    $('coldTag').style.display = s.reputation < 20 ? 'block' : 'none';
    $('dailyTag').textContent = core.special.name;
    $('achCount').textContent = core.achievementCount() + ' / ' + C.ACHIEVEMENTS.length;
    const adOk = core.adAvailable();
    $('btnAd').style.display = core.mode.noAd ? 'none' : 'flex'; // 与时令同栏常驻，不再藏进折叠菜单
    $('btnAd').classList.toggle('ready', adOk);
    $('hudBadge').textContent = core.adLeft();
    $('hudBadge').style.display = core.mode.noAd ? 'none' : 'flex'; // 角标跟着广告常驻显示剩余次数
    let adTip;
    if (s.playSec < C.AD.unlockAfterSec) adTip = Math.max(1, Math.ceil((C.AD.unlockAfterSec - s.playSec) / 60)) + ' 分钟后开放';
    else if (core.adLeft() <= 0) adTip = '今日已看完 · 明天再来';
    else if (!adOk) adTip = '冷却中 · 稍后可看';
    else adTip = '点一下，领 120 秒增益';
    $('adLeft').textContent = adTip;
    $('soundState').textContent = A.enabled ? '开' : '关';
    // 可买提示圆点
    const nu = core.nextUnlock();
    $('btnUpgrade').classList.toggle('alert', !!(nu && s.coins >= core.unlockCost(nu)) || !!(core.nextTier && s.coins >= core.shopCost()));
    $('btnHire').classList.toggle('alert', !!(core.hireUnlocked() && C.HELPERS.some(h => core.stageUsable(h.stage) && s.coins >= core.helperHireCost(h.id))));
    refreshDrawerButtons();
    checkRecommend();
  }

  /** 只更新按钮可买状态，绝不重建 DOM —— 保证抽屉拖动滚动不被打断 */
  function refreshDrawerButtons() {
    if (!drawerType) return;
    const s = core.state;
    $('dBody').querySelectorAll('[data-act]').forEach(b => {
      const [k, id] = b.dataset.act.split(':');
      if (['unlock', 'up', 'hire', 'hlv'].indexOf(k) < 0) return;
      let cost = Infinity;
      if (k === 'unlock') cost = core.unlockCost(id);
      else if (k === 'up') cost = core.upgradeCost(id);
      else if (k === 'hire') cost = core.helperHireCost(id);
      else if (k === 'hlv') cost = core.helperUpgradeCost(id);
      const extraFull = (k === 'hire' && s.helpers[id] >= C.HELPER_MAX_COUNT) ||
        (k === 'hlv' && (s.helpers[id] <= 0 || s.helperLevels[id] >= C.HELPER_MAX_LEVEL));
      b.disabled = s.coins < cost || extraFull;
    });
  }

  /* ---------- 抽屉 ---------- */
  function openDrawer(type) {
    closeHudMenu();
    drawerType = type;
    // 开关先停旧 tween：用 class 直接切换并强制 reflow
    $('drawer').classList.remove('on'); void $('drawer').offsetWidth;
    $('drawer').classList.add('on'); $('drawerMask').classList.add('on');
    document.body.classList.add('drawer-open');
    $('dTitle').textContent = type === 'upgrade' ? '升级' : type === 'hire' ? '招人' : '成就';
    renderDrawer();
    A.sfx('tick');
  }
  function closeDrawer() {
    $('drawer').classList.remove('on'); $('drawerMask').classList.remove('on');
    document.body.classList.remove('drawer-open'); drawerType = null;
  }
  function row(ico, name, desc, btnHtml, sub) {
    return '<div class="row"><div class="ico"><img src="' + icoPath(ico) + '"></div>' +
      '<div class="mid"><div class="nm">' + name + '</div><div class="ds">' + desc + '</div></div>' +
      '<div class="act">' + btnHtml + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div></div>';
  }
  function icoPath(n) { return R.FILES[n] || ('assets/sprites/' + n + '.png'); }
  function btn(label, act, dis) { return '<button class="btn press" data-act="' + act + '"' + (dis ? ' disabled' : '') + '>' + label + '</button>'; }
  function renderDrawer() {
    const s = core.state, body = $('dBody'); body.scrollTop = body.scrollTop || 0;
    let h = '';
    if (drawerType === 'upgrade') {
      const nu = core.nextUnlock();
      if (nu) {
        const u = C.UNLOCK[nu], c = core.unlockCost(nu);
        h += '<div class="hero"><div class="ht">下 一 步</div><div class="hn">' + u.name + '</div>' +
          '<div class="hd">' + u.desc + '<br>' + fmt(c) + ' 币 · 当前 ' + fmt(s.coins) + ' 币</div>' +
          btn('解锁 · ' + fmt(c) + ' 币', 'unlock:' + nu, s.coins < c) + '</div>';
      } else {
        const nt = core.nextTier;
        h += '<div class="hero"><div class="ht">下 一 步</div><div class="hn">' + (nt ? nt.name : '土豆帝国') + '</div>' +
          '<div class="hd">' + (nt ? nt.text + '<br>' + fmt(core.shopCost()) + ' 币 · 经营页可买' : '称号梯子已到顶') + '</div></div>';
      }
      h += '<div class="sec">刀 具</div>';
      C.KNIVES.forEach((k, i) => {
        const got = s.knifeLevel >= i, key = ['', 'knife1', 'chop'][i];
        h += row(i === 0 ? 'tool-peeler' : i === 1 ? 'knife-fruit' : 'knife-chef', k.name,
          got ? '范围 x' + k.rangeMul.toFixed(2) + ' → 速度 x' + k.speedMul.toFixed(2) : '需 ' + fmt(core.unlockCost(key)) + ' 币',
          '<div style="height:72px;display:flex;align-items:center;justify-content:center;font-size:23px;font-weight:800;color:' + (got ? '#4FC08D' : '#B99BA8') + '">' + (got ? '已拥有' : '未解锁') + '</div>');
      });
      h += '<div class="sec">工 位 升 级</div>';
      for (const u of C.UPGRADES) {
        if (u.stage !== 'peel' && !core.stageUsable(u.stage)) continue;
        const lv = s.upgrades[u.id], cost = core.upgradeCost(u.id);
        let desc;
        if (u.kind === 'speed') desc = '手速 x' + (1 + u.pct * lv).toFixed(2) + ' <em>→ x' + (1 + u.pct * (lv + 1)).toFixed(2) + '</em> · Lv' + lv;
        else if (u.kind === 'price') desc = '售价 x' + (1 + u.pct * lv).toFixed(2) + ' <em>→ x' + (1 + u.pct * (lv + 1)).toFixed(2) + '</em> · Lv' + lv;
        else if (u.kind === 'stock') desc = '每格备料 ' + core.stockCap('peel') + ' <em>→ ' + (core.stockCap('peel') + C.STOCK_CAP.perUpgrade) + '</em> · Lv' + lv;
        else desc = '排队 ' + core.queueCount + ' <em>→ ' + (core.queueCount + 1) + ' 人</em> · Lv' + lv;
        h += row('ui-upgrade', u.name, desc, btn(fmt(cost) + ' 币', 'up:' + u.id, s.coins < cost));
      }
    } else if (drawerType === 'hire') {
      if (!core.hireUnlocked()) {
        const nt = core.nextTier;
        h += '<div class="hero"><div class="ht">还 没 有 自 己 的 店</div><div class="hn">招人</div>' +
          '<div class="hd">先买下「' + (nt ? nt.name : '樱花小饭馆') + '」· ' + fmt(core.shopCost()) + ' 币<br>有了自己的店，才招得到人</div>' +
          btn('去经营', 'goManage', false) + '</div>';
      } else {
        h += '<div class="hero"><div class="ht">真 人 帮 工</div><div class="hn">' +
          C.HELPERS.reduce((a, x) => a + s.helpers[x.id], 0) + ' 位在岗</div>' +
          '<div class="hd">工资合计 ' + (core.totalWagePerSec() * 60).toFixed(0) + ' 币/分 · 自动产出 ' + core.revenueRate().toFixed(1) + ' 币/秒</div></div>';
        for (const hh of C.HELPERS) {
          if (!core.stageUsable(hh.stage)) continue;
          const n = s.helpers[hh.id], lv = s.helperLevels[hh.id];
          const hc = core.helperHireCost(hh.id), uc = core.helperUpgradeCost(hh.id);
          const rate = core.helperRate(hh.id).toFixed(2);
          const rateNext = (C.HELPER_MAP[hh.id].rate * core.helperEff(n + 1) * (1 + .15 * lv)).toFixed(2);
          h += row(hh.art, hh.name, '×' + n + ' · Lv' + lv + ' · <em>' + rate + '→' + rateNext + '/秒</em>',
            btn('招 ' + fmt(hc), 'hire:' + hh.id, s.coins < hc || n >= C.HELPER_MAX_COUNT));
          h += row('ui-star', hh.name + ' · 升级', 'Lv' + lv + '→Lv' + (lv + 1) + ' · <em>' + rate + '→' +
            (C.HELPER_MAP[hh.id].rate * core.helperEff(n) * (1 + .15 * (lv + 1))).toFixed(2) + '/秒</em>',
            btn('升 ' + fmt(uc), 'hlv:' + hh.id, s.coins < uc || n <= 0 || lv >= C.HELPER_MAX_LEVEL));
          h += '<div style="margin:-4px 8px 18px;font-size:18px;color:#8A6B78;font-weight:600;line-height:1.5">' + hh.story + '</div>';
        }
      }
    } else {
      h += '<div class="hero"><div class="ht">收 集</div><div class="hn">' + core.achievementCount() + ' / ' + C.ACHIEVEMENTS.length + '</div>' +
        '<div class="hd">只给小额现金奖励，不给永久倍率</div></div>';
      for (const a of C.ACHIEVEMENTS) {
        const v = core.metric(a.metric), got = !!s.achievements[a.id];
        h += row(got ? 'ui-trophy' : 'ui-lock', a.name,
          a.desc + '<br><em>' + fmt(Math.min(v, a.target)) + ' / ' + fmt(a.target) + '</em>',
          '<div style="height:72px;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:800;color:' + (got ? '#4FC08D' : '#B99BA8') + '">' + (got ? '✓ +' + fmt(a.reward) : '未达成') + '</div>');
      }
    }
    body.innerHTML = h;
  }

  /* ---------- 抽屉动作 ---------- */
  $('dBody').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, [k, id] = act.split(':');
    A.sfx('tick');
    let ok = false;
    if (k === 'unlock') ok = core.buyUnlock(id);
    else if (k === 'up') ok = core.buyUpgrade(id);
    else if (k === 'hire') ok = core.hire(id);
    else if (k === 'hlv') ok = core.upgradeHelper(id);
    else if (k === 'goManage') { closeDrawer(); setScene('manage'); return; }
    if (!ok) A.sfx('error');
    renderDrawer(); updateTop();
    if (k === 'unlock' && ok) {
      toast('解锁：' + C.UNLOCK[id].name, true);
      if (id === 'chop') rend.active = 'chop';
      if (id === 'cook') rend.active = 'cook';
      hint(id === 'knife1' ? '刀变大了 · 削一下顶过去两下' : C.UNLOCK[id].desc);
    }
    if (k === 'hire' && ok) toast('新人来上工了', true);
  });

  /* ---------- 够钱推荐卡：自动弹 → 倒数 → 自动买 / 自动收起，全程不用手点 ---------- */
  const REC_BUY_MS = 3200;   // 自动购买前的可撤销窗口
  const REC_HIDE_MS = 8000;  // 关闭自动购买时的展示时长
  const REC_GAP_MS = 2600;   // 买完一件后的间隔，防连环弹
  const REC_REST_MS = 12000; // 自动收起后的冷却，之后仍会自动再弹
  const REC_SKIP_MS = 60000; // 点 ✕ 跳过这一件的时长
  let recOn = localStorage.getItem('potato-rec') !== 'off';
  let recAuto = localStorage.getItem('potato-rec-auto') === 'on'; // 默认不替玩家做决定：只递卡，8 秒自动收起
  let recAct = '', recDeadline = 0, recNextShow = 0, recBuyTimer = 0, recHideTimer = 0;
  const recSkip = new Map();

  function checkRecommend() {
    const now = performance.now();
    // 引导 / 弹窗 / 抽屉 / 前台上菜期间不打扰：推荐卡会压住顾客，挡住拖菜手势
    if (!recOn || !started || modalEl || tutorialActive || drawerType || rend.scene === 'front') { if (recAct) hideRec(); return; }
    const r = core.recommend();
    if (!r) { if (recAct) hideRec(); return; }
    if (recAct === r.act) { updateRecBar(now); return; }
    if (recAct) hideRec();                       // 推荐项变了，旧卡自动收起
    if (now < recNextShow || (recSkip.get(r.act) || 0) > now) return;
    showRec(r);
  }
  function showRec(r) {
    const now = performance.now();
    recAct = r.act;
    recDeadline = now + (recAuto ? REC_BUY_MS : REC_HIDE_MS);
    $('recImg').src = icoPath(r.art);
    $('recName').textContent = r.name;
    $('recDesc').textContent = r.desc;
    $('recCost').textContent = fmt(r.cost);
    $('recFoot').textContent = recAuto ? '3 秒后自动购买 · ✕ 可取消' : '8 秒后自动收起';
    $('recBar').style.width = '100%';
    const el = $('recCard'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    A.sfx('coin');
    clearTimeout(recBuyTimer); clearTimeout(recHideTimer);
    if (recAuto) recBuyTimer = setTimeout(doRecBuy, REC_BUY_MS);
    recHideTimer = setTimeout(() => { hideRec(); recNextShow = performance.now() + REC_REST_MS; }, recAuto ? REC_BUY_MS + 400 : REC_HIDE_MS);
  }
  function updateRecBar(now) {
    const left = Math.max(0, recDeadline - now);
    $('recBar').style.width = (clamp(left / (recAuto ? REC_BUY_MS : REC_HIDE_MS), 0, 1) * 100).toFixed(1) + '%';
    if (recAuto) $('recFoot').textContent = Math.max(1, Math.ceil(left / 1000)) + ' 秒后自动购买 · ✕ 可取消';
  }
  function hideRec() {
    clearTimeout(recBuyTimer); clearTimeout(recHideTimer);
    $('recCard').classList.remove('on'); recAct = '';
  }
  function doRecBuy() {
    const act = recAct; if (!act) return;
    const r = core.recommend();
    // 倒数期间状态可能变了（买了别的 / 钱被花掉），只买当前仍推荐且买得起的那一件
    if (!r || r.act !== act || core.state.coins < r.cost) { hideRec(); return; }
    const [k, id] = act.split(':');
    let ok = false;
    if (k === 'unlock') ok = core.buyUnlock(id);
    else if (k === 'up') ok = core.buyUpgrade(id);
    else if (k === 'hire') ok = core.hire(id);
    else if (k === 'hlv') ok = core.upgradeHelper(id);
    else if (k === 'shop') ok = core.buyShop();
    if (!ok) { A.sfx('error'); hideRec(); return; }
    A.sfx('unlock'); toast('已自动购买 · ' + r.name, true);
    hideRec();
    recNextShow = performance.now() + REC_GAP_MS; // 间隔后再自动推下一件（须在 updateTop 前设）
    updateTop();
  }
  $('recClose').addEventListener('click', () => {
    if (recAct) recSkip.set(recAct, performance.now() + REC_SKIP_MS);
    hideRec(); recNextShow = performance.now() + 800;
  });
  $('recBuy').addEventListener('click', doRecBuy);

  /* ---------- 经营页信息卡 ---------- */
  let infoCard = null;
  function ensureInfoCard() {
    if (infoCard) return;
    infoCard = document.createElement('div');
    infoCard.style.cssText = 'position:absolute;left:32px;right:32px;bottom:200px;border-radius:34px;padding:24px 26px;z-index:11';
    infoCard.className = 'glass'; $('ui').appendChild(infoCard);
    infoCard.addEventListener('click', e => {
      if (e.target.dataset && e.target.dataset.shop) { A.sfx('tick'); doBuyShop(); }
    });
  }
  let lastInfoHtml = '';
  function updateInfoCard() {
    if (rend.scene !== 'manage') { if (infoCard) infoCard.style.display = 'none'; return; }
    ensureInfoCard(); infoCard.style.display = 'block';
    const s = core.state, t = core.tier, n = core.nextTier;
    const html = '<div style="display:flex;align-items:baseline;gap:12px"><div style="font-size:34px;font-weight:800">' + t.name + '</div>' +
      '<div style="font-size:20px;color:#7A5C68;font-weight:700">售价 x' + t.priceMul + ' · 排队 ' + core.queueCount + ' 人</div></div>' +
      '<div style="font-size:20px;color:#7A5C68;font-weight:700;margin-top:8px">' + t.text + '</div>' +
      (n ? '<div style="display:flex;align-items:center;justify-content:space-between;margin-top:16px;gap:14px">' +
        '<div style="font-size:21px;font-weight:800;line-height:1.4;flex:1">下一档 ' + n.name + '<br><span style="font-size:18px;color:#7A5C68;font-weight:700">' + n.text + '</span></div>' +
        '<button class="btn gold press" data-shop="1" style="width:210px;height:88px;font-size:24px;border-radius:24px"' +
        (s.coins < core.shopCost() ? ' disabled' : '') + '>' + fmt(core.shopCost()) + ' 币</button></div>'
        : '<div style="margin-top:14px;font-size:22px;font-weight:800;color:#E84C82">已是顶档 · 土豆帝国</div>');
    if (html !== lastInfoHtml) { infoCard.innerHTML = html; lastInfoHtml = html; }
    else {
      const b = infoCard.querySelector('[data-shop]');
      if (b) b.disabled = !n || s.coins < core.shopCost();
    }
  }
  function doBuyShop() {
    if (!core.buyShop()) { A.sfx('error'); return; }
    updateInfoCard();
  }
  /* ---------- 评价墙（前台） ---------- */
  let commentEl = null;
  function ensureComment() {
    if (commentEl) return;
    commentEl = document.createElement('div');
    commentEl.style.cssText = 'position:absolute;left:36px;right:36px;top:400px;border-radius:26px;padding:16px 22px;' +
      'font-size:21px;font-weight:700;text-align:center;z-index:10;display:none;line-height:1.4';
    commentEl.className = 'glass'; $('ui').appendChild(commentEl);
  }
  function updateComment() {
    ensureComment();
    if (rend.scene !== 'front') { commentEl.style.display = 'none'; return; }
    commentEl.style.display = 'block';
    const r = core.state.reputation;
    const pool = C.COMMENTS[r < 30 ? 'bad' : r < 65 ? 'mid' : 'good'];
    commentEl.textContent = '「' + pool[Math.floor(Math.random() * pool.length)] + '」';
  }

  /* ---------- 新手引导 ---------- */
  const GUIDE = [
    { rect: () => { const s = R.ST.peel; return { x: s.cx - 118, y: s.cy - 132, w: 236, h: 264 }; },
      text: '按住土豆，来回滑动削皮', sub: '你是后厨打工的，刀会跟着手指走',
      check: () => core.state.stats.peeled >= 1 },
    { rect: () => rectOf(document.querySelector('.coinpill')), text: '削好一颗，老板就发一次工钱',
      sub: '计件的，不用自己卖货 · 上面是今天的备料', check: () => core.state.lifetime >= 4 },
    { rect: () => rectOf($('btnUpgrade')), text: '先攒钱买下水果刀',
      sub: '刀变大 · 削皮范围 x1.25 · 手速 x1.15', check: () => core.state.knifeLevel >= 1 },
    { rect: () => rectOf($('btnUpgrade')), text: '菜刀还远，慢慢攒',
      sub: '升级削皮范围 / 手速，工钱会越来越高', check: () => core.state.stats.peeled >= 20 },
  ];
  function showGuide(i) {
    if (core.state.tutorialDone) return;
    guideIdx = i; tutorialActive = true;
    // 引导指向的入口必须真实存在且可见：工位步强制回后厨，并收起抽屉
    if (i === 0) setScene('kitchen');
    $('tutorial').classList.add('on'); updateGuide();
  }
  function updateGuide() {
    if (!tutorialActive || !GUIDE[guideIdx]) return;
    const g = GUIDE[guideIdx], r = g.rect();
    const hl = $('tutHighlight');
    hl.style.left = r.x + 'px'; hl.style.top = r.y + 'px'; hl.style.width = r.w + 'px'; hl.style.height = r.h + 'px';
    $('tutText').textContent = g.text; $('tutSub').textContent = g.sub;
    const card = $('tutCard');
    // 目标不被引导卡遮挡：目标靠下则卡放上方
    const below = r.y + r.h + 220;
    card.style.top = (below > 1400 ? Math.max(360, r.y - 230) : below) + 'px';
  }
  function checkGuide() {
    if (!tutorialActive || !GUIDE[guideIdx]) return;
    if (GUIDE[guideIdx].check()) {
      A.sfx('achieve');
      guideIdx++;
      if (guideIdx >= GUIDE.length) { tutorialActive = false; $('tutorial').classList.remove('on'); core.state.tutorialDone = true; toast('上手了！剩下的交给你', true); }
      else updateGuide();
    }
  }
  $('tutNext').addEventListener('click', () => {
    guideIdx++;
    if (guideIdx >= GUIDE.length) { tutorialActive = false; $('tutorial').classList.remove('on'); core.state.tutorialDone = true; }
    else updateGuide();
    A.sfx('tick');
  });

  /* ---------- 事件订阅 ---------- */
  function bindCore() {
    core.on('toast', m => toast(m));
    core.on('light', l => { R.addLight(l); });
    core.on('clue', n => toast('神秘食客留下线索 ' + n + '/3', true));
    core.on('achievement', a => toast('成就 · ' + a.name + '  +' + fmt(a.reward), true));
    core.on('unlock', e => {
      const capOf = { chop: 'peel', cook: 'chop', serve: 'cook' }[e.key];
      toast('解锁 · ' + e.name + (capOf ? ' · 备料筐扩到 ' + core.stockCap(capOf) : ''), true);
      rend.celebrateConfetti();
    });
    core.on('hireOpen', () => { toast('自己的店开张了 · 可以招人上工了', true); hint('去招人，让工位上的人动起来'); });
    core.on('hire', e => {
      toast(e.name + ' 来上工了 · ' + e.story.split(' · ')[0], true);
      R.burst('heart', R.ST[C.HELPER_MAP[e.id].stage] ? R.ST[C.HELPER_MAP[e.id].stage].cx : 360, 900, 5, { h: 32, life: 1 });
    });
    core.on('shop', e => shopCelebrate(e));
    core.on('ad', e => toast('增益生效 · ' + (e.type === 'money' ? '金钱翻倍' : e.type === 'speed' ? '速度翻倍' : '离线双倍') + ' 120 秒', true));
  }

  /* ---------- 买店前后对比庆祝屏 ---------- */
  function shopCelebrate(e) {
    const card = modal(
      '<div class="ht" style="font-size:22px;font-weight:800;color:#E84C82;letter-spacing:3px">店 面 升 级</div>' +
      '<h1>' + e.to.name + '</h1>' +
      '<div class="pair"><figure><img src="' + icoPath(e.from.art) + '"><figcaption>' + e.from.name + ' · 售价 x' + e.from.priceMul + ' · 排队 ' + e.from.queue + '人</figcaption></figure>' +
      '<div class="arw">→</div><figure><img src="' + icoPath(e.to.art) + '"><figcaption>' + e.to.name + ' · 售价 x' + e.to.priceMul + ' · 排队 ' + e.to.queue + '人</figcaption></figure></div>' +
      '<p>' + e.to.text + '</p>' +
      (core.stageUsable('chop') ? '<p style="font-size:20px;color:#7A5C68;font-weight:700;margin-top:10px">仓库升级 · 每格备料筐扩到 ' + core.stockCap('chop') + ' 份</p>' : '') +
      '<p style="color:#E84C82;font-weight:800;font-size:25px;margin-top:14px">' + C.THUNDER[Math.min(C.THUNDER.length - 1, e.tier - 1)] + '</p>' +
      '<button class="btn gold press" data-m="close">继 续 经 营</button>');
    confetti(card, 40); A.sfx('shop');
    if (e.tier >= 4) setTimeout(showEnding, 1200);
  }

  /* ---------- 结局 ---------- */
  function showEnding() {
    if (core.state.ended) return;
    core.state.ended = true;
    tutorialActive = false; $('tutorial').classList.remove('on');
    if (drawerType) closeDrawer();
    closeModal();
    const card = modal(
      '<img class="art" src="assets/百万富翁结局.jpg" style="height:460px">' +
      '<h1 style="margin-top:18px">买 下 月 球</h1>' +
      '<p>开局一个土豆，一把削皮刀。<br>你把它削成了整条街、一座城、和一颗星球。</p>' +
      '<div class="brk"><div><span>累计收入</span><b>' + fmt(core.state.lifetime) + ' 币</b></div>' +
      '<div><span>削过的土豆</span><b>' + fmt(core.state.stats.peeled) + ' 颗</b></div>' +
      '<div><span>上过的菜</span><b>' + fmt(core.state.stats.served) + ' 份</b></div>' +
      '<div><span>在岗帮工</span><b>' + C.HELPERS.reduce((a, h) => a + core.state.helpers[h.id], 0) + ' 位</b></div></div>' +
      '<p style="font-size:20px;color:#A98A98">小樱工坊 · 美术 AI 生成 · 音频程序化合成<br>谢谢你把每一颗土豆都削完了。</p>' +
      '<button class="btn press" data-m="close">回 到 店 里</button>');
    confetti(card, 60); A.sfx('ending');
    toast('月球已改名：土豆星', true);
  }

  /* ---------- 广告 ---------- */
  function openAd() {
    if (!core.adAvailable()) { toast(core.state.playSec < C.AD.unlockAfterSec ? '开局 10 分钟后才开放广告' : '广告冷却中 / 今日次数用完'); A.sfx('error'); return; }
    const card = modal('<div class="ht" style="font-size:22px;font-weight:800;color:#E84C82;letter-spacing:3px">激 励 视 频</div>' +
      '<h2>选一个增益，再看视频</h2>' +
      '<p>首 60 秒无广告 · 每日 10 次 · 增益 120 秒<br>今日剩余 ' + core.adLeft() + ' 次</p>' +
      '<div class="grid3">' +
      '<button class="btn gold press" data-ad="money">金钱翻倍<br><small style="font-size:17px">售价 x2</small></button>' +
      '<button class="btn gold press" data-ad="speed">速度翻倍<br><small style="font-size:17px">帮工 x2</small></button>' +
      '<button class="btn gold press" data-ad="offline">离线双倍<br><small style="font-size:17px">结算 x2</small></button>' +
      '</div><p id="adProg" style="min-height:34px"></p>' +
      '<button class="btn ghost press" data-m="close">不 看 了</button>');
    card.addEventListener('click', e => {
      const b = e.target.closest('[data-ad]'); if (!b) return;
      b.disabled = true; b.textContent = '播放中…';
      let n = C.AD.mockWatchSec;
      $('adProg').textContent = '模拟激励视频 · ' + n + ' 秒（正式版接 TapTap SDK）';
      const timer = setInterval(() => {
        n--; if ($('adProg')) $('adProg').textContent = n > 0 ? '模拟激励视频 · ' + n + ' 秒（正式版接 TapTap SDK）' : '播放完成';
        if (n <= 0) { clearInterval(timer); core.watchAd(b.dataset.ad); closeModal(); }
      }, 1000);
    });
  }

  /* ---------- 离线欢迎回来 ---------- */
  function showOffline() {
    const r = core.offlineReport; if (!r) return;
    const hrs = Math.floor(r.seconds / 3600), mins = Math.floor(r.seconds % 3600 / 60);
    let brk = '<div class="brk"><div><span>离开时长</span><b>' + (hrs ? hrs + ' 小时 ' : '') + mins + ' 分钟</b></div>' +
      '<div><span>结算效率</span><b>50% · 上限 8 小时</b></div>';
    r.rows.forEach(x => brk += '<div><span>' + x.name + ' ×' + x.count + '</span><b>+' + fmt(x.amount) + '</b></div>');
    brk += '<div><span>时令加成</span><b>' + r.special.replace('今日时令 · ', '') + '</b></div></div>';
    const card = modal('<div class="ht" style="font-size:22px;font-weight:800;color:#E84C82;letter-spacing:3px">欢 迎 回 来</div>' +
      '<h1 style="font-size:56px;color:#E9A11E">+' + fmt(r.amount) + ' 币</h1>' + brk +
      '<button class="btn press" data-m="claim">领 取</button>' +
      (r.double ? '<button class="btn gold press" data-m="claimDouble">看广告双倍领取</button>' : '') +
      '<p>先预览不入账，点领取才入账</p>');
    card.addEventListener('click', e => {
      const b = e.target.closest('[data-m]'); if (!b) return;
      if (b.dataset.m === 'claim' || b.dataset.m === 'claimDouble') {
        const amt = core.claimOffline(b.dataset.m === 'claimDouble');
        closeModal(); toast('离线收益 +' + fmt(amt) + ' 币', true); A.sfx('sell');
      }
    });
  }

  /* ---------- 设置 / 存档 ---------- */
  function openSettings() {
    const card = modal('<h2>设 置</h2>' +
      '<div class="brk"><div><span>存档</span><b>校验和信封 + 主备双轮转</b></div>' +
      '<div><span>广告</span><b>' + (core.mode.noAd ? '流量版 · 无广告' : '零内购 · 只做激励视频') + '</b></div>' +
      '<div><span>美术</span><b>AI 生成 · 保留标识</b></div>' +
      '<div><span>推荐卡</span><b>只递卡 · 8 秒自动收起 · 不代买</b></div></div>' +
      '<button class="btn ghost press" data-s="export">复制导出码</button>' +
      '<button class="btn ghost press" data-s="import">粘贴导入存档</button>' +
      '<button class="btn ghost press" data-s="sound">' + (A.enabled ? '关闭音效' : '打开音效') + '</button>' +
      '<button class="btn ghost press" data-s="rec">升级推荐：' + (recOn ? '开' : '关') + '</button>' +
      '<button class="btn ghost press" data-s="recAuto">自动购买：' + (recAuto ? '开' : '关') + '</button>' +
      '<button class="btn ghost press" data-s="reset" style="color:#FF5B6E">重新开局</button>' +
      '<button class="btn press" data-m="close">返 回</button>');
    card.addEventListener('click', e => {
      const b = e.target.closest('[data-s]'); if (!b) return;
      const k = b.dataset.s;
      if (k === 'export') {
        const code = core.exportCode();
        if (navigator.clipboard) navigator.clipboard.writeText(code).then(() => toast('导出码已复制', true), () => prompt('复制这段导出码：', code));
        else prompt('复制这段导出码：', code);
      } else if (k === 'import') {
        const code = prompt('粘贴 POTATO1. 开头的导出码：');
        if (code) { if (core.importCode(code.trim())) { toast('存档已恢复', true); location.reload(); } else toast('坏码，已拒绝且不覆盖存档'); }
      } else if (k === 'sound') { A.setEnabled(!A.enabled); b.textContent = A.enabled ? '关闭音效' : '打开音效'; }
      else if (k === 'rec') { recOn = !recOn; localStorage.setItem('potato-rec', recOn ? 'on' : 'off'); b.textContent = '升级推荐：' + (recOn ? '开' : '关'); if (!recOn) hideRec(); }
      else if (k === 'recAuto') { recAuto = !recAuto; localStorage.setItem('potato-rec-auto', recAuto ? 'on' : 'off'); b.textContent = '自动购买：' + (recAuto ? '开' : '关'); clearTimeout(recBuyTimer); hideRec(); recNextShow = performance.now() + 600; }
      else if (k === 'reset') { if (confirm('真的要从一颗土豆重新开始吗？')) { core.reset(); location.reload(); } }
    });
  }

  /* ---------- 导演模式（验收沙盒） ---------- */
  const DIR = [
    ['水果刀', () => { core.state.coins += core.unlockCost('knife1'); core.buyUnlock('knife1'); }, 's'],
    ['菜刀+砧板', () => { core.state.unlocks.knife1 = true; core.state.knifeLevel = 1; core.state.coins += core.unlockCost('chop'); core.buyUnlock('chop'); rend.active = 'chop'; }, 's'],
    ['炒锅上灶', () => { core.state.unlocks.knife1 = core.state.unlocks.chop = true; core.state.knifeLevel = 2; core.state.coins += core.unlockCost('cook'); core.buyUnlock('cook'); }, 's'],
    ['上菜收银', () => { core.state.unlocks.knife1 = core.state.unlocks.chop = core.state.unlocks.cook = true; core.state.knifeLevel = 2; core.state.coins += core.unlockCost('serve'); core.buyUnlock('serve'); }, 's'],
    ['+1 万币', () => { core.addCoins(10000); }, 's'],
    ['+1000 万币', () => { core.addCoins(10000000); }, 's'],
    ['买下饭店', () => { core.state.shopTier = 0; core.state.coins += core.shopCost(); core.buyShop(); }, 's'],
    ['小餐厅', () => { core.state.shopTier = 1; core.state.coins += core.shopCost(); core.buyShop(); }, 's'],
    ['大酒店', () => { core.state.shopTier = 2; core.state.coins += core.shopCost(); core.buyShop(); }, 's'],
    ['餐饮帝国', () => { core.state.shopTier = 3; core.state.coins += core.shopCost(); core.buyShop(); }, 's'],
    ['招满帮工', () => { core.state.shopTier = Math.max(1, core.state.shopTier); core.state.unlocks.knife1 = core.state.unlocks.chop = core.state.unlocks.cook = core.state.unlocks.serve = true; core.state.knifeLevel = 2; core.state.coins += 50000; C.HELPERS.forEach(h => { core.state.helpers[h.id] = 4; core.state.helperLevels[h.id] = 3; }); }, 's'],
    ['触发光点', () => { R.addLight(core.makeLight()); }, ''],
    ['稀有光点', () => { R.addLight({ type: 'coin', rare: true, ttl: 25 }); }, ''],
    ['广告弹窗', () => { core.mode.noAd = false; core.state.playSec = 9999; core.state.ad.lastWatch = -1e12; openAd(); }, ''],
    ['离线结算', () => { core.offlineReport = { seconds: 5400, capped: false, amount: 12800, rows: C.HELPERS.slice(0, 2).map(h => ({ name: h.name, count: 2, amount: 6400 })), special: core.special.name, double: true }; showOffline(); }, ''],
    ['隐藏菜单', () => { core.state.hiddenMenu = true; core.state.stats.hiddenClues = 3; toast('隐藏菜单已解锁', true); }, ''],
    ['结局', () => { core.state.ended = false; showEnding(); }, ''],
    ['清存档重开', () => { core.reset(); location.reload(); }, 's'],
    ['设置面板', () => openSettings(), ''],
  ];
  function buildDirector() {
    $('dgrid').innerHTML = DIR.map((d, i) => '<button data-d="' + i + '"' + (d[2] === 's' ? ' class="hi"' : '') + '>' + d[0] + '</button>').join('');
  }
  $('sGear').addEventListener('click', () => { buildDirector(); $('director').classList.add('on'); });
  $('dirClose').addEventListener('click', () => $('director').classList.remove('on'));
  $('dgrid').addEventListener('click', e => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    DIR[+b.dataset.d][1](); $('director').classList.remove('on');
    updateTop(); renderDrawer(); updateInfoCard(); A.sfx('tick');
  });

  /* ---------- 页签 / 按钮 ---------- */
  function setScene(sc) {
    rend.setScene(sc);
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.scene === sc));
    $('actionDock').style.display = sc === 'manage' ? 'none' : 'flex';
    if (drawerType) closeDrawer();
    updateInfoCard(); updateComment();
    hint(sc === 'kitchen' ? '后厨 · 削 / 切 / 炒' : sc === 'front' ? '前台 · 上菜收银' : '经营 · 店面与客流');
    A.sfx('tick');
  }
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setScene(b.dataset.scene)));
  $('btnUpgrade').addEventListener('click', () => openDrawer('upgrade'));
  $('btnHire').addEventListener('click', () => openDrawer('hire'));
  $('btnAch').addEventListener('click', () => openDrawer('ach'));
  $('btnAd').addEventListener('click', openAd);
  $('btnSound').addEventListener('click', () => { A.setEnabled(!A.enabled); A.sfx('tick'); updateTop(); });
  $('btnSet').addEventListener('click', openSettings);
  // 左上功能折进一个小按钮，默认不挡后厨；点开才是临时菜单
  $('hudMore').addEventListener('click', e => { e.stopPropagation(); $('hudMenu').classList.toggle('on'); A.sfx('tick'); });
  $('hudMenu').addEventListener('click', e => { if (e.target.closest('.hudbtn')) closeHudMenu(); });
  document.addEventListener('click', e => { if (!e.target.closest('#hudLeft')) closeHudMenu(); });
  $('dClose').addEventListener('click', closeDrawer);
  $('drawerMask').addEventListener('click', closeDrawer);
  $('pipeline').addEventListener('click', () => hint('老板当场结工钱 · 这栏只是今天的备料'));
  $('modalRoot').addEventListener('click', e => {
    if (e.target.dataset && e.target.dataset.m === 'close') closeModal();
    else if (e.target.classList && e.target.classList.contains('modal')) closeModal();
  });

  /* ---------- 主循环 ---------- */
  let last = 0;
  function loop(ts) {
    requestAnimationFrame(loop);
    if (!started) return;
    const dt = Math.min(.05, (ts - last) / 1000 || 0); last = ts;
    core.tick(dt);
    rend.frame(dt);
    const now = performance.now();
    if (now - lastUi > 100) { lastUi = now; updateTop(); if (rend.scene === 'manage') updateInfoCard(); }
    if (now - commentTimer > 6500) { commentTimer = now; if (rend.scene === 'front') updateComment(); }
    checkGuide();
    if (now - lastSave > 10000) { lastSave = now; core.save(); }
  }
  window.addEventListener('beforeunload', () => { if (started) core.save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && started) core.save(); });

  /* ---------- Bootstrap ---------- */
  function boot() {
    const q0 = new URLSearchParams(location.search);
    // ?fast=1 抖音流量版：零广告 + 解锁成本打五五折，几分钟能看到开店招人
    core = new C.GameCore({ storage: window.localStorage,
      noAd: q0.get('noad') === '1' || q0.get('fast') === '1',
      pace: q0.get('fast') === '1' ? 0.55 : 1 });
    if (new URLSearchParams(location.search).get('fresh') === '1') core.reset(); // 验收用干净开局
    core._tossT = 0;
    rend = new R.Renderer($('scene'), core);
    bindCore();
    window.__core = core; window.__rend = rend; // 导演/调试句柄
    window.__dbg = () => ({ started, tutorialActive, guideIdx, drawerType, offline: !!core.offlineReport, tutDone: core.state.tutorialDone });
    A.start();
    // 兜底屏：加载失败也不白屏（错误写到屏幕+console，绝不白屏无信息）
    window.__errs = [];
    window.addEventListener('error', ev => {
      const m = ev.message + ' @ ' + (ev.filename || '').split('/').pop() + ':' + ev.lineno;
      window.__errs.push(m); console.error('[potato]', m);
      const e = document.createElement('div');
      e.style.cssText = 'position:absolute;left:20px;right:20px;bottom:190px;z-index:99;padding:16px;border-radius:16px;background:#FF5B6E;color:#fff;font-size:18px;font-weight:700';
      e.textContent = '加载异常：' + m; $('ui').appendChild(e);
    });
    function begin() {
      A.start(); A.resume(); A.sfx('unlock');
      $('splash').classList.add('out');
      setTimeout(() => $('splash').style.display = 'none', 620);
      started = true; last = performance.now();
      const q = new URLSearchParams(location.search);
      if (q.get('scene')) setScene(q.get('scene'));
      if (core.offlineReport && q.get('nooffline') !== '1') setTimeout(showOffline, 700);
      else if (!core.loadedFromSave && !core.state.tutorialDone && q.get('noguide') !== '1') setTimeout(() => showGuide(0), 900);
      hint('按住土豆，来回滑动');
    }
    $('btnStart').addEventListener('click', begin);
    // 验收/无头截图入口：?go=1 直接进游戏，?scene=manage 切场景，?noguide=1 关引导
    if (new URLSearchParams(location.search).get('go') === '1') setTimeout(begin, 60);
    // 启动渲染一帧（splash 背后已经是完整场景）
    R.loadAll(() => { rend.frame(0); requestAnimationFrame(loop); });
    // 即使素材未全部回来也先起循环
    requestAnimationFrame(loop);
  }
  boot();
})();
