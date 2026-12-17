/* ============================================================
   은희 숏폼 제작실 · 앱 로직
   ============================================================ */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- 상태 ---------- */
  var state = {
    preset: 'garden',
    duration: 8,
    res: '1080',
    kenBurns: true,
    progressBar: false,
    clips: [],
    texts: {
      badge: { text: '겨울 원예', on: true },
      title: { line1: '', line2: '', on: true, start: 0, end: 8 },
      subtitle: { text: '', on: true, start: 0.4, end: 8 },
      choices: { items: ['', '', ''], on: false, start: 0.8, end: 8 },
      cta: { text: '번호로 댓글 남겨주세요', on: false, start: 1.2, end: 8 }
    },
    style: {
      font: 'pretendard-eb',
      badgeFont: 'pretendard-eb',
      subBg: true,
      titleColor: '#ffffff',
      accent2: '#FFE033'
    },
    audio: {
      bgm: { file: 'calm_vlog_01_serene_view.mp3', on: true, gain: 0.12 },
      ambient: { file: 'rain_light_loop.mp3', on: false, gain: 0.20, forceOn: false },
      sfx: { items: [{ file: 'whoosh.wav', at: 0, gain: 0.35, on: true }], gain: 0.35 },
      narration: { value: null, on: true, gain: 1.0, delay: 0, name: '', dur: 0 }
    }
  };

  var FILES = {
    bgm: ['calm_vlog_01_serene_view.mp3', 'calm_vlog_02_a_new_life.mp3'],
    ambient: ['rain_light_loop.mp3', 'water_flow_loop.mp3'],
    sfx: ['whoosh.wav', 'pop.wav', 'click.wav', 'ding.wav', 'sparkle.wav', 'shutter.wav', 'typing.wav']
  };
  var LABEL = {
    'calm_vlog_01_serene_view.mp3': '잔잔한 브이로그 ①',
    'calm_vlog_02_a_new_life.mp3': '잔잔한 브이로그 ②',
    'rain_light_loop.mp3': '가벼운 빗소리',
    'water_flow_loop.mp3': '물 흐르는 소리',
    'whoosh.wav': '휙 (전환)', 'pop.wav': '톡 (팝)', 'click.wav': '딸깍',
    'ding.wav': '딩 (알림)', 'sparkle.wav': '반짝', 'shutter.wav': '셔터', 'typing.wav': '타이핑'
  };

  /* ---------- 분위기 4종 (버튼 하나로 전부 자동 세팅) ---------- */
  var MOODS = {
    choice: { cat: 'choice', preset: 'choice', name: '1·2·3 선택형' },
    parenting: { cat: 'parenting', preset: 'vlog', name: '감성 육아' },
    garden: { cat: 'garden', preset: 'garden', name: '원예·꿀팁' },
    living: { cat: 'living', preset: 'free', name: '살림·제품' }
  };

  var SOUND_PRESET = {
    choice: {
      bgm: { file: 'calm_vlog_01_serene_view.mp3', on: true },
      ambient: { file: 'rain_light_loop.mp3', on: false },
      sfx: [{ file: 'whoosh.wav', at: 0 }, { file: 'ding.wav', at: 0.9 }, { file: 'pop.wav', at: 2.6 }]
    },
    parenting: {
      bgm: { file: 'calm_vlog_02_a_new_life.mp3', on: true },
      ambient: { file: 'rain_light_loop.mp3', on: true },
      sfx: [{ file: 'shutter.wav', at: 0 }, { file: 'sparkle.wav', at: 1.4 }]
    },
    garden: {
      bgm: { file: 'calm_vlog_02_a_new_life.mp3', on: true },
      ambient: { file: 'water_flow_loop.mp3', on: true },
      sfx: [{ file: 'whoosh.wav', at: 0 }, { file: 'pop.wav', at: 0.6 }]
    },
    living: {
      bgm: { file: 'calm_vlog_01_serene_view.mp3', on: true },
      ambient: { file: 'rain_light_loop.mp3', on: false },
      sfx: [{ file: 'click.wav', at: 0 }, { file: 'pop.wav', at: 1.2 }]
    }
  };

  var CTA_TEXT = {
    choice: '번호로 댓글 남겨주세요',
    parenting: '댓글로 알려주세요',
    garden: '댓글로 알려주세요',
    living: '저장해두고 보세요'
  };

  var stage = $('stage');
  var gen = null;           // 현재 뽑힌 문구
  var catId = 'garden';
  var lastMood = null;      // 같은 분위기를 다시 누르면 → 다른 문구
  var playing = false, rafId = null, t0 = 0, pausedAt = 0;
  var exporting = false;
  var recHandle = null;
  var narrationBlobUrl = null;
  var lastClipIdx = -1;

  /* ---------- 토스트 ---------- */
  var toastEl = document.createElement('div');
  toastEl.className = 'toast';
  document.body.appendChild(toastEl);
  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 2100);
  }

  /* ---------- 클립보드 ---------- */
  function copyText(text, okMsg) {
    var done = function () { toast(okMsg || '복사했어요 ✅'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else { fallback(); }
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        done();
      } catch (e) { toast('복사가 막혔어요. 길게 눌러서 직접 복사해 주세요'); }
    }
  }

  /* ---------- 렌더 ---------- */
  function draw(t) {
    Renderer.drawFrame(stage, state, t);
  }

  function currentT() {
    if (!playing) return pausedAt;
    return Math.min(state.duration, (performance.now() - t0) / 1000);
  }

  function tick() {
    if (!playing) return;
    var t = currentT();
    if (t >= state.duration) {
      draw(state.duration);
      stopPlay();
      pausedAt = 0;
      setSeek(0);
      $('timeLabel').textContent = '0.0 / ' + state.duration.toFixed(1) + '초';
      return;
    }
    syncVideos(t);
    draw(t);
    setSeek(t);
    $('timeLabel').textContent = t.toFixed(1) + ' / ' + state.duration.toFixed(1) + '초';
    rafId = requestAnimationFrame(tick);
  }

  function syncVideos(t) {
    var n = state.clips.length;
    if (!n) return;
    var per = state.duration / n;
    var idx = Math.min(n - 1, Math.floor(t / per));
    if (idx !== lastClipIdx) {
      lastClipIdx = idx;
      state.clips.forEach(function (c, i) {
        if (c.type !== 'video') return;
        if (i === idx) {
          try { c.el.currentTime = 0; } catch (e) {}
          c.el.play().catch(function () {});
        } else {
          try { c.el.pause(); } catch (e) {}
        }
      });
    } else {
      state.clips.forEach(function (c, i) {
        if (c.type === 'video' && i === idx && c.el.paused) c.el.play().catch(function () {});
      });
    }
  }

  function startPlay() {
    if (!state.clips.length) { toast('먼저 1번에서 사진이나 영상을 넣어주세요'); return; }
    if (playing) return;
    if (pausedAt >= state.duration - 0.05) pausedAt = 0;
    playing = true;
    lastClipIdx = -1;
    t0 = performance.now() - pausedAt * 1000;
    try { AudioEngine.play(state); } catch (e) {}
    rafId = requestAnimationFrame(tick);
  }

  function stopPlay() {
    playing = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    try { AudioEngine.stop(); } catch (e) {}
    state.clips.forEach(function (c) { if (c.type === 'video') { try { c.el.pause(); } catch (e) {} } });
  }

  function setSeek(v) {
    var s = $('seek');
    if (s) s.value = v;
  }

  function seekTo(v) {
    pausedAt = Math.max(0, Math.min(state.duration, v));
    if (playing) { t0 = performance.now() - pausedAt * 1000; lastClipIdx = -1; }
    draw(pausedAt);
    $('timeLabel').textContent = pausedAt.toFixed(1) + ' / ' + state.duration.toFixed(1) + '초';
  }

  /* ---------- 미디어 ---------- */
  var clipSeq = 0;

  function addFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return;
    var before = state.clips.length;
    files.forEach(function (f) {
      var isVideo = (f.type || '').indexOf('video') === 0;
      var url = URL.createObjectURL(f);
      var item = { id: ++clipSeq, type: isVideo ? 'video' : 'image', url: url, el: null, name: f.name, step: '', sub: '' };
      if (isVideo) {
        var v = document.createElement('video');
        v.src = url; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', '');
        v.preload = 'auto';
        v.onloadeddata = function () { refreshMedia(); };
        item.el = v;
      } else {
        var img = new Image();
        img.onload = function () { refreshMedia(); };
        img.src = url;
        item.el = img;
      }
      state.clips.push(item);
    });
    refreshMedia();
    if (before === 0 && files.length) toast(files.length + '개 넣었어요. 아래 3번에서 문구도 뽑아보세요 ✨');
  }

  function addDemoImages() {
    var names = ['demo_03_snow.jpg', 'demo_05_beach.jpg', 'demo_02_field.jpg'];
    names.forEach(function (n) {
      var img = new Image();
      var item = { id: ++clipSeq, type: 'image', url: './assets/demo/' + n, el: img, name: n, step: '', sub: '' };
      img.onload = function () { refreshMedia(); };
      img.src = item.url;
      state.clips.push(item);
    });
    refreshMedia();
  }

  function refreshMedia() {
    var strip = $('mediaStrip');
    strip.innerHTML = '';
    state.clips.forEach(function (c, i) {
      var d = document.createElement('div');
      d.className = 'thumb';
      if (c.type === 'image') {
        var im = document.createElement('img');
        im.src = c.url; im.alt = '';
        d.appendChild(im);
      } else {
        var vv = document.createElement('video');
        vv.src = c.url; vv.muted = true; vv.playsInline = true;
        d.appendChild(vv);
      }
      var idx = document.createElement('span');
      idx.className = 'idx';
      idx.textContent = (i + 1) + (c.type === 'video' ? ' ▶' : '');
      d.appendChild(idx);
      var del = document.createElement('button');
      del.className = 'del'; del.type = 'button'; del.textContent = '×'; del.title = '빼기';
      del.onclick = function (e) {
        e.stopPropagation();
        state.clips.splice(i, 1);
        refreshMedia();
      };
      d.appendChild(del);
      if (state.clips.length > 1) {
        var mv = document.createElement('div');
        mv.className = 'mv';
        var l = document.createElement('button');
        l.type = 'button'; l.textContent = '‹';
        l.onclick = function (e) { e.stopPropagation(); move(i, -1); };
        var r = document.createElement('button');
        r.type = 'button'; r.textContent = '›';
        r.onclick = function (e) { e.stopPropagation(); move(i, 1); };
        mv.appendChild(l); mv.appendChild(r);
        d.appendChild(mv);
      }
      strip.appendChild(d);
    });

    $('stageHint').style.display = state.clips.length ? 'none' : 'flex';
    renderStepInputs();
    draw(pausedAt);
    updateTimeLabel();
  }

  function move(i, dir) {
    var j = i + dir;
    if (j < 0 || j >= state.clips.length) return;
    var tmp = state.clips[i];
    state.clips[i] = state.clips[j];
    state.clips[j] = tmp;
    refreshMedia();
  }

  function updateTimeLabel() {
    $('timeLabel').textContent = pausedAt.toFixed(1) + ' / ' + state.duration.toFixed(1) + '초';
    var se = $('seek'); if (se) se.max = state.duration;
  }

  /* ---------- 프리셋 ---------- */
  function setPreset(p, silent) {
    state.preset = p;
    Array.prototype.forEach.call(document.querySelectorAll('#presetGrid .preset'), function (b) {
      b.classList.toggle('on', b.dataset.p === p);
    });
    if (p === 'choice') {
      state.texts.choices.on = true;
      state.texts.cta.on = true;
      if (!state.texts.cta.text) state.texts.cta.text = '번호로 댓글 남겨주세요';
    } else if (p === 'vlog') {
      state.texts.choices.on = false;
      state.texts.cta.on = false;
    } else if (p === 'garden') {
      state.texts.choices.on = false;
      state.texts.cta.on = true;
    } else if (p === 'zipnunu') {
      // 상단 배지·제목·버튼 없이, 하단 1/3에 단계 배지 + 2줄 테두리 자막만
      state.texts.badge.on = false;
      state.texts.title.on = false;
      state.texts.choices.on = false;
      state.texts.cta.on = false;
      state.texts.subtitle.on = true;
      state.texts.subtitle.start = 0;
      state.texts.subtitle.end = state.duration;
      state.style.subBg = false;
      if (!silent) state.style.font = 'pretendard-b';
    }
    syncTextInputs();
    renderStepInputs();
    draw(pausedAt);
    if (!silent) toast('프리셋 적용: ' + presetName(p));
  }
  function presetName(p) {
    return ({ choice: '1·2·3 선택형', vlog: '육아·감성 브이로그', garden: '모아꿀 원예·정보', free: '자유 편집', zipnunu: '집누누형 (단계배지+2줄자막)' })[p] || p;
  }

  /* ---------- 집누누형: 컷별 단계 배지 · 자막 입력 ---------- */
  function renderStepInputs() {
    var box = $('stepBox'), list = $('stepList');
    if (!box || !list) return;
    box.hidden = !(state.preset === 'zipnunu' && state.clips.length);
    if (box.hidden) return;
    list.innerHTML = '';
    state.clips.forEach(function (c, i) {
      var row = document.createElement('div');
      row.className = 'step-row';
      var n = document.createElement('span');
      n.className = 'step-n';
      n.textContent = (i + 1) + '컷';
      var inp = document.createElement('input');
      inp.type = 'text';
      inp.value = c.step || '';
      inp.placeholder = i === 0 ? '단계 배지 · 예: 1. 남은 샴푸' : (i === 1 ? '단계 배지 · 예: 2. 펌프 분리' : '단계 배지 · 예: ' + (i + 1) + '. 다음 단계');
      inp.oninput = function () { c.step = inp.value; draw(pausedAt); };
      row.appendChild(n);
      row.appendChild(inp);
      list.appendChild(row);

      var srow = document.createElement('div');
      srow.className = 'step-row sub';
      var sn = document.createElement('span');
      sn.className = 'step-n';
      sn.textContent = '자막';
      var st = document.createElement('textarea');
      st.rows = 2;
      st.spellcheck = false;
      st.value = c.sub || '';
      st.placeholder = '이 컷 자막 2줄 (엔터로 줄바꿈 · 비우면 아래 하단 자막 그대로)';
      st.oninput = function () { c.sub = st.value; draw(pausedAt); };
      srow.appendChild(sn);
      srow.appendChild(st);
      list.appendChild(srow);
    });
  }

  /* ---------- 문구 엔진 ---------- */
  function buildCatChips() {
    var box = $('catChips');
    box.innerHTML = '';
    CopyEngine.CATEGORIES.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.dataset.c = c.id;
      b.textContent = c.emoji + ' ' + c.name;
      b.onclick = function () {
        catId = c.id;
        lastMood = null;
        updateCatChips();
      };
      box.appendChild(b);
    });
    updateCatChips();
  }

  function updateCatChips() {
    Array.prototype.forEach.call($('catChips').children, function (x) {
      x.classList.toggle('on', x.dataset.c === catId);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#moodGrid .mood'), function (b) {
      var m = MOODS[b.dataset.m];
      b.classList.toggle('on', !!m && m.cat === catId);
    });
  }

  function runGenerate(isReroll, quiet) {
    var kw = $('kwInput').value.trim();
    var hits = CopyEngine.privacyHits(kw);
    if (hits.length) {
      $('privacyHint').hidden = false;
      $('privacyWords').textContent = hits.join(', ');
    } else {
      $('privacyHint').hidden = true;
    }

    gen = CopyEngine.generate(catId, kw, { mixOutro: true });
    $('genResult').hidden = false;

    $('gBadge').value = gen.badge || '';
    $('gTitle1').value = gen.title1 || '';
    $('gTitle2').value = gen.title2 || '';
    $('gSub').value = gen.subtitle || '';
    $('choiceBox').hidden = !gen.choices;
    if (gen.choices) {
      $('gCh1').value = gen.choices[0] || '';
      $('gCh2').value = gen.choices[1] || '';
      $('gCh3').value = gen.choices[2] || '';
    }
    $('gCaption').value = CopyEngine.captionText(gen);
    $('gNarr').value = CopyEngine.narrationText(gen);

    applyGenerated();
    renderCapcut();
    if (quiet) return;
    if (isReroll) toast('다른 조합으로 바꿨어요 🎲');
    else toast('문구·멘트 다 뽑았어요 ✨');
  }

  /* ---------- 분위기 버튼 → 문구·자막·사운드 한 번에 ---------- */
  function applySoundPreset(moodId) {
    var s = SOUND_PRESET[moodId];
    if (!s) return;
    state.audio.bgm.file = s.bgm.file;
    state.audio.bgm.on = s.bgm.on;
    state.audio.bgm.gain = 0.12;
    state.audio.ambient.file = s.ambient.file;
    state.audio.ambient.on = s.ambient.on;
    state.audio.ambient.forceOn = false;
    state.audio.ambient.gain = 0.20;
    state.audio.sfx.gain = 0.35;
    state.audio.sfx.items = s.sfx.map(function (x) {
      return {
        file: x.file,
        at: Math.min(x.at, Math.max(0, state.duration - 0.2)),
        gain: 0.35,
        on: true
      };
    });

    fillSelect($('bgmSel'), FILES.bgm, state.audio.bgm.file);
    fillSelect($('ambSel'), FILES.ambient, state.audio.ambient.file);
    $('bgmOn').checked = state.audio.bgm.on;
    $('bgmGain').value = 12; $('bgmGainVal').textContent = '12%';
    $('ambOn').checked = state.audio.ambient.on;
    $('ambGain').value = 20; $('ambGainVal').textContent = '20%';
    $('sfxGain').value = 35; $('sfxGainVal').textContent = '35%';
    renderSfx();
    updateMixNote();
  }

  function applyMood(moodId) {
    var m = MOODS[moodId];
    if (!m) return;
    var same = (lastMood === moodId);
    catId = m.cat;
    lastMood = moodId;
    updateCatChips();
    setPreset(m.preset, true);
    state.texts.cta.text = CTA_TEXT[moodId] || state.texts.cta.text;
    runGenerate(same, true);
    applySoundPreset(moodId);

    if (!state.clips.length) {
      toast('사진을 먼저 올려주세요 📷 문구는 미리 뽑아뒀어요');
      return;
    }
    toast(same ? '같은 분위기로 다른 문구 뽑았어요 🎲' : m.name + ' 분위기로 전부 세팅! 이대로 재생돼요 ✨');
    pausedAt = 0;
    if (playing) stopPlay();
    setTimeout(startPlay, 140);
  }

  function applyGenerated() {
    if (!gen) return;
    var t = state.texts;
    t.badge.text = $('gBadge').value;
    t.title.line1 = $('gTitle1').value;
    t.title.line2 = $('gTitle2').value;
    t.subtitle.text = $('gSub').value;
    if (gen.choices) {
      t.choices.items = [$('gCh1').value, $('gCh2').value, $('gCh3').value];
    }
    if (gen.preset && gen.preset !== state.preset && state.preset !== 'zipnunu') {
      setPreset(gen.preset, true);
    } else {
      syncTextInputs();
      draw(pausedAt);
    }
    // 자막 시간: 제목은 0초부터, 자막은 살짝 늦게
    t.title.start = 0;
    t.title.end = state.duration;
    t.subtitle.start = Math.min(0.4, state.duration * 0.1);
    t.subtitle.end = state.duration;
    t.choices.start = Math.min(0.8, state.duration * 0.15);
    t.choices.end = state.duration;
    t.cta.start = Math.min(1.2, state.duration * 0.2);
    t.cta.end = state.duration;
    syncTextInputs();
    draw(pausedAt);
  }

  /* ---------- 캡컷용 대본 ---------- */
  var capcutState = { lines: [], timeline: [] };

  function renderCapcut() {
    if (!gen) return;
    var lines = CopyEngine.capcutLines(gen);
    var tl = CopyEngine.capcutTimeline(lines);
    capcutState = { lines: lines, timeline: tl };

    var box = $('capcutList');
    box.innerHTML = '';
    tl.forEach(function (it, i) {
      var row = document.createElement('div');
      row.className = 'cc-row';
      var n = document.createElement('span');
      n.className = 'cc-n'; n.textContent = String(i + 1);
      var t = document.createElement('span');
      t.className = 'cc-t';
      t.textContent = it.start.toFixed(1) + '~' + it.end.toFixed(1) + '초';
      var x = document.createElement('span');
      x.className = 'cc-x'; x.textContent = it.text;
      row.appendChild(n); row.appendChild(t); row.appendChild(x);
      box.appendChild(row);
    });

    var total = tl.length ? tl[tl.length - 1].end : 0;
    var fit = $('capcutFit');
    if (total > state.duration + 0.3) {
      fit.hidden = false;
      fit.innerHTML = '이 대본은 약 <b>' + total.toFixed(1) + '초</b> 분량이에요. 지금 영상은 ' +
        state.duration + '초라서 조금 빠듯해요 — 세부 조정에서 길이를 늘리면 싱크가 편해져요.';
    } else {
      fit.hidden = true;
    }
  }

  function capcutCopyText() {
    return capcutState.lines.join('\n');
  }

  function downloadCapcut() {
    if (!capcutState.lines.length) { toast('먼저 STEP 2에서 분위기를 골라주세요'); return; }
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    var ds = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
    var blob = new Blob([capcutCopyText()], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = '나레이션_대본_' + ds + '.txt';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast('대본 파일 저장했어요 ⬇️');
  }

  /* ---------- 텍스트 입력 동기화 ---------- */
  function syncTextInputs() {
    var t = state.texts;
    $('badgeText').value = t.badge.text || '';
    $('title1').value = t.title.line1 || '';
    $('title2').value = t.title.line2 || '';
    $('subText').value = t.subtitle.text || '';
    $('ctaText').value = t.cta.text || '';
    $('onBadge').checked = t.badge.on;
    $('onTitle').checked = t.title.on;
    $('onSub').checked = t.subtitle.on;
    $('onChoices').checked = t.choices.on;
    $('onCta').checked = t.cta.on;
    $('subBg').checked = state.style.subBg !== false;
    $('progressBar').checked = !!state.progressBar;
    $('kenBurns').checked = !!state.kenBurns;
    $('subStart').value = t.subtitle.start;
    $('subEnd').value = t.subtitle.end;
    $('subStartVal').textContent = (+t.subtitle.start).toFixed(1) + '초';
    $('subEndVal').textContent = (+t.subtitle.end).toFixed(1) + '초';
    $('fontSel').value = state.style.font;
  }

  /* ---------- 사운드 UI ---------- */
  function fillSelect(sel, list, current) {
    sel.innerHTML = '';
    list.forEach(function (f) {
      var o = document.createElement('option');
      o.value = f;
      o.textContent = LABEL[f] || f;
      if (f === current) o.selected = true;
      sel.appendChild(o);
    });
  }

  function renderSfx() {
    var box = $('sfxList');
    box.innerHTML = '';
    state.audio.sfx.items.forEach(function (it, i) {
      var row = document.createElement('div');
      row.className = 'sfx-item';

      var on = document.createElement('input');
      on.type = 'checkbox'; on.checked = it.on !== false;
      on.onchange = function () { it.on = on.checked; };

      var sel = document.createElement('select');
      FILES.sfx.forEach(function (f) {
        var o = document.createElement('option');
        o.value = f; o.textContent = LABEL[f] || f;
        if (f === it.file) o.selected = true;
        sel.appendChild(o);
      });
      sel.onchange = function () { it.file = sel.value; };

      var atWrap = document.createElement('div');
      atWrap.className = 'at';
      var at = document.createElement('input');
      at.type = 'number'; at.min = 0; at.max = state.duration; at.step = 0.1; at.value = it.at;
      at.onchange = function () { it.at = Math.max(0, Math.min(state.duration - 0.1, +at.value || 0)); };
      atWrap.appendChild(at);
      var unit = document.createElement('span');
      unit.textContent = '초';
      atWrap.appendChild(unit);

      var del = document.createElement('button');
      del.className = 'mini'; del.type = 'button'; del.textContent = '×';
      del.onclick = function () {
        state.audio.sfx.items.splice(i, 1);
        renderSfx();
      };

      row.appendChild(on);
      row.appendChild(sel);
      row.appendChild(atWrap);
      row.appendChild(del);
      box.appendChild(row);
    });
  }

  function updateMixNote() {
    var lv = AudioEngine.levels(state);
    $('ambNote').hidden = !(lv.hasNarration && !state.audio.ambient.forceOn);
    var mn = $('mixNote');
    if (mn) mn.style.opacity = 1;
  }

  /* ---------- 나레이션 ---------- */
  function setNarration(buffer, name) {
    var a = state.audio.narration;
    a.value = buffer;
    a.name = name || '나레이션';
    a.dur = buffer ? buffer.duration : 0;
    a.on = true;
    $('narrBox').hidden = !buffer;
    if (buffer) {
      $('narrName').textContent = a.name;
      $('narrDur').textContent = a.dur.toFixed(1) + '초';
      $('narrOn').checked = true;
    }
    updateMixNote();
  }

  function startRec() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('이 브라우저는 녹음을 지원하지 않아요. 파일로 올려주세요');
      return;
    }
    stopPlay();
    AudioEngine.startMicRecording(function (sec) {
      $('recClock').textContent = sec.toFixed(1);
    }).then(function (h) {
      recHandle = h;
      $('btnRec').disabled = true;
      $('btnRecStop').disabled = false;
      $('recTime').hidden = false;
      toast('녹음 시작! 대본을 읽어주세요 🎙️');
    }).catch(function (err) {
      $('recTime').hidden = true;
      var msg = '녹음을 시작할 수 없어요.';
      if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) msg = '마이크 권한을 허용해 주세요 🎙️';
      else if (err && err.name === 'NotFoundError') msg = '마이크를 찾지 못했어요. 파일로 올려주세요';
      toast(msg);
    });
  }

  function stopRec() {
    if (!recHandle) return;
    var h = recHandle;
    recHandle = null;
    $('btnRec').disabled = false;
    $('btnRecStop').disabled = true;
    $('recTime').hidden = true;
    h.stop().then(function (res) {
      if (!res.buffer) { toast('녹음은 됐지만 분석에 실패했어요. 파일로 올려주세요'); return; }
      setNarration(res.buffer, '내 목소리');
      toast('녹음 완료! ' + res.buffer.duration.toFixed(1) + '초');
    });
  }

  function loadNarrationFile(file) {
    var fr = new FileReader();
    fr.onload = function () {
      AudioEngine.decodeArrayBuffer(fr.result).then(function (buf) {
        setNarration(buf, file.name.replace(/\.[^.]+$/, ''));
        toast('나레이션 올렸어요 🎧 ' + buf.duration.toFixed(1) + '초');
      }).catch(function () {
        toast('이 파일은 브라우저에서 읽을 수 없어요. mp3나 wav로 바꿔주세요');
      });
    };
    fr.readAsArrayBuffer(file);
  }

  /* ---------- 내보내기 ---------- */
  function pickMime() {
    if (!window.MediaRecorder) return null;
    // H.264/AAC MP4는 코덱을 명시한 형식만 인정 (vp9-in-mp4 같은 깨진 파일 방지)
    var MP4 = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1.42001E,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4;codecs=avc1.42E01E'
    ];
    var WEBM = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    var i;
    for (i = 0; i < MP4.length; i++) {
      try { if (MediaRecorder.isTypeSupported(MP4[i])) return MP4[i]; } catch (e) {}
    }
    for (i = 0; i < WEBM.length; i++) {
      try { if (MediaRecorder.isTypeSupported(WEBM[i])) return WEBM[i]; } catch (e) {}
    }
    return '';
  }

  function showFormatHint() {
    var m = pickMime();
    var el = $('fmtNote');
    if (!el) return;
    if (!m) {
      el.textContent = '이 브라우저는 영상 녹화를 지원하지 않아요. Chrome이나 Edge로 열어주세요.';
      return;
    }
    el.innerHTML = m.indexOf('mp4') >= 0
      ? '이 브라우저는 <b>MP4(인스타·클립 바로 업로드 가능)</b>로 저장돼요 ✅'
      : '이 브라우저는 <b>WebM</b>으로 저장돼요. 인스타·클립에 올리려면 MP4로 변환이 필요해요. (Chrome·Edge 최신 버전에서는 MP4로 저장됩니다)';
  }

  function stamp() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes());
  }

  function exportVideo() {
    if (exporting) return;
    if (!state.clips.length) { toast('먼저 사진이나 영상을 넣어주세요'); return; }
    if (!window.MediaRecorder) { toast('이 브라우저는 영상 녹화를 지원하지 않아요. Chrome으로 열어주세요'); return; }
    stopPlay();

    var mime = pickMime();
    if (mime === null) { toast('이 브라우저는 영상 녹화를 지원하지 않아요'); return; }

    var W = state.res === '720' ? 720 : 1080;
    var H = Math.round(W * 16 / 9);
    var cvs = document.createElement('canvas');
    cvs.width = W; cvs.height = H;
    cvs.style.position = 'fixed';
    cvs.style.left = '-9999px';
    cvs.style.top = '0';
    document.body.appendChild(cvs);

    exporting = true;
    $('btnExport').disabled = true;
    $('btnExport2').disabled = true;
    $('expBar').hidden = false;
    $('expFill').style.width = '0%';
    $('expNote').textContent = '녹화 준비 중…';
    $('expResult').hidden = true;

    // 스트림은 실제 화면에 그려지는 캔버스여야 확실히 잡힌다
    var stream = cvs.captureStream(30);
    var audioHandle = null;

    Promise.resolve()
      .then(function () { return AudioEngine.startExportAudio(state); })
      .catch(function () { return null; })
      .then(function (h) {
        audioHandle = h;
        var tracks = stream.getVideoTracks().slice();
        if (h && h.destination && h.destination.stream) {
          h.destination.stream.getAudioTracks().forEach(function (t) { tracks.push(t); });
        }
        var mixed = new MediaStream(tracks);
        var rec;
        try {
          rec = new MediaRecorder(mixed, {
            mimeType: mime || undefined,
            videoBitsPerSecond: W >= 1080 ? 9000000 : 5000000
          });
        } catch (e) {
          rec = new MediaRecorder(mixed);
        }
        var chunks = [];
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        var stopped = new Promise(function (res) { rec.onstop = res; });

        var startWall = h ? (performance.now() + (h.when - AudioEngine.ctx().currentTime) * 1000) : performance.now();

        rec.start(250);

        var lastIdx = -1;
        function frame() {
          var t = Math.max(0, (performance.now() - startWall) / 1000);
          var n = state.clips.length;
          var per = state.duration / n;
          var idx = Math.min(n - 1, Math.floor(t / per));
          if (idx !== lastIdx) {
            lastIdx = idx;
            state.clips.forEach(function (c, i) {
              if (c.type !== 'video') return;
              if (i === idx) { try { c.el.currentTime = 0; } catch (e) {} c.el.play().catch(function () {}); }
              else { try { c.el.pause(); } catch (e) {} }
            });
          }
          Renderer.drawFrame(cvs, state, Math.min(t, state.duration));
          $('expFill').style.width = Math.min(100, (t / state.duration) * 100).toFixed(1) + '%';
          $('expNote').textContent = '녹화 중… ' + Math.min(state.duration, t).toFixed(1) + ' / ' + state.duration.toFixed(0) + '초 (창을 닫지 마세요)';

          if (t >= state.duration + 0.12) {
            try { rec.stop(); } catch (e) {}
            return;
          }
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);

        stopped.then(function () {
          if (audioHandle) { try { audioHandle.stop(); } catch (e) {} }
          state.clips.forEach(function (c) { if (c.type === 'video') { try { c.el.pause(); } catch (e) {} } });

          var type = rec.mimeType || mime || 'video/webm';
          var blob = new Blob(chunks, { type: type });
          var ext = type.indexOf('mp4') >= 0 ? 'mp4' : 'webm';
          var name = 'eunhee_reels_' + stamp() + '.' + ext;

          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url; a.download = name;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);

          var box = $('expResult');
          box.innerHTML = '';
          var dl = document.createElement('a');
          dl.href = url; dl.download = name;
          dl.textContent = '⬇️ ' + name + ' 다시 저장';
          box.appendChild(dl);

          var pv = document.createElement('video');
          pv.src = url; pv.controls = true; pv.playsInline = true;
          box.appendChild(pv);
          box.hidden = false;

          $('expNote').textContent = '완료! ' + ext.toUpperCase() + ' · ' + (blob.size / 1048576).toFixed(1) + 'MB · ' + state.duration.toFixed(0) + '초';
          toast('영상 뽑았어요 🎬 ' + ext.toUpperCase() + '로 저장됐어요');

          exporting = false;
          $('btnExport').disabled = false;
          $('btnExport2').disabled = false;
          cvs.remove();
        });
      })
      .catch(function (err) {
        exporting = false;
        $('btnExport').disabled = false;
        $('btnExport2').disabled = false;
        cvs.remove();
        $('expNote').textContent = '녹화가 중간에 멈췄어요. 다시 시도해 주세요.';
        toast('녹화 실패: ' + (err && err.message ? err.message : '알 수 없는 오류'));
      });
  }

  /* ---------- 저장/복원 ---------- */
  var SAVE_KEY = 'eunhee-reels-studio-v1';

  function saveSettings() {
    var copy = {
      preset: state.preset,
      duration: state.duration,
      res: state.res,
      kenBurns: state.kenBurns,
      progressBar: state.progressBar,
      texts: state.texts,
      style: state.style,
      audio: {
        bgm: state.audio.bgm,
        ambient: state.audio.ambient,
        sfx: state.audio.sfx
      }
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(copy));
      $('saveNote').textContent = '저장했어요. 이 브라우저에서 다시 열면 문구·설정이 그대로 살아나요. (사진·녹음 파일은 다시 넣어야 해요)';
      toast('설정 저장 완료 💾');
    } catch (e) {
      $('saveNote').textContent = '저장 공간이 부족해 저장하지 못했어요.';
    }
  }

  function restoreSettings() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (d.preset) state.preset = d.preset;
      if (d.duration) state.duration = d.duration;
      if (d.res) state.res = d.res;
      if (typeof d.kenBurns === 'boolean') state.kenBurns = d.kenBurns;
      if (typeof d.progressBar === 'boolean') state.progressBar = d.progressBar;
      if (d.texts) state.texts = d.texts;
      if (d.style) state.style = d.style;
      if (d.audio) {
        if (d.audio.bgm) state.audio.bgm = d.audio.bgm;
        if (d.audio.ambient) state.audio.ambient = d.audio.ambient;
        if (d.audio.sfx) state.audio.sfx = d.audio.sfx;
      }
      $('saveNote').textContent = '지난번에 저장한 설정을 불러왔어요.';
    } catch (e) {}
  }

  /* ---------- 초기화 ---------- */
  function init() {
    restoreSettings();

    // 폰트 목록
    Renderer.FONTS.forEach(function (f) {
      var o = document.createElement('option');
      o.value = f.id; o.textContent = f.name;
      if (f.id === state.style.font) o.selected = true;
      $('fontSel').appendChild(o);
    });
    Renderer.loadFont(state.style.font);

    // 프리셋
    Array.prototype.forEach.call(document.querySelectorAll('#presetGrid .preset'), function (b) {
      b.onclick = function () { setPreset(b.dataset.p); };
    });

    buildCatChips();

    // 길이 칩
    Array.prototype.forEach.call(document.querySelectorAll('#durationChips .chip'), function (b) {
      b.onclick = function () {
        state.duration = +b.dataset.d;
        Array.prototype.forEach.call(document.querySelectorAll('#durationChips .chip'), function (x) {
          x.classList.toggle('on', x === b);
        });
        state.texts.title.end = state.duration;
        state.texts.subtitle.end = state.duration;
        state.texts.choices.end = state.duration;
        state.texts.cta.end = state.duration;
        $('subEnd').max = state.duration;
        updateTimeLabel();
        syncTextInputs();
        draw(pausedAt);
        renderCapcut();
      };
    });
    Array.prototype.forEach.call(document.querySelectorAll('#durationChips .chip'), function (x) {
      x.classList.toggle('on', +x.dataset.d === state.duration);
    });

    // 화질 칩
    Array.prototype.forEach.call(document.querySelectorAll('#resChips .chip'), function (b) {
      b.onclick = function () {
        state.res = b.dataset.r;
        Array.prototype.forEach.call(document.querySelectorAll('#resChips .chip'), function (x) {
          x.classList.toggle('on', x === b);
        });
      };
    });
    Array.prototype.forEach.call(document.querySelectorAll('#resChips .chip'), function (x) {
      x.classList.toggle('on', x.dataset.r === state.res);
    });

    // 미디어
    $('fileMedia').onchange = function (e) { addFiles(e.target.files); e.target.value = ''; };
    $('btnDemo').onclick = function () { addDemoImages(); toast('예시 사진 3장 넣었어요'); };

    // 재생
    $('btnPlay').onclick = startPlay;
    $('btnPause').onclick = function () { pausedAt = currentT(); stopPlay(); };
    $('btnReplay').onclick = function () { stopPlay(); pausedAt = 0; draw(0); updateTimeLabel(); startPlay(); };
    var se = $('seek');
    if (se) se.oninput = function (e) { seekTo(+e.target.value); };

    // 분위기 버튼
    Array.prototype.forEach.call(document.querySelectorAll('#moodGrid .mood'), function (b) {
      b.onclick = function () { applyMood(b.dataset.m); };
    });

    // 캡션 복사 (간단 화면 / 하단 바)
    var copyCaption = function () {
      if (!gen) {
        toast('STEP 2에서 분위기를 먼저 골라주세요');
        return;
      }
      copyText($('gCaption').value || CopyEngine.captionText(gen), '인스타 캡션 복사됐어요 📋');
    };
    $('btnCopyCapSimple').onclick = copyCaption;
    $('btnCopyCap2').onclick = copyCaption;

    // 캡컷용 대본
    $('btnCapcut').onclick = function () {
      if (!capcutState.lines.length) { toast('STEP 2에서 분위기를 먼저 골라주세요'); return; }
      copyText(capcutCopyText(), '캡컷 → 텍스트 → 자동 자막 / 텍스트 음성 변환에 붙여넣으세요');
    };
    $('btnCapcutTxt').onclick = downloadCapcut;

    // 문구 생성
    $('btnGen').onclick = function () { runGenerate(false); };
    $('btnReroll').onclick = function () { runGenerate(true); };
    $('btnApply').onclick = function () { applyGenerated(); toast('영상에 적용했어요'); };
    $('btnCopyCap').onclick = function () { copyText($('gCaption').value, '캡션 복사됐어요 📋'); };
    $('btnCopyNarr').onclick = function () { copyText($('gNarr').value, '대본 복사됐어요 📋'); };

    // 생성 결과 → 텍스트 즉시 반영
    ['gBadge', 'gTitle1', 'gTitle2', 'gSub', 'gCh1', 'gCh2', 'gCh3'].forEach(function (id) {
      $(id).oninput = function () { applyGenerated(); };
    });

    // 자막·디자인
    $('fontSel').onchange = function () {
      state.style.font = $('fontSel').value;
      Renderer.loadFont(state.style.font).then(function () { draw(pausedAt); });
    };
    $('badgeText').oninput = function () { state.texts.badge.text = this.value; draw(pausedAt); };
    $('title1').oninput = function () { state.texts.title.line1 = this.value; draw(pausedAt); };
    $('title2').oninput = function () { state.texts.title.line2 = this.value; draw(pausedAt); };
    $('subText').oninput = function () { state.texts.subtitle.text = this.value; draw(pausedAt); };
    $('ctaText').oninput = function () { state.texts.cta.text = this.value; draw(pausedAt); };
    $('onBadge').onchange = function () { state.texts.badge.on = this.checked; draw(pausedAt); };
    $('onTitle').onchange = function () { state.texts.title.on = this.checked; draw(pausedAt); };
    $('onSub').onchange = function () { state.texts.subtitle.on = this.checked; draw(pausedAt); };
    $('onChoices').onchange = function () { state.texts.choices.on = this.checked; draw(pausedAt); };
    $('onCta').onchange = function () { state.texts.cta.on = this.checked; draw(pausedAt); };
    $('subBg').onchange = function () { state.style.subBg = this.checked; draw(pausedAt); };
    $('progressBar').onchange = function () { state.progressBar = this.checked; draw(pausedAt); };
    $('kenBurns').onchange = function () { state.kenBurns = this.checked; draw(pausedAt); };
    $('subStart').oninput = function () {
      state.texts.subtitle.start = +this.value;
      $('subStartVal').textContent = (+this.value).toFixed(1) + '초';
      draw(pausedAt);
    };
    $('subEnd').oninput = function () {
      state.texts.subtitle.end = +this.value;
      $('subEndVal').textContent = (+this.value).toFixed(1) + '초';
      draw(pausedAt);
    };

    // 나레이션
    $('btnRec').onclick = startRec;
    $('btnRecStop').onclick = stopRec;
    $('fileNarr').onchange = function (e) {
      if (e.target.files && e.target.files[0]) loadNarrationFile(e.target.files[0]);
      e.target.value = '';
    };
    $('narrOn').onchange = function () { state.audio.narration.on = this.checked; updateMixNote(); };
    $('narrGain').oninput = function () {
      state.audio.narration.gain = (+this.value) / 100;
      $('narrGainVal').textContent = this.value + '%';
    };
    $('narrDelay').oninput = function () {
      state.audio.narration.delay = +this.value;
      $('narrDelayVal').textContent = (+this.value).toFixed(1) + '초';
    };
    $('btnNarrPlay').onclick = function () {
      var a = state.audio.narration;
      if (!a.value) return;
      var c = AudioEngine.ctx();
      var src = c.createBufferSource();
      src.buffer = a.value;
      var g = c.createGain(); g.gain.value = a.gain;
      src.connect(g); g.connect(c.destination);
      src.start();
      toast('나레이션 미리듣기 ▶');
    };
    $('btnFitDur').onclick = function () {
      var d = Math.ceil(state.audio.narration.dur + 0.4);
      d = Math.max(4, Math.min(60, d));
      state.duration = d;
      Array.prototype.forEach.call(document.querySelectorAll('#durationChips .chip'), function (x) {
        x.classList.toggle('on', +x.dataset.d === d);
      });
      state.texts.title.end = d;
      state.texts.subtitle.end = d;
      state.texts.choices.end = d;
      state.texts.cta.end = d;
      updateTimeLabel();
      syncTextInputs();
      draw(pausedAt);
      toast('영상 길이를 ' + d + '초로 맞췄어요');
    };
    $('btnNarrDel').onclick = function () {
      setNarration(null, '');
      toast('나레이션을 뺐어요');
    };

    // 사운드
    fillSelect($('bgmSel'), FILES.bgm, state.audio.bgm.file);
    fillSelect($('ambSel'), FILES.ambient, state.audio.ambient.file);
    $('bgmOn').checked = state.audio.bgm.on;
    $('bgmGain').value = Math.round(state.audio.bgm.gain * 100);
    $('bgmGainVal').textContent = Math.round(state.audio.bgm.gain * 100) + '%';
    $('ambOn').checked = state.audio.ambient.on;
    $('ambGain').value = Math.round(state.audio.ambient.gain * 100);
    $('ambGainVal').textContent = Math.round(state.audio.ambient.gain * 100) + '%';
    $('sfxGain').value = Math.round(state.audio.sfx.gain * 100);
    $('sfxGainVal').textContent = Math.round(state.audio.sfx.gain * 100) + '%';

    $('bgmSel').onchange = function () { state.audio.bgm.file = this.value; };
    $('bgmOn').onchange = function () { state.audio.bgm.on = this.checked; };
    $('bgmGain').oninput = function () {
      state.audio.bgm.gain = (+this.value) / 100;
      $('bgmGainVal').textContent = this.value + '%';
    };
    $('ambSel').onchange = function () { state.audio.ambient.file = this.value; };
    $('ambOn').onchange = function () {
      state.audio.ambient.on = this.checked;
      state.audio.ambient.forceOn = this.checked;
      updateMixNote();
    };
    $('ambGain').oninput = function () {
      state.audio.ambient.gain = (+this.value) / 100;
      $('ambGainVal').textContent = this.value + '%';
    };
    $('sfxGain').oninput = function () {
      state.audio.sfx.gain = (+this.value) / 100;
      state.audio.sfx.items.forEach(function (it) { it.gain = state.audio.sfx.gain; });
      $('sfxGainVal').textContent = this.value + '%';
    };
    $('btnAddSfx').onclick = function () {
      state.audio.sfx.items.push({ file: 'pop.wav', at: Math.min(1, state.duration / 2), gain: state.audio.sfx.gain, on: true });
      renderSfx();
    };
    renderSfx();

    // 내보내기
    $('btnExport').onclick = exportVideo;
    $('btnExport2').onclick = exportVideo;
    $('btnSave').onclick = saveSettings;
    showFormatHint();

    // 프리셋 상태 반영
    setPreset(state.preset, true);
    syncTextInputs();
    updateMixNote();
    refreshMedia();

    // 폰트 로드 후 한 번 더
    Promise.all([
      Renderer.loadFont('pretendard-eb'),
      Renderer.loadFont(state.style.font)
    ]).then(function () { draw(pausedAt); });

    // 첫 화면 안내
    if (!state.clips.length) {
      draw(0);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
