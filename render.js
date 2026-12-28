/* ============================================================
 * render.js — Canvas 场景渲染 / 跟手输入 / 粒子 / 光点 / 飘字
 * 依赖：core.js（逻辑）、audio.js（音效）
 * ============================================================ */
(function (root) {
  'use strict';
  const C = root.PotatoCore, A = root.PotatoAudio;
  const W = 720, H = 1560;
  const clamp = C.clamp, fmt = C.fmt;

  /* ---------- 资源表 ---------- */
  const FILES = {
    'bg-kitchen':'assets/bg-kitchen.webp', 'bg-dining':'assets/bg-dining.webp', 'bg-street':'assets/bg-street.webp',
    'splash':'assets/标题主视觉.jpg', 'ending':'assets/百万富翁结局.jpg',
    'shop-tier1':'assets/extra/shop-tier1.webp', 'shop-tier2':'assets/extra/shop-tier2.webp',
    'shop-tier3':'assets/extra/shop-tier3.webp', 'shop-tier4':'assets/extra/shop-tier4.webp',
  };
  const SPR = ['char-chef-cook','char-chef','char-chopper-chop','char-chopper','char-sakura','coin-stack','coin',
    'cutting-board','dish-stirfry','flame','flying-veg','heart','knife-chef','knife-fruit','peel-curls',
    'potato-gold','potato-half','potato-peeled','potato-quarter','potato-slices','potato-strips','potato',
    'red-packet','sparkle','spatula','steam','tool-peeler','ui-clock','ui-heart','ui-lock','ui-play-ad',
    'ui-star','ui-upgrade','veg-mix','wok-food','wok'];
  SPR.forEach(n => FILES[n] = 'assets/sprites/' + n + '.png');
  ['char-customer-eat','char-customer-elder','char-customer-girl','char-waiter-walk','char-waiter',
   'dish-fries','char-sakura-cheer','char-sakura-think','ui-order-ticket','ui-settings','ui-shop','ui-trophy']
    .forEach(n => FILES[n] = 'assets/extra/' + n + '.png');
  // 部分 extra 与 sprites 同名，优先 sprites 已存在者
  const IMG = {};
  function loadAll(cb) {
    const keys = Object.keys(FILES); let left = keys.length;
    keys.forEach(k => {
      const im = new Image(); im.onload = im.onerror = () => { if (--left <= 0) cb(); };
      im.src = FILES[k]; IMG[k] = im;
    });
  }

  /* ---------- 绘制工具 ---------- */
  let ctx = null;
  function setCtx(c) { ctx = c; }
  function ok(n) { const im = IMG[n]; return im && im.complete && im.naturalWidth > 0; }
  /** 居中绘制，h 为目标高度，按原图比例算宽 */
  function spr(n, cx, cy, h, o) {
    if (!ok(n)) { /* 缺图兜底：显眼色块，绝不静默消失 */ ctx.fillStyle = 'rgba(255,0,120,.55)'; ctx.fillRect(cx - 20, cy - 20, 40, 40); return false; }
    o = o || {};
    const im = IMG[n], w = h * im.naturalWidth / im.naturalHeight;
    ctx.save();
    ctx.globalAlpha = o.a === undefined ? 1 : o.a;
    ctx.translate(cx, cy);
    if (o.rot) ctx.rotate(o.rot);
    if (o.sx || o.sy) ctx.scale(o.sx || 1, o.sy || 1);
    if (o.shadow) { ctx.shadowColor = o.shadow; ctx.shadowBlur = o.shadowBlur || 18; }
    ctx.drawImage(im, -w / 2, -h / 2, w, h);
    ctx.restore(); return true;
  }
  /** 脚底锚点绘制 */
  function sprB(n, cx, by, h, o) { o = o || {}; return spr(n, cx, by - h / 2, h, o); }
  function rr(x, y, w, h, r, fill, stroke, lw) {
    ctx.beginPath();
    const rad = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + h, rad); ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.lineWidth = lw || 2; ctx.strokeStyle = stroke; ctx.stroke(); }
  }
  function text(s, x, y, size, color, align, weight, stroke) {
    ctx.save(); ctx.font = (weight || 800) + ' ' + size + 'px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    if (stroke) { ctx.lineWidth = stroke; ctx.strokeStyle = 'rgba(58,36,48,.85)'; ctx.lineJoin = 'round'; ctx.strokeText(s, x, y); }
    ctx.fillStyle = color || '#fff'; ctx.fillText(s, x, y); ctx.restore();
  }
  function bg(name) {
    if (ok(name)) ctx.drawImage(IMG[name], 0, 0, W, H);
    else { ctx.fillStyle = '#FFF0F4'; ctx.fillRect(0, 0, W, H); }
  }

  /* ---------- 工位布局（与背景家具对齐，融入场景） ---------- */
  const ST = {
    peel: { cx: 186, cy: 1120, surf: { t: 'ell', rx: 100, ry: 116 }, rest: { x: 306, y: 1246 },
            char: { x: 322, by: 1166, h: 196 }, label: '削土豆' },
    chop: { cx: 462, cy: 892,  surf: { t: 'rect', w: 190, h: 116 }, rest: { x: 590, y: 1012 },
            char: { x: 598, by: 940, h: 188 }, label: '切菜' },
    cook: { cx: 162, cy: 686,  surf: { t: 'ell', rx: 104, ry: 56 }, rest: { x: 54, y: 792 },
            char: { x: 296, by: 736, h: 188 }, label: '炒菜' },
  };
  const STAGE_ORDER = ['peel', 'chop', 'cook'];
  const CHAR_ART = { peel: 'char-sakura', chop: 'char-chopper', cook: 'char-chef', serve: 'char-waiter' };
  const CHAR_ACT = { peel: 'char-sakura', chop: 'char-chopper-chop', cook: 'char-chef-cook', serve: 'char-waiter-walk' };

  function inSurf(st, x, y) {
    const s = ST[st].surf;
    if (s.t === 'ell') return ((x - ST[st].cx) / s.rx) ** 2 + ((y - ST[st].cy) / s.ry) ** 2 <= 1.25;
    return Math.abs(x - ST[st].cx) < s.w / 2 + 20 && Math.abs(y - ST[st].cy) < s.h / 2 + 20;
  }
  function clampSurf(st, x, y) {
    const s = ST[st].surf;
    if (s.t === 'ell') {
      let dx = (x - ST[st].cx) / s.rx, dy = (y - ST[st].cy) / s.ry;
      const d = Math.hypot(dx, dy); if (d > 1) { dx /= d; dy /= d; }
      return { x: ST[st].cx + dx * s.rx, y: ST[st].cy + dy * s.ry };
    }
    return { x: clamp(x, ST[st].cx - s.w / 2, ST[st].cx + s.w / 2),
             y: clamp(y, ST[st].cy - s.h / 2, ST[st].cy + s.h / 2) };
  }

  /* ---------- 粒子 / 飘字 / 光点 ---------- */
  const parts = [], floaters = [], lights = [], waiters = [];
  const PART_CAP = 36, FLOAT_CAP = 12;
  function spawn(n, x, y, o) {
    if (parts.length >= PART_CAP) parts.shift();
    o = o || {};
    parts.push({ n, x, y, vx: o.vx || 0, vy: o.vy || -80, g: o.g === undefined ? 260 : o.g,
      life: o.life || 0.8, max: o.life || 0.8, h: o.h || 34, rot: o.rot || 0, vr: o.vr || 0,
      a: o.a === undefined ? 1 : o.a, fade: o.fade === undefined ? 1 : o.fade });
  }
  function burst(n, x, y, count, o) { for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 150;
    spawn(n, x, y, Object.assign({}, o, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 90, rot: Math.random() * 6, vr: (Math.random() - .5) * 9 }));
  } }
  function float(t, x, y, key, color) {
    // 同类 1 秒限流合并：连滑只更新一个飘字
    const now = performance.now();
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      if (f.key === key && now - f.born < 900) { f.t = t; f.life = 1.05; f.born = now; return; }
    }
    if (floaters.length >= FLOAT_CAP) floaters.shift();
    floaters.push({ t, x, y, key, color: color || '#FFE9A8', life: 1.05, born: now });
  }
  function addLight(l) {
    l.x = 90 + Math.random() * 540; l.y = 430 + Math.random() * 780; l.born = performance.now();
    l.phase = Math.random() * 6; lights.push(l);
    return l;
  }
  function drawLights(t) {
    for (let i = lights.length - 1; i >= 0; i--) {
      const l = lights[i];
      const age = (performance.now() - l.born) / 1000;
      if (age > l.ttl) { lights.splice(i, 1); continue; }
      const fade = age > l.ttl - 4 ? (l.ttl - age) / 4 : 1;
      const pulse = 1 + Math.sin(t * 5 + l.phase) * 0.12;
      const art = l.type === 'coin' ? (l.rare ? 'potato-gold' : 'coin') : l.type === 'veg' ? 'potato-gold' : 'sparkle';
      ctx.save(); ctx.globalAlpha = fade * (0.28 + 0.12 * Math.sin(t * 5 + l.phase));
      ctx.fillStyle = l.rare ? '#FFD35A' : '#FFE9A8';
      ctx.beginPath(); ctx.arc(l.x, l.y, (l.rare ? 78 : 58) * pulse, 0, 7); ctx.fill(); ctx.restore();
      spr(art, l.x, l.y + Math.sin(t * 3 + l.phase) * 6, (l.rare ? 96 : 72) * pulse, { a: fade });
      if (l.rare) text('x5', l.x, l.y - 60, 26, '#FFF0B0', 'center', 900, 4);
    }
  }
  function drawParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.rot += p.vr * dt;
      spr(p.n, p.x, p.y, p.h, { rot: p.rot, a: p.a * (p.fade ? Math.min(1, p.life / 0.35) : 1) });
    }
  }
  function drawFloaters(dt) {
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i]; f.life -= dt; f.y -= 52 * dt;
      if (f.life <= 0) { floaters.splice(i, 1); continue; }
      ctx.save(); ctx.globalAlpha = Math.min(1, f.life * 1.6);
      text(f.t, f.x, f.y, 30, f.color, 'center', 900, 5);
      ctx.restore();
    }
  }

  /* ---------- 刀跟手 ---------- */
  const knife = { x: 306, y: 1246, tx: 306, ty: 1246, rot: -0.35, trot: -0.35, down: false, stage: 'peel' };
  function knifeArt(stage, core) {
    if (stage === 'cook') return 'spatula';
    if (stage === 'chop') return 'knife-chef';
    return ['tool-peeler', 'knife-fruit', 'knife-chef'][core.state.knifeLevel];
  }
  function knifeH(stage, core) {
    if (stage === 'cook') return 130;
    if (stage === 'chop') return 150;
    return [96, 122, 152][core.state.knifeLevel]; // 刀视觉上真的变大
  }
  function updateKnife(dt, core) {
    const st = knife.stage, rest = ST[st].rest;
    if (!knife.down) { knife.tx = rest.x; knife.ty = rest.y; knife.trot = st === 'cook' ? -0.5 : -0.35; }
    const k = knife.down ? 0.85 : 0.16;
    knife.x += (knife.tx - knife.x) * Math.min(1, k * dt * 60);
    knife.y += (knife.ty - knife.y) * Math.min(1, k * dt * 60);
    knife.rot += (knife.trot - knife.rot) * Math.min(1, 0.3 * dt * 60);
  }
  function drawKnife(core, t) {
    const st = knife.stage;
    // 停靠时不浮空：给一个小小的案台阴影
    if (!knife.down) { ctx.save(); ctx.globalAlpha = .16; ctx.fillStyle = '#5A3A48';
      ctx.beginPath(); ctx.ellipse(ST[st].rest.x, ST[st].rest.y + 26, 34, 11, 0, 0, 7); ctx.fill(); ctx.restore(); }
    const base = st === 'cook' ? -0.5 : -0.35;
    const kh = knifeH(st, core);
    // 刀尖贴手指/实物表面：刀身略上移，跟手时加切菜起落 / 翻炒的细微节奏
    const bob = knife.down ? (st === 'chop' ? Math.abs(Math.sin(t * 18)) * 20 : st === 'cook' ? Math.sin(t * 9) * 8 : 0) : 0;
    const y = knife.y - (knife.down ? kh * .16 : 0) - bob;
    spr(knifeArt(st, core), knife.x, y, kh, { rot: base + knife.rot * 0.55 + (knife.down && st === 'cook' ? Math.sin(t * 9) * .18 : 0), shadow: 'rgba(60,30,45,.3)', shadowBlur: 10 });
  }

  /* ---------- 工位绘制 ---------- */
  function drawPeel(core, t) {
    const s = ST.peel, p = core.workPct('peel');
    // 木案台垫（融入背景的土豆篮前）
    rr(s.cx - 128, s.cy + 78, 256, 44, 22, 'rgba(180,116,66,.20)', 'rgba(255,240,220,.35)', 3);
    // 皮堆随进度长大
    const pile = 0.35 + p * 1.4;
    for (let i = 0; i < Math.min(6, 1 + Math.floor(p * 6)); i++)
      spr('peel-curls', s.cx - 118 + (i % 3) * 22, s.cy + 92 - (i % 2) * 10, 26 * pile, { rot: i * 1.1, a: .8 });
    // 土豆一点点掉皮：四阶段图 + 随进度缩小
    const art = p < .25 ? 'potato' : p < .5 ? 'potato-quarter' : p < .75 ? 'potato-half' : 'potato-peeled';
    const hh = 210 * (1 - p * 0.11);
    const squash = 1 + Math.sin(t * 3.4) * 0.012;
    spr(art, s.cx, s.cy, hh, { sx: squash, sy: 1 / squash, shadow: 'rgba(90,50,30,.28)', shadowBlur: 16 });
    // 削皮高亮弧
    if (p > 0 && knife.down) {
      ctx.save(); ctx.globalAlpha = .5; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.strokeStyle = '#FFE9A8'; ctx.beginPath();
      ctx.ellipse(s.cx, s.cy, 100, 116, 0, -Math.PI * .5, -Math.PI * .5 + Math.PI * 2 * p); ctx.stroke(); ctx.restore();
    }
  }
  function drawChop(core, t) {
    const s = ST.chop, p = core.workPct('chop');
    // 砧板（背景已有，这里补一个可交互的浅色板）
    spr('cutting-board', s.cx, s.cy + 42, 116, { a: .92, shadow: 'rgba(90,50,30,.25)', shadowBlur: 12 });
    // 去皮土豆 + 切片堆叠随进度
    if (core.state.stock.peel > 0 || p > 0) spr('potato-peeled', s.cx - 44, s.cy - 6, 92);
    const n = Math.min(7, Math.floor(p * 7) + (core.state.stock.chop > 0 ? 3 : 0));
    for (let i = 0; i < n; i++) spr('potato-slices', s.cx + 22 + (i % 3) * 26, s.cy + 8 - Math.floor(i / 3) * 8, 54, { rot: .2 + i * .2, a: .95 });
    // 常驻菜刀（跟手时由 drawKnife 唯一绘制，保证同一时间只显示一把刀）
    if (!(knife.stage === 'chop' && knife.down)) {
      spr('knife-chef', s.cx + 30, s.cy - 60, 118, { rot: -.35 });
    }
  }
  function drawCook(core, t) {
    const s = ST.cook, p = core.workPct('cook');
    // 火焰呼吸
    spr('flame', s.cx, s.cy + 62, 96 * (1 + Math.sin(t * 6) * .12), { a: .82 });
    // 锅（灶上）—— 锅里有菜，未解锁也显示锁定剪影
    const tilt = core._tossT && core._tossT > 0 ? Math.sin((1 - core._tossT / .45) * Math.PI) * .22 : 0;
    spr('wok-food', s.cx, s.cy, 176, { rot: tilt, shadow: 'rgba(60,30,40,.3)', shadowBlur: 14 });
    // 蒸汽上升
    for (let i = 0; i < 3; i++) {
      const ph = (t * .55 + i * .33) % 1;
      spr('steam', s.cx - 46 + i * 46, s.cy - 62 - ph * 130, 44 + ph * 26, { a: (1 - ph) * .5 });
    }
    // 锅铲翻炒（跟手时由 drawKnife 唯一绘制）
    if (!(knife.stage === 'cook' && knife.down)) spr('spatula', s.cx + 62, s.cy - 20, 100, { rot: -.7, a: .9 });
    // 菜品进度
    if (p > 0) { rr(s.cx - 70, s.cy + 96, 140, 12, 6, 'rgba(255,255,255,.4)'); rr(s.cx - 70, s.cy + 96, 140 * p, 12, 6, '#FFC24A'); }
  }

  function drawLock(x, y, label, cond) {
    ctx.save(); ctx.globalAlpha = .9;
    rr(x - 108, y - 112, 216, 224, 30, 'rgba(78,54,66,.55)', 'rgba(255,255,255,.55)', 3);
    spr('ui-lock', x, y - 18, 92, { a: .9 });
    text(label, x, y + 48, 25, '#fff', 'center', 800);
    text(cond, x, y + 80, 19, '#FFE0EC', 'center', 700);
    ctx.restore();
  }

  /** 招人之后这个人才真的动起来：暗着的空位 → 呼吸挥工具、动作图交替、额外帮工与徽标 */
  function drawWorker(core, st, t) {
    const s = ST[st];
    const hid = { peel: 'peeler', chop: 'chopper', cook: 'chef' }[st];
    const count = core.state.helpers[hid] || 0;
    const working = count > 0;
    const baseArt = CHAR_ART[st], actArt = CHAR_ACT[st];
    const phase = st === 'peel' ? 0 : st === 'chop' ? 1.4 : 2.8;
    const playerBusy = knife.stage === st && knife.down;
    const breathe = working ? 1 + Math.sin(t * 2.1 + phase) * .035 : 1;
    const swing = working && Math.sin(t * 3.2 + phase) > 0;
    const art = (playerBusy || swing) && actArt !== baseArt ? actArt : baseArt;
    // 未招人：淡淡的空位剪影；招人后：鲜亮地动起来
    sprB(art, s.char.x, s.char.by, s.char.h * breathe,
      { a: working ? 1 : .55, shadow: working ? 'rgba(80,40,55,.22)' : 'transparent', shadowBlur: 10 });
    if (!working) return;
    // 额外帮工：错开站位，最多 3 个 + 数量徽标
    const extra = Math.min(3, count - 1);
    for (let i = 0; i < extra; i++) {
      const ex = clamp(s.char.x - 92 - i * 76, 60, 640), ey = s.char.by - 18 - (i % 2) * 16;
      const b2 = 1 + Math.sin(t * 2.3 + i * 1.7) * .035;
      sprB(art, ex, ey, s.char.h * .68 * b2, { a: .96 });
    }
    if (count > 4) {
      const bx = clamp(s.char.x - 92 - 3 * 76, 60, 640);
      rr(bx - 34, s.char.by - s.char.h * .68 - 46, 68, 40, 20, 'rgba(255,107,157,.92)', '#fff', 2);
      text('×' + count, bx, s.char.by - s.char.h * .68 - 26, 22, '#fff', 'center', 900);
    }
    // 工具由帮工自己挥（不再依赖玩家的手指）
    const tl = st === 'peel' ? 'tool-peeler' : st === 'chop' ? 'knife-chef' : 'spatula';
    const sw = Math.sin(t * 6 + phase) * .42;
    spr(tl, s.char.x - 62, s.char.by - s.char.h * .55, 74, { rot: -.5 + sw, a: .95 });
  }

  /* ---------- 前台：画面里的人 = 能不能上菜 ---------- */
  const FRONT = {
    dishX: 380, dishY: 1030,
    // 三张桌子避开上菜台、右下动作坞与底部页签，气泡与提示文字互不糊屏
    seats: [{ x: 160, by: 950, art: 'char-customer-girl' }, { x: 540, by: 950, art: 'char-customer-elder' },
            { x: 160, by: 1250, art: 'char-customer-eat' }],
  };
  /** 与 core.guestSeats() 一一对应，拖动命中哪个座位就消费哪个客人 */
  function frontSeats(core) {
    return core.guestSeats().map((g, i) => Object.assign({ index: i, wait: 0 }, FRONT.seats[i], g));
  }
  function drawFront(core, t) {
    bg('bg-dining');
    const seats = frontSeats(core);
    for (const g of seats) {
      const b = 1 + Math.sin(t * 1.8 + g.index) * .015;
      if (g.here) {
        sprB(g.art, g.x, g.by, 200 * b, { shadow: 'rgba(80,40,55,.2)', shadowBlur: 8 });
        // 头顶点单气泡：看见「想吃」，就知道这一桌可以上菜
        rr(g.x - 52, g.by - 250, 104, 46, 22, 'rgba(255,252,248,.92)', '#fff', 2);
        text('想吃', g.x, g.by - 227, 21, '#E84C82', 'center', 800);
      } else {
        // 空桌：客人正在入座，看得见等待，不会误以为卡住
        ctx.save(); ctx.setLineDash([10, 10]);
        rr(g.x - 62, g.by - 196, 124, 150, 26, 'rgba(255,240,246,.36)', 'rgba(232,76,130,.65)', 3);
        ctx.restore();
        text('入座中', g.x, g.by - 130, 20, '#fff', 'center', 800, 3);
      }
    }
    // 上菜台：托盘 + 菜（一次拖菜就是一份，不再攒进度条）
    spr('dish-stirfry', FRONT.dishX, FRONT.dishY, 132, { shadow: 'rgba(80,40,55,.25)', shadowBlur: 12 });
    if (!core.stageUsable('serve')) {
      drawLock(360, 900, '上菜收银', '升级解锁 · ' + fmt(core.unlockCost('serve')) + ' 币');
    } else {
      text('备菜 ' + core.state.stock.cook + ' 份', FRONT.dishX, FRONT.dishY - 92, 19, '#5A3B48', 'center', 800, 3);
      const noDish = core.state.stock.cook <= 0, noGuest = !core.guestHere();
      // 状态只留一行胶囊：为什么不能上菜，一眼看得懂
      const tip = (noDish ? '菜还没炒好 · 先补上游' : noGuest ? '客人正在入座…' : '拖菜给「想吃」的顾客')
        + ' · 在座 ' + core.guestHereCount() + '/' + seats.length;
      rr(FRONT.dishX - 176, FRONT.dishY + 84, 352, 62, 31, 'rgba(255,252,248,.86)', '#fff', 2);
      text(tip, FRONT.dishX, FRONT.dishY + 115, 19, '#5A3B48', 'center', 800);
      // 服务员（真人）走动
      const wx = 120 + (Math.sin(t * .6) * .5 + .5) * 480;
      sprB('char-waiter-walk', wx, 1320, 196, { shadow: 'rgba(80,40,55,.2)', shadowBlur: 8 });
      if (core.state.helpers.waiter > 1) {
        rr(wx + 62, 1130, 62, 38, 19, 'rgba(255,107,157,.92)', '#fff', 2);
        text('×' + core.state.helpers.waiter, wx + 93, 1149, 20, '#fff', 'center', 900);
      }
    }
  }

  /* ---------- 经营：店面外观真的变 ---------- */
  function drawManage(core, t) {
    const tier = core.tier;
    bg(tier.art); // 每档一张 AI 店面图，外观真的变
    // 门口等位的人真的会补进空桌，所以这里画的是实时等位人数，不是固定贴图
    const q = Math.min(8, core.guestWaiting());
    if (q > 0) text('门口等位 ' + core.guestWaiting() + ' 人 · 空桌补客更快', 360, 1010, 21, '#5A3B48', 'center', 800, 3);
    for (let i = 0; i < q; i++) {
      const x = 120 + (i % 4) * 148 + (i % 2) * 14, by = 1230 + Math.floor(i / 4) * 60;
      const art = i % 3 === 0 ? 'char-customer-girl' : i % 3 === 1 ? 'char-customer-elder' : 'char-customer-eat';
      sprB(art, x, by, 150 * (1 + Math.sin(t * 1.7 + i) * .012));
    }
  }

  /* ---------- 场景顶部的柔和遮罩，保证顶栏文字可读 ---------- */
  function topVeil() {
    const g = ctx.createLinearGradient(0, 0, 0, 360);
    g.addColorStop(0, 'rgba(255,246,249,.72)'); g.addColorStop(1, 'rgba(255,246,249,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 360);
  }

  /* ---------- 渲染器 ---------- */
  class Renderer {
    constructor(canvas, core) {
      this.canvas = canvas; this.core = core; this.t = 0; this.scene = 'kitchen';
      this.active = 'peel'; this.lastPtr = null; this.swipeDist = 0; this.frontServed = false;
      this._lastStagePct = 0; this._lastPeelQuarter = 0;
      setCtx(canvas.getContext('2d'));
      this.bind();
      this.bindCore();
    }
    bindCore() {
      const c = this.core;
      c.on('produce', e => this.onProduce(e));
      // 打工人：每完成一道工序，老板当场结工钱，金币飘在工位上方
      c.on('earn', e => {
        if (e.source !== 'manual') return;
        // 上菜发生在前台，金币别飘到后厨去
        const s = e.stage === 'serve' ? { cx: FRONT.dishX, cy: FRONT.dishY } : (ST[e.stage] || ST.peel);
        A.sfx('coin');
        float('+' + fmt(e.amount) + ' 币', s.cx, s.cy - 178, 'earn', '#FFE07A');
        burst('coin', s.cx, s.cy - 70, 3, { h: 32, life: .8 });
      });
      // 客人吃完离席：看得见「被服务走一位」，空桌随后补客
      c.on('guest', e => {
        const g = FRONT.seats[e.index];
        if (!g) return;
        float('吃好啦', g.x, g.by - 214, 'guest', '#FFF0B0');
        burst('heart', g.x, g.by - 130, 3, { h: 30, life: .8 });
      });
      c.on('unlock', e => { A.sfx('unlock'); this.celebrateConfetti(); });
      c.on('shop', () => { A.sfx('shop'); this.celebrateConfetti(); });
      c.on('collect', e => { A.sfx(e.light.rare ? 'rare' : 'coin'); float(e.msg, e.light.x, e.light.y - 40, 'light', '#FFF0B0');
        burst(e.light.rare ? 'potato-gold' : 'sparkle', e.light.x, e.light.y, e.light.rare ? 10 : 5, { h: 34, life: 1 }); });
      c.on('achievement', a => A.sfx('achieve'));
      c.on('clue', n => float('线索 ' + n + '/3', 470, 700, 'clue', '#FFC7E0'));
    }
    celebrateConfetti() {
      for (let i = 0; i < 22; i++) {
        const x = 60 + Math.random() * 600, y = -30 - Math.random() * 300;
        spawn(['ui-star', 'sparkle', 'coin', 'heart'][i % 4], x, y,
          { vx: (Math.random() - .5) * 90, vy: 160 + Math.random() * 180, g: 90, h: 30 + Math.random() * 20, life: 2.6, fade: 1 });
      }
    }
    onProduce(e) {
      const st = e.stage, s = ST[st];
      if (st === 'peel') {
        A.sfx('peel'); burst('peel-curls', s.cx, s.cy, 4, { h: 30, life: .75 });
        float('+1 削好', s.cx, s.cy - 130, 'produce-peel', '#FFF0C8');
      } else if (st === 'chop') {
        A.sfx('chop'); burst('potato-slices', s.cx, s.cy, 4, { h: 36, life: .7 });
        float('+1 切好', s.cx, s.cy - 130, 'produce-chop', '#FFF0C8');
      } else if (st === 'cook') {
        A.sfx('sizzle'); A.sfx('toss'); this.core._tossT = .45;
        burst('flying-veg', s.cx, s.cy - 30, 4, { h: 32, life: .8 });
        float('+1 菜', s.cx, s.cy - 130, 'produce-cook', '#FFD9A8');
      } else {
        A.sfx('coin'); burst('coin', 360, 980, 5, { h: 36, life: .8 });
        float('上菜 +1', 360, 900, 'produce-serve', '#FFE07A');
      }
    }

    /* --- 输入：刀真跟手 --- */
    bind() {
      const cv = this.canvas;
      const pos = e => { const r = cv.getBoundingClientRect();
        return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
      const down = e => {
        e.preventDefault(); A.start(); A.resume();
        const p = pos(e); this.lastPtr = p; this.swipeDist = 0;
        // 光点优先
        for (let i = lights.length - 1; i >= 0; i--) {
          const l = lights[i];
          if (Math.hypot(p.x - l.x, p.y - l.y) < (l.rare ? 92 : 72)) {
            lights.splice(i, 1); this.core.collectLight(l); return;
          }
        }
        if (this.scene === 'kitchen') {
          // 点选工位（未解锁不可选）
          let picked = null;
          for (const st of STAGE_ORDER) if (inSurf(st, p.x, p.y) && this.core.stageUsable(st)) picked = st;
          if (picked) { this.active = picked; knife.stage = picked; A.sfx('tick'); }
          if (!this.core.stageUsable(this.active)) this.active = 'peel';
          knife.stage = this.active;
          if (inSurf(this.active, p.x, p.y)) {
            knife.down = true; const c = clampSurf(this.active, p.x, p.y);
            knife.tx = c.x; knife.ty = c.y; knife.x = c.x; knife.y = c.y;
            cv.setPointerCapture && e.pointerId !== undefined && cv.setPointerCapture(e.pointerId);
          }
        } else if (this.scene === 'front') {
          if (Math.hypot(p.x - FRONT.dishX, p.y - FRONT.dishY) < 100 && this.core.stageUsable('serve')) {
            this.frontDrag = true; this.frontServed = false; // 一次手势只上一份
          }
        }
      };
      const move = e => {
        if (!this.lastPtr) return;
        e.preventDefault();
        const p = pos(e), d = Math.hypot(p.x - this.lastPtr.x, p.y - this.lastPtr.y);
        // 拖动扫过光点也能收集
        for (let i = lights.length - 1; i >= 0; i--) {
          const l = lights[i];
          if (Math.hypot(p.x - l.x, p.y - l.y) < 64) { lights.splice(i, 1); this.core.collectLight(l); }
        }
        if (this.scene === 'kitchen' && knife.down) {
          const c = clampSurf(this.active, p.x, p.y); // 手指滑出工位，刀也只在实物表面范围内走
          knife.tx = c.x; knife.ty = c.y; knife.x = c.x; knife.y = c.y;
          const dx = p.x - this.lastPtr.x, dy = p.y - this.lastPtr.y;
          knife.trot = clamp(Math.atan2(dy, dx) * .32, -.55, .55); // 倾角随滑动方向
          const before = this.core.workPct(this.active);
          const after = this.core.manualWork(this.active, d);
          if (d > 4) {
            if (this.active === 'peel') { if (Math.random() < .45) spawn('peel-curls', c.x, c.y, { vx: (Math.random() - .5) * 180, vy: -120 - Math.random() * 90, h: 24, life: .65 }); A.sfx('peel'); }
            else if (this.active === 'chop') { if (Math.random() < .35) spawn('potato-slices', c.x, c.y, { vx: (Math.random() - .5) * 200, vy: -140, h: 26, life: .65 }); A.sfx('chop'); }
            else { if (Math.random() < .3) spawn('flying-veg', c.x, c.y, { vx: (Math.random() - .5) * 160, vy: -150, h: 26, life: .7 }); A.sfx('sizzle'); }
          }
          // 土豆掉皮阶段变化时给一次可见反馈
          if (this.active === 'peel') {
            const q = Math.floor(after * 4);
            if (q !== this._lastPeelQuarter && q > 0) { burst('peel-curls', ST.peel.cx, ST.peel.cy, 3, { h: 28, life: .7 }); float('皮掉了', ST.peel.cx, ST.peel.cy - 150, 'peelq', '#FFE2A8'); }
            this._lastPeelQuarter = q;
          }
          this._lastStagePct = after;
        }
        if (this.frontDrag && !this.frontServed) {
          // 一次滑动 = 一份上菜：拖给谁，谁吃完离席；空桌不响应
          for (const g of frontSeats(this.core)) {
            if (!g.here) continue;
            if (Math.hypot(p.x - g.x, p.y - (g.by - 100)) < 110) {
              if (this.core.serveOnce(g.index)) {
                this.frontServed = true; // 抬手再拖才能上下一份
                if (Math.random() < .3) spawn('dish-stirfry', p.x, p.y, { vx: 0, vy: -60, h: 30, life: .6 });
              }
              break;
            }
          }
        }
        this.lastPtr = p;
      };
      const up = e => { knife.down = false; this.frontDrag = false; this.frontServed = false; this.lastPtr = null; };
      cv.addEventListener('pointerdown', down, { passive: false });
      cv.addEventListener('pointermove', move, { passive: false });
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      cv.addEventListener('pointerleave', up);
    }

    /* --- 每帧 --- */
    frame(dt) {
      this.t += dt;
      const c = this.core;
      ctx.clearRect(0, 0, W, H);
      if (this.scene === 'kitchen') this.drawKitchen();
      else if (this.scene === 'front') drawFront(c, this.t);
      else drawManage(c, this.t);
      topVeil();
      drawLights(this.t);
      drawParts(dt);
      if (this.core._tossT > 0) this.core._tossT -= dt;
      updateKnife(dt, c);
      if (this.scene === 'kitchen') drawKnife(c, this.t);
      drawFloaters(dt);
      // 屏幕轻微 trauma 震屏（买店/解锁时）
      if (this.shake > 0) { this.shake -= dt; }
    }
    drawKitchen() {
      const c = this.core;
      bg('bg-kitchen');
      // 未解锁工位显示锁定剪影 + 解锁条件，别让玩家猜锅去哪了
      if (!c.stageUsable('cook')) drawLock(ST.cook.cx, ST.cook.cy - 10, '炒菜工位', '炒锅上灶 · ' + fmt(c.unlockCost('cook')) + ' 币');
      else drawCook(c, this.t);
      if (!c.stageUsable('chop')) drawLock(ST.chop.cx, ST.chop.cy, '切菜工位', '菜刀+砧板 · ' + fmt(c.unlockCost('chop')) + ' 币');
      else drawChop(c, this.t);
      drawPeel(c, this.t);
      // 工位有人干活（未解锁不出现）
      if (c.stageUsable('cook')) drawWorker(c, 'cook', this.t);
      if (c.stageUsable('chop')) drawWorker(c, 'chop', this.t);
      // peel 工位玩家化身（小樱）一直在
      drawWorker(c, 'peel', this.t);
      // 当前工位光环（引导玩家刀在哪）
      const s = ST[this.active];
      ctx.save(); ctx.globalAlpha = .28 + Math.sin(this.t * 3) * .08;
      ctx.lineWidth = 5; ctx.strokeStyle = '#FFC24A';
      ctx.beginPath(); ctx.ellipse(s.cx, s.cy, s.surf.t === 'ell' ? s.surf.rx + 18 : s.surf.w / 2 + 18,
        s.surf.t === 'ell' ? s.surf.ry + 18 : s.surf.h / 2 + 18, 0, 0, 7); ctx.stroke(); ctx.restore();
      text('正在 ' + s.label, s.cx, s.cy - (s.surf.t === 'ell' ? s.surf.ry : s.surf.h / 2) - 34, 22, '#fff', 'center', 800, 4);
    }
    setScene(sc) {
      this.scene = sc; knife.down = false; this.lastPtr = null;
      if (sc !== 'kitchen') { knife.stage = 'peel'; }
    }
  }

  root.PotatoRenderer = { Renderer, loadAll, IMG, FILES, ST, STAGE_ORDER, CHAR_ART, lights, addLight, float, burst, spawn, parts, floaters, W, H, setCtx };
})(typeof globalThis !== 'undefined' ? globalThis : this);
