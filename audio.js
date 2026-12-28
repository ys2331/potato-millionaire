/* ============================================================
 * audio.js — 程序化音频（WebAudio，零素材）
 * 五声音阶环境乐 + 分层合成音效；首次用户手势后启动。
 * ============================================================ */
(function (root) {
  'use strict';
  const PENTA = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25]; // C D E G A C' D' E'

  class Audio {
    constructor() {
      this.ctx = null; this.master = null; this.musicGain = null; this.sfxGain = null;
      this.enabled = true; this.started = false; this._noise = null;
      this._ambTimer = null; this._step = 0; this._lastSfx = {};
    }
    start() {
      if (this.started) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { return; }
      this.started = true;
      this.master = this.ctx.createGain(); this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.16; this.musicGain.connect(this.master);
      this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.55; this.sfxGain.connect(this.master);
      // 预生成 1s 白噪声
      const len = this.ctx.sampleRate;
      this._noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this._noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._scheduleAmbient();
    }
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
    setEnabled(v) {
      this.enabled = v;
      if (this.master) this.master.gain.setTargetAtTime(v ? 0.9 : 0, this.ctx.currentTime, 0.08);
    }
    _t() { return this.ctx.currentTime; }

    _tone(freq, dur, opts = {}) {
      if (!this.ctx || !this.enabled) return;
      const t = this._t() + (opts.delay || 0);
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = opts.type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (opts.slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, opts.slide), t + dur);
      const peak = (opts.gain || 0.3);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.02, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(opts.bus || this.sfxGain);
      o.start(t); o.stop(t + dur + 0.02);
    }
    _noiseBurst(dur, opts = {}) {
      if (!this.ctx || !this.enabled || !this._noise) return;
      const t = this._t() + (opts.delay || 0);
      const s = this.ctx.createBufferSource(); s.buffer = this._noise;
      const f = this.ctx.createBiquadFilter(); f.type = opts.filter || 'bandpass';
      f.frequency.setValueAtTime(opts.freq || 1800, t);
      if (opts.freqTo) f.frequency.exponentialRampToValueAtTime(opts.freqTo, t + dur);
      f.Q.value = opts.q || 1.1;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(opts.gain || 0.22, t + Math.min(0.012, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(opts.bus || this.sfxGain);
      s.start(t); s.stop(t + dur + 0.02);
    }
    /** 限流：同一音效短时间内不重复触发 */
    _gate(key, ms) {
      const n = performance.now();
      if (this._lastSfx[key] && n - this._lastSfx[key] < ms) return false;
      this._lastSfx[key] = n; return true;
    }

    sfx(name, param) {
      if (!this.started || !this.enabled) return;
      switch (name) {
        case 'peel':   // 唰：带通噪声下滑
          if (!this._gate('peel', 90)) return;
          this._noiseBurst(0.13, { freq: 2600, freqTo: 900, gain: 0.16, q: 1.6 });
          break;
        case 'chop':   // 哒：木质短击
          if (!this._gate('chop', 90)) return;
          this._noiseBurst(0.055, { freq: 1500, freqTo: 500, gain: 0.24, filter: 'lowpass', q: 0.7 });
          this._tone(180, 0.07, { type: 'triangle', gain: 0.18, slide: 90 });
          break;
        case 'sizzle': // 呲啦：长噪声扫
          if (!this._gate('sizzle', 260)) return;
          this._noiseBurst(0.38, { freq: 700, freqTo: 3400, gain: 0.09, q: 0.6 });
          break;
        case 'toss':   // 颠勺
          this._noiseBurst(0.2, { freq: 900, freqTo: 2200, gain: 0.1, q: 0.8 });
          this._tone(320, 0.16, { type: 'triangle', gain: 0.1, slide: 520 });
          break;
        case 'coin':   // 叮：两音上行
          if (!this._gate('coin', 110)) return;
          this._tone(1046.5, 0.16, { gain: 0.16, type: 'sine' });
          this._tone(1568.0, 0.22, { gain: 0.11, type: 'sine', delay: 0.06 });
          break;
        case 'sell':
          this._tone(784, 0.13, { gain: 0.14 });
          this._tone(1046.5, 0.18, { gain: 0.13, delay: 0.07 });
          this._tone(1318.5, 0.26, { gain: 0.1, delay: 0.14 });
          break;
        case 'tick':
          this._tone(660, 0.045, { gain: 0.07, type: 'triangle' });
          break;
        case 'unlock': // 三音琶音
          [523.25, 659.25, 783.99].forEach((f, i) => this._tone(f, 0.42, { gain: 0.16, type: 'triangle', delay: i * 0.1 }));
          this._noiseBurst(0.5, { freq: 4000, freqTo: 1200, gain: 0.05, delay: 0.1 });
          break;
        case 'shop': // 钟声和弦
          [261.63, 329.63, 392, 523.25].forEach((f, i) => this._tone(f, 1.5, { gain: 0.11, type: 'sine', delay: i * 0.06 }));
          [1046.5, 1318.5].forEach((f, i) => this._tone(f, 1.1, { gain: 0.06, delay: 0.3 + i * 0.08 }));
          break;
        case 'rare': // 暴击：五音上行 + 亮铃
          PENTA.slice(0, 6).forEach((f, i) => this._tone(f * 2, 0.36, { gain: 0.1, type: 'triangle', delay: i * 0.055 }));
          this._tone(2093, 0.8, { gain: 0.08, delay: 0.32 });
          break;
        case 'achieve':
          [659.25, 880, 1046.5].forEach((f, i) => this._tone(f, 0.3, { gain: 0.11, type: 'sine', delay: i * 0.08 }));
          break;
        case 'error':
          this._tone(180, 0.12, { gain: 0.1, type: 'square', slide: 120 });
          break;
        case 'ending': // 小调→大调终止式
          [261.63, 311.13, 392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
            this._tone(f, 1.4, { gain: 0.1, type: 'triangle', delay: i * 0.22 }));
          break;
      }
    }

    /** 五声音阶环境乐：每 2.4s 一个柔和拨弦，偶尔叠一层长 pad */
    _scheduleAmbient() {
      if (!this.ctx) return;
      const play = () => {
        if (this.enabled && this.ctx.state === 'running') {
          const i = this._step % 8;
          const f = PENTA[[0, 2, 4, 3, 1, 5, 4, 2][i]];
          this._tone(f, 1.8, { gain: 0.075, type: 'sine', bus: this.musicGain });
          this._tone(f * 2, 0.9, { gain: 0.022, type: 'triangle', bus: this.musicGain, delay: 0.04 });
          if (i === 0 || i === 4) this._tone(f / 2, 3.2, { gain: 0.045, type: 'sine', bus: this.musicGain });
          this._step++;
        }
        this._ambTimer = setTimeout(play, 2400);
      };
      play();
    }
  }
  root.PotatoAudio = new Audio();
})(typeof globalThis !== 'undefined' ? globalThis : this);
