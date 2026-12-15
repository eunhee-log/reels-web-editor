/* ============================================================
   은희 숏폼 제작실 · 사운드 엔진 (Web Audio API)
   BGM 12% · 생활음 20% · 효과음 35% · 나레이션 100%
   나레이션이 있으면 생활음은 자동 OFF
   ============================================================ */
(function (global) {
  'use strict';

  var ctx = null;
  var cache = {};          // url -> Promise<AudioBuffer>
  var buffers = {};        // key -> AudioBuffer
  var current = null;      // { sources: [], stop() }

  function audioCtx() {
    if (!ctx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function urlFor(kind, name) {
    if (!name) return null;
    if (kind === 'sfx') return './assets/sfx/' + name;
    if (kind === 'ambient') return './assets/ambient/' + name;
    if (kind === 'bgm') return './assets/bgm/' + name;
    return null;
  }

  function load(kind, name) {
    var url = urlFor(kind, name);
    if (!url) return Promise.resolve(null);
    if (buffers[url]) return Promise.resolve(buffers[url]);
    if (!cache[url]) {
      cache[url] = fetch(url)
        .then(function (r) {
          if (!r.ok) throw new Error('load fail ' + url);
          return r.arrayBuffer();
        })
        .then(function (ab) { return audioCtx().decodeAudioData(ab); })
        .then(function (buf) { buffers[url] = buf; return buf; })
        .catch(function (e) { delete cache[url]; throw e; });
    }
    return cache[url];
  }

  function decodeArrayBuffer(ab) {
    return new Promise(function (resolve, reject) {
      // Safari promise 스타일 미지원 대비
      var p = audioCtx().decodeAudioData(ab, resolve, reject);
      if (p && p.then) p.then(resolve).catch(reject);
    });
  }

  /* ---------- 믹싱 레벨 계산 ---------- */
  function levels(state) {
    var a = state.audio;
    var hasNar = !!(a.narration.value && a.narration.on);
    var lv = {
      narration: hasNar ? (a.narration.gain != null ? a.narration.gain : 1.0) : 0,
      sfx: a.sfx.gain != null ? a.sfx.gain : 0.35,
      ambient: a.ambient.on ? (a.ambient.gain != null ? a.ambient.gain : 0.20) : 0,
      bgm: a.bgm.on ? (a.bgm.gain != null ? a.bgm.gain : 0.12) : 0,
      hasNarration: hasNar
    };
    // 나레이션이 있으면 생활음 자동 OFF (수동으로 켠 경우만 예외)
    if (hasNar && !a.ambient.forceOn) lv.ambient = 0;
    return lv;
  }

  /* ---------- 재생 그래프 예약 ---------- */
  function schedule(destination, state, when) {
    var c = audioCtx();
    var lv = levels(state);
    var sources = [];
    var master = c.createGain();
    master.gain.value = 0.92;
    // 마무리 리미터: 여러 소리가 겹쳐도 찢어지지 않게
    var comp = null;
    try {
      comp = c.createDynamicsCompressor();
      comp.threshold.value = -8;
      comp.knee.value = 8;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.25;
      master.connect(comp);
      comp.connect(destination);
    } catch (e) {
      master.connect(destination);
    }

    function addBuffer(buf, gainValue, opts) {
      if (!buf) return;
      var g = c.createGain();
      g.gain.value = gainValue;
      g.connect(master);
      var src = c.createBufferSource();
      src.buffer = buf;
      src.loop = !!opts.loop;
      if (opts.loop) {
        src.loopStart = 0;
        src.loopEnd = buf.duration;
      }
      src.connect(g);
      var offset = Math.min(opts.offset || 0, Math.max(0, buf.duration - 0.05));
      src.start(when + (opts.delay || 0), offset);
      if (opts.stopAt) {
        try { src.stop(opts.stopAt); } catch (e) {}
      }
      // 페이드아웃
      if (opts.fadeOut && opts.stopAt) {
        try {
          g.gain.setValueAtTime(gainValue, opts.stopAt - opts.fadeOut);
          g.gain.linearRampToValueAtTime(0.0001, opts.stopAt);
        } catch (e) {}
      }
      sources.push(src);
      return src;
    }

    var dur = state.duration;
    var endAt = when + dur;

    return Promise.all([
      state.audio.bgm.on ? load('bgm', state.audio.bgm.file).catch(function () { return null; }) : null,
      (state.audio.ambient.on && !(lv.hasNarration && !state.audio.ambient.forceOn))
        ? load('ambient', state.audio.ambient.file).catch(function () { return null; }) : null,
      Promise.all(state.audio.sfx.items.map(function (it) {
        return it.on ? load('sfx', it.file).catch(function () { return null; }) : null;
      }))
    ]).then(function (res) {
      var bgmBuf = res[0], ambBuf = res[1], sfxBufs = res[2];

      if (bgmBuf) addBuffer(bgmBuf, lv.bgm, { loop: true, stopAt: endAt, fadeOut: 0.8 });
      if (ambBuf) addBuffer(ambBuf, lv.ambient, { loop: true, stopAt: endAt, fadeOut: 0.8 });

      state.audio.sfx.items.forEach(function (it, i) {
        if (!it.on || !sfxBufs[i]) return;
        var at = Math.max(0, Math.min(it.at, dur - 0.05));
        addBuffer(sfxBufs[i], it.gain != null ? it.gain : lv.sfx, { delay: at, stopAt: endAt });
      });

      var nar = state.audio.narration;
      if (nar.value && nar.on && lv.narration > 0) {
        var delay = Math.max(0, Math.min(nar.delay || 0, dur - 0.2));
        addBuffer(nar.value, lv.narration, { delay: delay, stopAt: endAt });
      }

      return {
        master: master,
        sources: sources,
        stop: function () {
          sources.forEach(function (s) { try { s.stop(); } catch (e) {} });
          try { master.disconnect(); } catch (e) {}
        }
      };
    });
  }

  /* ---------- 미리듣기 ---------- */
  function play(state, onEnd) {
    stop();
    var c = audioCtx();
    var when = c.currentTime + 0.08;
    var handle = { sources: [], stop: function () {}, when: when };
    current = handle;
    schedule(c.destination, state, when).then(function (h) {
      if (!current || current !== handle) { h.stop(); return; }
      handle.stop = h.stop;
      handle.sources = h.sources;
    });
    return when;
  }

  function stop() {
    if (current) { try { current.stop(); } catch (e) {} }
    current = null;
  }

  /* ---------- 녹음용 스트림 목적지 ---------- */
  function createRecorderDestination() {
    var c = audioCtx();
    var dest = c.createMediaStreamDestination();
    return dest;
  }

  function startExportAudio(state) {
    var c = audioCtx();
    var dest = c.createMediaStreamDestination();
    var when = c.currentTime + 0.12;
    return schedule(dest, state, when).then(function (h) {
      h.when = when;
      h.destination = dest;
      return h;
    });
  }

  /* ---------- 마이크 녹음 ---------- */
  var rec = null;

  function startMicRecording(onTick) {
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    }).then(function (stream) {
      var mime = '';
      var cands = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', ''];
      for (var i = 0; i < cands.length; i++) {
        if (!cands[i] || (global.MediaRecorder && MediaRecorder.isTypeSupported(cands[i]))) { mime = cands[i]; break; }
      }
      var mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      var chunks = [];
      var startAt = performance.now();
      var tick = null;
      mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      var done = new Promise(function (resolve) {
        mr.onstop = function () {
          stream.getTracks().forEach(function (t) { t.stop(); });
          if (tick) clearInterval(tick);
          var blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
          blob.arrayBuffer().then(function (ab) {
            decodeArrayBuffer(ab).then(function (buf) { resolve({ blob: blob, buffer: buf }); })
              .catch(function () { resolve({ blob: blob, buffer: null }); });
          });
        };
      });
      if (onTick) tick = setInterval(function () { onTick((performance.now() - startAt) / 1000); }, 100);
      mr.start(120);
      rec = {
        rec: mr, stream: stream, elapsed: function () { return (performance.now() - startAt) / 1000; },
        stop: function () { try { mr.stop(); } catch (e) {} rec = null; return done; }
      };
      return rec;
    });
  }

  function isRecording() { return !!rec; }

  global.AudioEngine = {
    ctx: audioCtx,
    load: load,
    decodeArrayBuffer: decodeArrayBuffer,
    levels: levels,
    play: play,
    stop: stop,
    startExportAudio: startExportAudio,
    startMicRecording: startMicRecording,
    isRecording: isRecording,
    urlFor: urlFor
  };
})(window);
