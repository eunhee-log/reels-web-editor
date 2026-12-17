/* ============================================================
   여기다툰 자동 제작실 V1.0
   - 대본표 파싱 → 컷 카드 → 그림체 고정 → 컷별 원화 → 대사 합성
   - 1080×1350 캔버스 렌더 · 검수 게이트 · ZIP 일괄 저장
   - 모든 데이터는 이 브라우저에만 저장 (서버 없음)
   ============================================================ */
(() => {
  'use strict';

  /* ---------------- 상수 ---------------- */
  const CUT_W = 1080, CUT_H = 1350;
  const FONT = '"ToonSans","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif';
  const LS = {
    state: 'toonStudio.state.v1',
    style: 'toonStudio.style.v1',
    refs:  'toonStudio.refs.v1',
    key:   'toonStudio.apiKey.v1'
  };
  const API_URL = 'https://api.openai.com/v1/images/generations';

  const DEFAULT_STYLE = [
    '한국형 일상 공감 인스타툰 스타일.',
    '- 둥글고 말랑한 2D 손그림 캐릭터.',
    '- 머리는 크고 몸은 작은 2.5~3등신.',
    '- 부드럽고 일정한 진한 갈색 외곽선.',
    '- 아이보리·연핑크·크림 베이지 중심의 따뜻한 파스텔 색감.',
    '- 단순한 채색과 최소한의 그림자.',
    '- 동그란 얼굴, 작은 코, 분홍빛 볼.',
    '- 표정과 몸짓은 상황에 따라 과장해 코믹하게.',
    '- 배경은 상황을 이해할 정도로만 간결하게.',
    '- 지나치게 화려한 장식·복잡한 배경·입체적인 3D 표현 금지.',
    '- 모든 컷에서 기존 캐릭터 참고 이미지의 얼굴·체형·머리 모양·선 굵기를 그대로 유지.',
    '- 귀엽지만 유아용 동화가 아닌 성인 대상 생활 공감 개그툰으로 표현.',
    '- 평상시엔 따뜻하고 귀여운 분위기, 황당한 상황에선 표정·배경색·효과선의 극적 변화로 웃음을 유발.'
  ].join('\n');

  const DEFAULT_CHARS = [
    { key: 'mom',    name: '엄마',  desc: '갈색 똥머리, 잔머리, 둥근 얼굴, 연핑크 볼 · 동태 눈, 동공 지진, 영혼 이탈, 비장한 표정' },
    { key: 'dad',    name: '아빠',  desc: '짧은 갈색 머리, 둥근 얼굴, 편안한 복장 · 해맑음, 당황, 어리둥절' },
    { key: 'kids',   name: '아이들(두 딸)', desc: '둥근 얼굴, 통통한 볼, 양갈래 머리, 분홍색·아이보리 의상으로 구분 · 순수한 표정으로 예상 밖의 대사' },
    { key: 'friend', name: '친구',  desc: '각기 다른 헤어스타일과 의상 · 진지한 얼굴로 황당한 대화' },
    { key: 'ai',     name: 'AI 직원', desc: '작고 단순한 로봇형 캐릭터, 각자 구분되는 색상과 외형 · 과도한 자신감, 식은땀, 단체 멘붕' }
  ];

  const SAMPLE_SCRIPT = [
    '| 컷 | 상황·배경 | 인물 표정·행동 | 대사·독백 | 효과음·개그 연출 |',
    '|---|---|---|---|---|',
    '| 1 | 거실 소파, 저녁 | 엄마가 폰을 내려놓고 기지개를 켠다 | 오늘은 진짜 아무것도 안 할 거야 | 따뜻한 조명, 평온한 음악 |',
    '| 2 | 부엌 입구 | 두 딸이 동시에 달려온다 | 엄마! 나 물! / 엄마 나도 물! | 우르르 쾅 |',
    '| 3 | 주방 | 물컵 두 개를 든 엄마, 표정 없음 | 물은 컵에다 따라 | 동태 눈 |',
    '| 4 | 같은 자리, 정적 | 두 딸이 서로 컵을 바꿔 달란다 | 이거 아니야! | 효과선, 정적 |'
  ].join('\n');

  /* ---------------- 상태 ---------------- */
  let state = {
    hook: '',
    cuts: [],
    seq: 0,
    fontScale: 1,
    bubble: 'round',
    quality: 'medium'
  };
  let styleState = { prompt: DEFAULT_STYLE, chars: {} };
  let refs = [];                 // [{id, data}]
  let apiKey = '';
  const images = new Map();      // cutId -> {data, source}
  const imgCache = new Map();    // cutId -> {src, img, ready}

  /* ---------------- 작은 도우미 ---------------- */
  const $  = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
  }

  function stamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e2) {
        return false;
      }
    }
  }

  /* ---------------- IndexedDB (컷 이미지) ---------------- */
  const Idb = (() => {
    let dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) return reject(new Error('no-idb'));
        const req = indexedDB.open('toon-studio', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('images')) db.createObjectStore('images', { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return dbp;
    }
    return {
      async all() {
        const db = await open();
        return new Promise((res, rej) => {
          const r = db.transaction('images').objectStore('images').getAll();
          r.onsuccess = () => res(r.result || []);
          r.onerror = () => rej(r.error);
        });
      },
      async put(rec) {
        const db = await open();
        return new Promise((res, rej) => {
          const t = db.transaction('images', 'readwrite');
          t.objectStore('images').put(rec);
          t.oncomplete = () => res();
          t.onerror = () => rej(t.error);
        });
      },
      async del(id) {
        const db = await open();
        return new Promise((res, rej) => {
          const t = db.transaction('images', 'readwrite');
          t.objectStore('images').delete(id);
          t.oncomplete = () => res();
          t.onerror = () => rej(t.error);
        });
      },
      async clear() {
        const db = await open();
        return new Promise((res, rej) => {
          const t = db.transaction('images', 'readwrite');
          t.objectStore('images').clear();
          t.oncomplete = () => res();
          t.onerror = () => rej(t.error);
        });
      }
    };
  })();

  /* ---------------- 저장/불러오기 ---------------- */
  let saveTimer;
  function markDirty() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveState, 320);
  }
  function saveState() {
    try {
      localStorage.setItem(LS.state, JSON.stringify({
        hook: state.hook,
        cuts: state.cuts,
        seq: state.seq,
        fontScale: state.fontScale,
        bubble: state.bubble,
        quality: state.quality
      }));
    } catch (e) { /* 용량 초과 등은 조용히 무시 */ }
  }
  function saveStyle() {
    try { localStorage.setItem(LS.style, JSON.stringify(styleState)); } catch (e) {}
  }
  function saveRefs() {
    try { localStorage.setItem(LS.refs, JSON.stringify(refs)); }
    catch (e) { toast('참고 이미지 저장 공간이 부족해요. 1~2장만 등록해 주세요.'); }
  }

  function loadLocal() {
    try {
      const raw = localStorage.getItem(LS.state);
      if (raw) {
        const o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          state.hook = typeof o.hook === 'string' ? o.hook : '';
          state.fontScale = typeof o.fontScale === 'number' ? o.fontScale : 1;
          state.bubble = o.bubble === 'soft' ? 'soft' : 'round';
          state.quality = ['low', 'medium', 'high'].includes(o.quality) ? o.quality : 'medium';
          state.seq = Number.isFinite(o.seq) ? o.seq : 0;
          state.cuts = Array.isArray(o.cuts) ? o.cuts.map(normalizeCut).filter(Boolean) : [];
          state.cuts.forEach(c => {
            const num = parseInt(String(c.id).replace(/\D/g, ''), 10);
            if (Number.isFinite(num) && num > state.seq) state.seq = num;
          });
        }
      }
    } catch (e) {}
    try {
      const raw = localStorage.getItem(LS.style);
      if (raw) {
        const o = JSON.parse(raw);
        if (o && typeof o.prompt === 'string' && o.prompt.trim()) styleState.prompt = o.prompt;
        if (o && o.chars && typeof o.chars === 'object') styleState.chars = o.chars;
      }
    } catch (e) {}
    try {
      const raw = localStorage.getItem(LS.refs);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) refs = arr.filter(r => r && r.data).slice(0, 3);
      }
    } catch (e) {}
    try {
      const k = localStorage.getItem(LS.key);
      if (k) apiKey = k;
    } catch (e) {}
  }

  function normalizeCut(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const checks = raw.checks && typeof raw.checks === 'object' ? raw.checks : {};
    return {
      id: String(raw.id || ''),
      scene: String(raw.scene || ''),
      action: String(raw.action || ''),
      lines: String(raw.lines || ''),
      narration: String(raw.narration || ''),
      sfx: String(raw.sfx || ''),
      tail: ['down', 'up', 'left', 'right', 'none'].includes(raw.tail) ? raw.tail : 'down',
      approved: !!raw.approved,
      checks: { typo: !!checks.typo, tail: !!checks.tail, privacy: !!checks.privacy }
    };
  }

  function allChecks(cut) { return cut.checks.typo && cut.checks.tail && cut.checks.privacy; }
  function allApproved() { return state.cuts.length > 0 && state.cuts.every(c => c.approved && allChecks(c)); }

  /* ---------------- 대본 파싱 ---------------- */
  function cleanCell(s) {
    return String(s || '')
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/\\n/g, '\n')
      .trim();
  }

  function parseScript(text) {
    const rawLines = String(text || '').replace(/\r/g, '').split('\n');
    const trim = rawLines.map(l => l.trim());

    /* 1) 마크다운 표 */
    const tableLines = trim.filter(l => l.startsWith('|') && l.length > 1);
    if (tableLines.length >= 2) {
      let rows = tableLines.map(l => l.replace(/^\||\|$/g, '').split('|').map(c => cleanCell(c)));
      rows = rows.filter(cells => !(cells.length && cells.every(c => /^:?-{2,}:?$/.test(c) || c === '')));
      if (rows.length) {
        let header = null;
        const first = rows[0];
        if (first.some(c => /컷|상황|배경|표정|행동|대사|독백|효과|연출|장면/.test(c))) {
          header = rows.shift();
        }
        const colOf = (re, fallback) => {
          if (!header) return fallback;
          const i = header.findIndex(h => re.test(h));
          return i >= 0 ? i : fallback;
        };
        const iScene  = colOf(/상황|배경/, 1);
        const iAction = colOf(/표정|행동/, 2);
        const iLines  = colOf(/대사|독백|장면/, header ? 3 : 1);
        const iSfx    = colOf(/효과|연출/, header ? 4 : 2);

        const cuts = rows.map((cells) => {
          const get = (i) => (i != null && i >= 0 && i < cells.length ? cells[i] : '');
          let scene = '', action = '', lines = '', sfx = '';
          if (cells.length <= 2) {
            const body = get(1) || get(0);
            const parts = body.split('\n').map(s => s.trim()).filter(Boolean);
            if (parts.length > 1) { scene = parts[0]; lines = parts.slice(1).join('\n'); }
            else { lines = parts.join(' '); }
          } else {
            scene = get(iScene);
            action = get(iAction);
            lines = get(iLines);
            sfx = get(iSfx);
            // 열이 더 많으면 남는 값을 효과음 쪽에 붙임
            const maxIdx = Math.max(iScene, iAction, iLines, iSfx);
            for (let i = 0; i < cells.length; i++) {
              if (i <= maxIdx || i === 0) continue;
              if (cells[i]) sfx = [sfx, cells[i]].filter(Boolean).join(' · ');
            }
          }
          return makeCut({ scene, action, lines, sfx });
        });
        return { cuts, mode: 'table' };
      }
    }

    /* 2) 번호 목록 */
    const numbered = trim.filter(l => /^\d+[.)]\s+/.test(l));
    if (numbered.length >= 2) {
      const cuts = numbered.map((l) => makeCut({ lines: l.replace(/^\d+[.)]\s+/, '') }));
      return { cuts, mode: 'list' };
    }
    return { cuts: [], mode: 'none' };
  }

  function nextCutId() {
    state.seq = (Number.isFinite(state.seq) ? state.seq : 0) + 1;
    return 'c' + state.seq;
  }
  function makeCut(fields) {
    const id = nextCutId();
    return normalizeCut({
      id,
      scene: fields.scene || '',
      action: fields.action || '',
      lines: fields.lines || '',
      narration: fields.narration || '',
      sfx: fields.sfx || '',
      tail: fields.tail || 'down',
      approved: false,
      checks: { typo: false, tail: false, privacy: false }
    });
  }

  /* ---------------- 텍스트 줄 분해 (# = 내레이션) ---------------- */
  function splitLines(cut) {
    const dia = [];
    const narr = [];
    String(cut.lines || '').split('\n').forEach(line => {
      const t = line.trim();
      if (!t) return;
      if (/^#/.test(t)) { narr.push(t.replace(/^#+\s*/, '')); return; }
      if (/^(나레이션|나레|N)\s*[:：]/.test(t)) { narr.push(t.replace(/^(나레이션|나레|N)\s*[:：]\s*/, '')); return; }
      dia.push(t);
    });
    const narration = (cut.narration || '').trim() || narr.join('\n');
    return { dialogue: dia.join('\n'), narration };
  }

  /* ---------------- 캔버스 그리기 ---------------- */
  function setFont(ctx, weight, size) {
    ctx.font = `${weight} ${Math.max(1, Math.round(size))}px ${FONT}`;
  }

  function roundRectPath(ctx, x, y, w, h, r, keep) {
    const rr = Math.min(r, w / 2, h / 2);
    if (!keep) ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, rr); return; }
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function wrapText(ctx, text, maxW) {
    const out = [];
    const paras = String(text || '').replace(/\r/g, '').split('\n');
    for (const para of paras) {
      const p = para.trim();
      if (!p) continue;
      let line = '';
      const tokens = p.split(/(\s+)/).filter(t => t !== '');
      for (const tok of tokens) {
        const cand = line + tok;
        if (ctx.measureText(cand).width <= maxW) { line = cand; continue; }
        if (line.trim()) { out.push(line.trim()); line = ''; }
        if (ctx.measureText(tok).width > maxW) {
          let buf = '';
          for (const ch of tok) {
            if (buf && ctx.measureText(buf + ch).width > maxW) { out.push(buf); buf = ch; }
            else buf += ch;
          }
          line = buf;
        } else {
          line = tok.replace(/^\s+/, '');
        }
      }
      if (line.trim()) out.push(line.trim());
    }
    return out;
  }

  function fitBlock(ctx, text, opt) {
    const ratio = opt.lineRatio || 1.38;
    const weight = opt.weight || '700';
    let size = opt.size;
    const min = opt.minSize || opt.size * 0.6;
    let lines = [];
    for (; size >= min; size -= Math.max(1, opt.size * 0.025)) {
      setFont(ctx, weight, size);
      lines = wrapText(ctx, text, opt.maxW);
      if (lines.length * size * ratio <= opt.maxH) break;
    }
    setFont(ctx, weight, Math.max(min, size));
    return { size: Math.max(min, size), lines, ratio };
  }

  function drawBg(ctx, cut, idx, W, H, s) {
    const img = loadImg(cut.id);
    if (img) {
      const r = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const dw = img.naturalWidth * r, dh = img.naturalHeight * r;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      return;
    }
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#FFF8EF');
    g.addColorStop(0.55, '#FDF1E6');
    g.addColorStop(1, '#FBE6DF');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#FFE4D6';
    ctx.beginPath(); ctx.arc(W * 0.86, H * 0.14, 150 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FDE3E4';
    ctx.beginPath(); ctx.arc(W * 0.12, H * 0.86, 190 * s, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    const bw = W - 200 * s, bh = 360 * s;
    const bx = 100 * s, by = H * 0.46;
    ctx.save();
    ctx.setLineDash([16 * s, 13 * s]);
    ctx.lineWidth = 4 * s;
    ctx.strokeStyle = '#E2CBB2';
    roundRectPath(ctx, bx, by, bw, bh, 34 * s);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    setFont(ctx, '800', 40 * s);
    ctx.fillStyle = '#C4A487';
    ctx.fillText('그림 자리', W / 2, by + bh / 2 - 20 * s);
    setFont(ctx, '400', 24 * s);
    ctx.fillStyle = '#CDB69E';
    ctx.fillText('03단계에서 원화를 넣거나 AI로 생성', W / 2, by + bh / 2 + 26 * s);
    ctx.restore();
  }

  function drawTitle(ctx, text, W, s, topY) {
    const padX = 40 * s, padY = 26 * s;
    const maxW = W - 2 * 62 * s - padX * 2;
    const fit = fitBlock(ctx, text, {
      size: 64 * s, minSize: 40 * s, weight: '800', maxW, maxH: 260 * s, lineRatio: 1.26
    });
    setFont(ctx, '800', fit.size);
    let textW = 0;
    for (const l of fit.lines) textW = Math.max(textW, ctx.measureText(l).width);
    const w = Math.min(W - 2 * 62 * s, Math.max(textW + padX * 2, 260 * s));
    const lineH = fit.size * fit.ratio;
    const h = fit.lines.length * lineH + padY * 2;
    const x = (W - w) / 2, y = topY;

    ctx.save();
    ctx.shadowColor = 'rgba(92,64,51,.20)';
    ctx.shadowBlur = 22 * s;
    ctx.shadowOffsetY = 8 * s;
    ctx.fillStyle = 'rgba(255,251,244,.97)';
    roundRectPath(ctx, x, y, w, h, 26 * s);
    ctx.fill();
    ctx.restore();

    ctx.lineWidth = 4.5 * s;
    ctx.strokeStyle = '#5C4033';
    roundRectPath(ctx, x, y, w, h, 26 * s);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#3E2A1E';
    setFont(ctx, '800', fit.size);
    fit.lines.forEach((l, i) => {
      ctx.fillText(l, W / 2, y + padY + i * lineH + (lineH - fit.size) / 2);
    });

    return { x, y, w, h, bottom: y + h + 30 * s };
  }

  function drawNarration(ctx, text, W, H, s, fs) {
    const x = 62 * s, w = W - 124 * s;
    const padX = 34 * s, padY = 26 * s;
    const fit = fitBlock(ctx, text, {
      size: 36 * s * fs, minSize: 26 * s, weight: '500', maxW: w - padX * 2, maxH: 250 * s, lineRatio: 1.42
    });
    const lineH = fit.size * fit.ratio;
    const h = fit.lines.length * lineH + padY * 2;
    const y = H - 62 * s - h;

    ctx.save();
    ctx.shadowColor = 'rgba(92,64,51,.16)';
    ctx.shadowBlur = 18 * s;
    ctx.shadowOffsetY = 6 * s;
    ctx.fillStyle = '#FFF3DE';
    roundRectPath(ctx, x, y, w, h, 24 * s);
    ctx.fill();
    ctx.restore();

    ctx.lineWidth = 2.5 * s;
    ctx.strokeStyle = 'rgba(107,75,54,.22)';
    roundRectPath(ctx, x, y, w, h, 24 * s);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#4A3628';
    setFont(ctx, '500', fit.size);
    fit.lines.forEach((l, i) => {
      ctx.fillText(l, W / 2, y + padY + i * lineH);
    });

    return { x, y, w, h };
  }

  function drawBubble(ctx, text, tailDir, box, s, fs) {
    const tailLen = 50 * s;
    const padX = 44 * s, padY = 38 * s;

    const bb = { x: box.x, y: box.y, w: box.w, h: box.h };
    if (tailDir === 'down') bb.h -= tailLen;
    if (tailDir === 'up') { bb.y += tailLen; bb.h -= tailLen; }
    if (tailDir === 'left') { bb.x += tailLen * 0.5; bb.w -= tailLen * 0.5; }
    if (tailDir === 'right') bb.w -= tailLen * 0.5;

    const fit = fitBlock(ctx, text, {
      size: 54 * s * fs, minSize: 32 * s, weight: '700',
      maxW: bb.w - padX * 2, maxH: Math.max(80 * s, bb.h - padY * 2), lineRatio: 1.4
    });

    setFont(ctx, '700', fit.size);
    let textW = 0;
    for (const l of fit.lines) textW = Math.max(textW, ctx.measureText(l).width);

    const w = clamp(textW + padX * 2, 220 * s, bb.w);
    const lineH = fit.size * fit.ratio;
    const h = Math.min(bb.h, fit.lines.length * lineH + padY * 2);

    let x, y;
    if (tailDir === 'left') x = bb.x + bb.w - w;
    else if (tailDir === 'right') x = bb.x;
    else x = bb.x + (bb.w - w) / 2;

    if (tailDir === 'down') y = bb.y;
    else if (tailDir === 'up') y = bb.y + bb.h - h;
    else y = bb.y + (bb.h - h) * 0.34;

    const fill = state.bubble === 'soft' ? '#FFF8EA' : '#FFFFFF';

    // 꼬리 좌표 — 몸통 안쪽(inset)까지 파고들어 이음매를 덮는다
    const inset = 12 * s;
    let shape = null;
    if (tailDir === 'down') {
      const cx = x + w * 0.3;
      shape = {
        a: [cx - 34 * s, y + h - inset], b: [cx + 30 * s, y + h - inset],
        c: [cx - 16 * s, y + h + tailLen],
        ea: [cx - 34 * s, y + h], eb: [cx + 30 * s, y + h]
      };
    } else if (tailDir === 'up') {
      const cx = x + w * 0.68;
      shape = {
        a: [cx + 30 * s, y + inset], b: [cx - 34 * s, y + inset],
        c: [cx + 14 * s, y - tailLen],
        ea: [cx + 30 * s, y], eb: [cx - 34 * s, y]
      };
    } else if (tailDir === 'left') {
      const cy = y + h * 0.66;
      shape = {
        a: [x + inset, cy - 30 * s], b: [x + inset, cy + 30 * s],
        c: [x - tailLen, cy + 16 * s],
        ea: [x, cy - 30 * s], eb: [x, cy + 30 * s]
      };
    } else if (tailDir === 'right') {
      const cy = y + h * 0.66;
      shape = {
        a: [x + w - inset, cy - 30 * s], b: [x + w - inset, cy + 30 * s],
        c: [x + w + tailLen, cy + 16 * s],
        ea: [x + w, cy - 30 * s], eb: [x + w, cy + 30 * s]
      };
    }

    // 본체 + 꼬리 한 번에 채움 (그림자)
    ctx.save();
    ctx.shadowColor = 'rgba(92,64,51,.20)';
    ctx.shadowBlur = 20 * s;
    ctx.shadowOffsetY = 7 * s;
    ctx.fillStyle = fill;
    ctx.beginPath();
    roundRectPath(ctx, x, y, w, h, 34 * s, true);
    if (shape) {
      ctx.moveTo(shape.a[0], shape.a[1]);
      ctx.lineTo(shape.c[0], shape.c[1]);
      ctx.lineTo(shape.b[0], shape.b[1]);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();

    // 외곽선
    ctx.lineWidth = 5 * s;
    ctx.strokeStyle = '#5C4033';
    ctx.lineJoin = 'round';
    roundRectPath(ctx, x, y, w, h, 34 * s);
    ctx.stroke();

    if (shape) {
      // 이음매 덮기
      ctx.beginPath();
      ctx.moveTo(shape.a[0], shape.a[1]);
      ctx.lineTo(shape.c[0], shape.c[1]);
      ctx.lineTo(shape.b[0], shape.b[1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      // 꼬리 테두리 (몸통 가장자리 → 꼭짓점 → 몸통 가장자리)
      ctx.beginPath();
      ctx.moveTo(shape.ea[0], shape.ea[1]);
      ctx.lineTo(shape.c[0], shape.c[1]);
      ctx.lineTo(shape.eb[0], shape.eb[1]);
      ctx.stroke();
    }

    // 글자
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#33231A';
    setFont(ctx, '700', fit.size);
    const totalH = fit.lines.length * lineH;
    let ty = y + (h - totalH) / 2;
    fit.lines.forEach((l) => {
      ctx.fillText(l, x + w / 2, ty);
      ty += lineH;
    });

    const rect = { x, y, w, h };
    if (tailDir === 'down') rect.h += tailLen;
    if (tailDir === 'up') { rect.y -= tailLen; rect.h += tailLen; }
    if (tailDir === 'left') { rect.x -= tailLen; rect.w += tailLen; }
    if (tailDir === 'right') rect.w += tailLen;
    return rect;
  }

  function drawSfx(ctx, text, W, H, s, fs, avoid, topY, narrRect) {
    let size = 58 * s * fs;
    setFont(ctx, '800', size);
    let tw = ctx.measureText(text).width;
    const capW = W * 0.66;
    if (tw > capW) {
      size = Math.max(24 * s, size * capW / tw);
      setFont(ctx, '800', size);
      tw = ctx.measureText(text).width;
    }
    const th = size * 1.15;
    const bottomLimit = (narrRect ? narrRect.y : H - 62 * s) - 24 * s;

    const cands = [
      { x: W - 62 * s - tw - 10 * s, y: topY + 4 * s },
      { x: 62 * s + 10 * s, y: topY + 4 * s },
      { x: W - 62 * s - tw - 10 * s, y: bottomLimit - th },
      { x: 62 * s + 10 * s, y: bottomLimit - th }
    ];

    const hits = (r) => avoid.some(a => !(r.x + r.w < a.x || a.x + a.w < r.x || r.y + r.h < a.y || a.y + a.h < r.y));

    let pick = cands[0];
    for (const c of cands) {
      const r = { x: c.x - 8 * s, y: c.y - 6 * s, w: tw + 16 * s, h: th + 12 * s };
      if (r.x < 62 * s - 6 * s || r.x + r.w > W - 56 * s || r.y < topY - 8 * s || r.y + r.h > bottomLimit + 20 * s) continue;
      if (hits(r)) continue;
      pick = c;
      break;
    }

    ctx.save();
    ctx.translate(pick.x + tw / 2, pick.y + th / 2);
    ctx.rotate(-8 * Math.PI / 180);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    setFont(ctx, '800', size);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 15 * s;
    ctx.strokeStyle = 'rgba(255,255,255,.96)';
    ctx.strokeText(text, 0, 0);
    ctx.lineWidth = 7 * s;
    ctx.strokeStyle = 'rgba(255,255,255,.92)';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = '#E9724C';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function drawCut(ctx, cut, idx, s) {
    const W = Math.round(CUT_W * s), H = Math.round(CUT_H * s);
    const fs = state.fontScale || 1;
    const SAFE = 62 * s;

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    drawBg(ctx, cut, idx, W, H, s);

    const avoid = [];
    let boxTop = SAFE;

    if (idx === 0 && state.hook && state.hook.trim()) {
      const t = drawTitle(ctx, state.hook.trim(), W, s, SAFE);
      avoid.push({ x: t.x, y: t.y, w: t.w, h: t.h });
      boxTop = t.bottom;
    }
    const { dialogue, narration } = splitLines(cut);

    let narrRect = null;
    if (narration) {
      narrRect = drawNarration(ctx, narration, W, H, s, fs);
      avoid.push(narrRect);
    }

    const bubbleBox = {
      x: SAFE, y: boxTop, w: W - SAFE * 2,
      h: Math.max(120 * s, (narrRect ? narrRect.y : H - SAFE) - boxTop - 28 * s)
    };

    if (dialogue) {
      const b = drawBubble(ctx, dialogue, cut.tail || 'down', bubbleBox, s, fs);
      avoid.push(b);
    }

    if (cut.sfx && cut.sfx.trim()) {
      drawSfx(ctx, cut.sfx.trim(), W, H, s, fs, avoid, boxTop, narrRect);
    }

    ctx.restore();
    return { W, H };
  }

  /* ---------------- 이미지 캐시 ---------------- */
  function loadImg(cutId) {
    const rec = images.get(cutId);
    if (!rec) return null;
    const cached = imgCache.get(cutId);
    if (cached && cached.src === rec.data) return cached.ready ? cached.img : null;
    const img = new Image();
    const entry = { src: rec.data, img, ready: false };
    img.onload = () => { entry.ready = true; schedulePaint(); };
    img.onerror = () => { entry.ready = false; };
    img.src = rec.data;
    imgCache.set(cutId, entry);
    return entry.ready ? img : null;
  }

  /* ---------------- 렌더 스케줄 ---------------- */
  let paintRaf = 0;
  function schedulePaint() {
    if (paintRaf) return;
    paintRaf = requestAnimationFrame(() => {
      paintRaf = 0;
      paintAll();
    });
  }

  function paintAll() {
    $$('canvas[data-cut]').forEach(paintCanvas);
  }

  function paintCanvas(el) {
    const id = el.dataset.cut;
    const idx = state.cuts.findIndex(c => c.id === id);
    if (idx < 0) return;
    const s = parseFloat(el.dataset.scale || '0.5');
    const w = Math.round(CUT_W * s), h = Math.round(CUT_H * s);
    if (el.width !== w) el.width = w;
    if (el.height !== h) el.height = h;
    const ctx = el.getContext('2d');
    drawCut(ctx, state.cuts[idx], idx, s);
  }

  /* ---------------- 대본 → 컷 반영 ---------------- */
  async function loadScript() {
    const text = $('#scriptInput').value;
    if (!text.trim()) { toast('대본을 붙여넣어 주세요'); return; }
    if (state.cuts.length && images.size) {
      const ok = confirm('지금 컷 카드와 올린 이미지가 새 대본으로 바뀌어요. 올린 이미지도 지워질 텐데 계속할까요?');
      if (!ok) return;
      await Idb.clear().catch(() => {});
      images.clear();
      imgCache.clear();
    }
    const { cuts, mode } = parseScript(text);
    if (!cuts.length) {
      toast('컷을 못 찾았어요. 표(| 컷 | ... |)나 번호 목록으로 붙여넣어 주세요.');
      $('#parseInfo').textContent = '컷을 찾지 못했어요. 표 형식이나 "1. 대사" 번호 목록인지 확인해 주세요.';
      return;
    }
    state.cuts = cuts;
    $('#parseInfo').innerHTML = mode === 'table'
      ? `<b>${cuts.length}컷</b>으로 나눴어요. 카드에서 바로 고칠 수 있어요. (표 형식)`
      : `<b>${cuts.length}컷</b>으로 나눴어요. 번호 목록은 대사만 들어가니 상황·표정을 채워 주세요.`;
    if (!$('#hookInput').value.trim() && state.hook) $('#hookInput').value = state.hook;
    saveState();
    renderCutStack();
    refreshLists();
    schedulePaint();
    toast(`${cuts.length}컷 카드를 만들었어요`);
  }

  /* ---------------- 컷 카드 DOM ---------------- */
  function tailOptions(sel) {
    const opts = [['down', '아래(화자가 아래)'], ['up', '위(화자가 위)'], ['left', '왼쪽'], ['right', '오른쪽'], ['none', '없음']];
    return opts.map(([v, l]) => `<option value="${v}"${sel === v ? ' selected' : ''}>${l}</option>`).join('');
  }

  function cutCardEl(cut, i) {
    const el = document.createElement('article');
    el.className = 'cut-card' + (cut.approved && allChecks(cut) ? ' is-approved' : '');
    el.dataset.id = cut.id;
    el.innerHTML = `
      <div class="cc-head">
        <span class="num">${i + 1}컷</span>
        ${i === 0 ? '<span class="tag">표지</span>' : ''}
        <span class="sp"></span>
        <span class="st" data-role="status">이미지 없음</span>
      </div>
      <div class="cc-body">
        <div class="cut-prev"><canvas data-cut="${cut.id}" data-scale="0.42" data-role="preview"></canvas></div>
        <div class="cc-fields">
          <div class="fld"><label>상황·배경</label>
            <textarea class="ta" rows="2" data-field="scene" placeholder="거실 소파, 저녁">${esc(cut.scene)}</textarea></div>
          <div class="fld"><label>인물 표정·행동</label>
            <textarea class="ta" rows="2" data-field="action" placeholder="엄마가 소파에 앉아 폰을 본다">${esc(cut.action)}</textarea></div>
          <div class="fld dialogue"><label>대사·독백 (말풍선) · 줄 앞 #은 내레이션</label>
            <textarea class="ta" rows="3" data-field="lines" placeholder="오늘은 진짜 쉬는 날이야&#10;# 거실은 조용하다">${esc(cut.lines)}</textarea></div>
          <div class="fld"><label>내레이션 (하단 크림 박스)</label>
            <textarea class="ta" rows="1" data-field="narration" placeholder="비우면 박스 없음">${esc(cut.narration)}</textarea></div>
          <div class="fld"><label>효과음·개그 연출</label>
            <textarea class="ta" rows="1" data-field="sfx" placeholder="효과음: 우르르">${esc(cut.sfx)}</textarea></div>
        </div>
        <div class="cc-tools">
          <div class="tailbox"><label>꼬리</label>
            <select class="sel" data-field="tail">${tailOptions(cut.tail)}</select></div>
          <button class="mini-btn" type="button" data-act="view">크게 보기</button>
          <button class="mini-btn" type="button" data-act="copy">프롬프트 복사</button>
          <label class="mini-btn accent drop-in">이미지 넣기<input type="file" accept="image/*" hidden data-role="file" data-id="${cut.id}"></label>
          <button class="mini-btn accent" type="button" data-act="gen">AI 생성</button>
          <button class="mini-btn" type="button" data-act="png">이 컷 PNG</button>
          <button class="mini-btn" type="button" data-act="del">삭제</button>
        </div>
        <div class="imgrow"><span class="src" data-role="imgsrc">이미지 없음</span><span>· 1080×1350 · 4:5</span></div>
      </div>`;
    return el;
  }

  function renderCutStack() {
    const host = $('#cutStack');
    host.innerHTML = '';
    if (!state.cuts.length) {
      host.innerHTML = '<p class="note">컷이 아직 없어요. 위에 대본을 붙여넣고 <b>컷 카드로 나누기</b>를 눌러 주세요.</p>';
      return;
    }
    state.cuts.forEach((cut, i) => {
      const el = cutCardEl(cut, i);
      bindDragDrop(el, cut.id);
      host.appendChild(el);
    });
    syncCardStatuses();
    schedulePaint();
  }

  function bindDragDrop(el, id) {
    let depth = 0;
    el.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; el.classList.add('dragover'); });
    el.addEventListener('dragover', (e) => { e.preventDefault(); });
    el.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) el.classList.remove('dragover'); });
    el.addEventListener('drop', (e) => {
      e.preventDefault(); depth = 0; el.classList.remove('dragover');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) applyImageFile(id, f);
    });
  }

  function cardOf(id) { return $(`.cut-card[data-id="${id}"]`); }

  function syncCardStatuses() {
    state.cuts.forEach((cut, i) => {
      const card = cardOf(cut.id);
      if (!card) return;
      const st = $('[data-role="status"]', card);
      const src = $('[data-role="imgsrc"]', card);
      const rec = images.get(cut.id);
      const ok = cut.approved && allChecks(cut);
      card.classList.toggle('is-approved', ok);
      if (rec) {
        st.textContent = rec.source === 'api' ? 'AI 원화' : '이미지 있음';
        st.classList.add('ok');
        src.textContent = rec.source === 'api' ? 'AI로 생성한 원화' : '올린 원화';
        src.classList.add('ok');
      } else {
        st.textContent = '이미지 없음';
        st.classList.remove('ok');
        src.textContent = '이미지 없음';
        src.classList.remove('ok');
      }
    });
  }

  /* ---------------- 목록들 (03·04·05) ---------------- */
  let listTimer;
  function refreshLists() {
    clearTimeout(listTimer);
    listTimer = setTimeout(() => {
      renderGenList();
      renderThumbs();
      renderReview();
      updateHeaderBits();
      schedulePaint();
    }, 60);
  }

  function renderGenList() {
    const host = $('#genList');
    if (!state.cuts.length) {
      host.innerHTML = '<p class="note">컷을 먼저 나눠 주세요.</p>';
      return;
    }
    host.innerHTML = state.cuts.map((cut, i) => {
      const rec = images.get(cut.id);
      return `<div class="genrow" data-id="${cut.id}">
        <span class="gn">${i + 1}</span>
        <span class="gstat ${rec ? 'have' : ''}">${rec ? (rec.source === 'api' ? 'AI 원화 완료' : '이미지 등록됨') : '이미지 없음'}</span>
        <button class="mini-btn" type="button" data-act="copy">프롬프트</button>
        <label class="mini-btn drop-in">이미지<input type="file" accept="image/*" hidden data-role="file" data-id="${cut.id}"></label>
        <button class="mini-btn accent" type="button" data-act="gen">AI 생성</button>
      </div>`;
    }).join('');
  }

  function renderThumbs() {
    const host = $('#thumbGrid');
    if (!state.cuts.length) {
      host.innerHTML = '';
      $('#renderNote').textContent = '컷을 나누면 여기에 1080×1350 결과가 바로 보여요.';
      return;
    }
    host.innerHTML = state.cuts.map((cut, i) => `
      <div class="thumb" data-act="view" data-id="${cut.id}">
        <div class="thumb-top"><b>${i + 1}컷</b>${cut.approved && allChecks(cut) ? '<span>승인</span>' : ''}</div>
        <canvas data-cut="${cut.id}" data-scale="0.26"></canvas>
      </div>`).join('');
    $('#renderNote').textContent = '탭하면 크게 볼 수 있어요.';
  }

  function renderReview() {
    const host = $('#reviewList');
    const total = state.cuts.length;
    const approved = state.cuts.filter(c => c.approved && allChecks(c)).length;
    const pct = total ? Math.round(approved / total * 100) : 0;
    $('#revBar').style.width = pct + '%';
    $('#revText').innerHTML = total
      ? `승인 <b>${approved}</b> / ${total}컷 · ${approved === total ? '<span style="color:#2F7F5E">전 컷 승인 완료</span>' : `미승인 ${total - approved}컷`}`
      : '아직 검수할 컷이 없어요.';

    if (!total) { host.innerHTML = ''; return; }

    host.innerHTML = state.cuts.map((cut, i) => {
      const { dialogue, narration } = splitLines(cut);
      const rec = images.get(cut.id);
      const ready = allChecks(cut);
      const done = cut.approved && ready;
      const summary = dialogue || narration || cut.scene || '(대사 없음)';
      return `<div class="revrow ${done ? 'done' : ''}" data-id="${cut.id}">
        <div class="rev-top">
          <div class="rev-thumb"><canvas data-cut="${cut.id}" data-scale="0.09"></canvas></div>
          <div class="rev-name">
            <b>${i + 1}컷 ${i === 0 ? '· 표지' : ''} ${rec ? '' : '<span style="color:#C06A2E;font-weight:700">· 이미지 없음</span>'}</b>
            <span>${esc(summary).replace(/\n/g, ' / ')}</span>
          </div>
          <button class="switch ${done ? 'on' : ''}" type="button" data-act="approve" ${ready ? '' : 'disabled'}>${done ? '승인됨' : '승인'}</button>
        </div>
        <div class="checks">
          <label class="chk ${cut.checks.typo ? 'on' : ''}"><input type="checkbox" data-check="typo" ${cut.checks.typo ? 'checked' : ''}>오탈자 없음</label>
          <label class="chk ${cut.checks.tail ? 'on' : ''}"><input type="checkbox" data-check="tail" ${cut.checks.tail ? 'checked' : ''}>말풍선 꼬리 위치</label>
          <label class="chk ${cut.checks.privacy ? 'on' : ''}"><input type="checkbox" data-check="privacy" ${cut.checks.privacy ? 'checked' : ''}>실명·신원 비노출</label>
        </div>
      </div>`;
    }).join('');
  }

  function updateHeaderBits() {
    const total = state.cuts.length;
    const approved = state.cuts.filter(c => c.approved && allChecks(c)).length;
    $('#heroCount').textContent = `${total}컷`;
    $('#sbCount').textContent = total ? `${total}컷 · 승인 ${approved}/${total}` : '0컷';

    const btn = $('#sbAction');
    if (!total) {
      $('#sbState').textContent = '대본을 붙여넣어 주세요';
      btn.textContent = '대본 입력';
      btn.dataset.mode = 's1';
      btn.disabled = false;
    } else if (approved < total) {
      $('#sbState').textContent = `미승인 ${total - approved}컷이 있어요`;
      btn.textContent = '검수 먼저';
      btn.dataset.mode = 'review';
      btn.disabled = false;
    } else {
      $('#sbState').textContent = '전 컷 승인 완료 · ZIP으로 저장';
      btn.textContent = '일괄 저장';
      btn.dataset.mode = 'export';
      btn.disabled = false;
    }

    const ok = allApproved();
    const ex = $('#btnExport');
    ex.disabled = !ok;
    if (!total) {
      $('#exportNote').innerHTML = '컷을 나누고 검수를 마치면 <b>일괄 저장</b>이 열려요.';
    } else if (!ok) {
      $('#exportNote').innerHTML = `미승인 컷 <b>${total - approved}개</b>가 있어 내보내기를 막았어요. 05 최종 검수를 마저 해주세요.`;
    } else {
      $('#exportNote').innerHTML = `<b>${total}컷 전부 승인 완료.</b> 순서대로 ZIP으로 저장해요.`;
    }
    const noImg = state.cuts.filter(c => !images.has(c.id)).length;
    $('#exportDetail').textContent = noImg
      ? `이미지 없는 컷 ${noImg}개는 ‘그림 자리’ 화면으로 저장돼요. (파일명 01.png, 02.png …)`
      : '파일 이름은 01.png, 02.png … 순서대로 담겨요.';
  }

  /* ---------------- 그림체 UI ---------------- */
  function renderStyleUI() {
    $('#stylePrompt').value = styleState.prompt || DEFAULT_STYLE;
    const host = $('#charEditor');
    host.innerHTML = DEFAULT_CHARS.map(c => {
      const val = Object.prototype.hasOwnProperty.call(styleState.chars, c.key) ? styleState.chars[c.key] : c.desc;
      return `<div class="char">
        <div class="ch-top"><b>${c.name}</b><span>${c.key === c.key ? '' : ''}</span></div>
        <textarea class="ta" rows="2" data-char="${c.key}" placeholder="${esc(c.desc)}">${esc(val)}</textarea>
      </div>`;
    }).join('');
    renderRefs();
    renderKeyState();
  }

  function renderRefs() {
    const host = $('#refStrip');
    if (!refs.length) { host.innerHTML = ''; return; }
    host.innerHTML = refs.map((r) => `<div class="ref-item" data-id="${r.id}">
      <img src="${r.data}" alt="참고 이미지">
      <button type="button" data-act="refdel" data-id="${r.id}" aria-label="삭제">✕</button>
    </div>`).join('');
  }

  function renderKeyState() {
    const el = $('#keyState');
    if (apiKey) {
      el.innerHTML = '<b style="color:#2F7F5E">키가 저장됐어요.</b> 이 브라우저에만 보관하고, AI 생성 버튼을 누를 때만 OpenAI로 보내요.';
      $('#apiKey').value = apiKey;
    } else {
      el.textContent = '키가 없어요. 무료 기본 모드(프롬프트 복사 → 이미지 넣기)로 그대로 진행할 수 있어요.';
      $('#apiKey').value = '';
    }
  }

  /* ---------------- 프롬프트 ---------------- */
  function charLines() {
    return DEFAULT_CHARS.map(c => {
      const d = (Object.prototype.hasOwnProperty.call(styleState.chars, c.key) ? styleState.chars[c.key] : c.desc) || '';
      return d.trim() ? `- ${c.name}: ${d.trim()}` : '';
    }).filter(Boolean).join('\n');
  }

  function buildPrompt(cut, idx, forApi) {
    const out = [];
    out.push('[그림체]');
    out.push((styleState.prompt || DEFAULT_STYLE).trim());
    out.push('');
    out.push('[등장인물]');
    out.push(charLines());
    out.push('');
    out.push('[이 컷]');
    out.push(`- 컷 번호: ${idx + 1}`);
    if (cut.scene.trim()) out.push(`- 상황·배경: ${cut.scene.trim()}`);
    if (cut.action.trim()) out.push(`- 인물 표정·행동: ${cut.action.trim()}`);
    if (cut.sfx.trim()) out.push(`- 효과음·개그 연출: ${cut.sfx.trim()}`);
    const { dialogue } = splitLines(cut);
    if (dialogue) out.push(`- 이 컷의 대사(이미지에는 넣지 않음): ${dialogue.replace(/\n/g, ' / ')}`);
    out.push('');
    out.push('[제작 규칙]');
    out.push('- 1080×1350px, 4:5 세로 캔버스 한 장에 한 컷, 한 장면만');
    out.push('- 여러 컷 합치기·분할·다중 패널·콜라주 금지');
    out.push('- 글자·말풍선·자막·로고·서명 넣지 말 것 (대사는 앱에서 합성)');
    out.push('- 인물 얼굴·체형·머리·선 굵기는 참고 이미지와 똑같이 유지');
    out.push('- 위아래 가장자리에 글자가 들어갈 여백을 넉넉히 비울 것');
    out.push('- 실명·신원을 특정할 수 있는 요소 금지');
    if (refs.length) out.push(`- 첨부한 참고 이미지 ${refs.length}장의 캐릭터 디자인을 그대로 유지`);
    if (forApi) out.push('- Do not include any text, letters, speech bubbles or captions in the image.');
    return out.join('\n');
  }

  /* ---------------- 이미지 처리 ---------------- */
  function readFileAsDataUrl(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => rej(fr.error);
      fr.readAsDataURL(file);
    });
  }

  function loadImageEl(src) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('decode'));
      img.src = src;
    });
  }

  async function shrinkImage(src, maxSide, quality) {
    const img = await loadImageEl(src);
    const r = Math.min(1, maxSide / Math.max(img.width, img.height));
    if (r >= 1 && src.length < 700000) return src;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * r));
    c.height = Math.max(1, Math.round(img.height * r));
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  }

  async function applyImageFile(cutId, file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      toast('이미지 파일만 넣을 수 있어요 (JPG·PNG)');
      return;
    }
    try {
      const raw = await readFileAsDataUrl(file);
      const data = await shrinkImage(raw, 1500, 0.9);
      images.set(cutId, { data, source: 'upload' });
      imgCache.delete(cutId);
      await Idb.put({ id: cutId, data, source: 'upload', at: Date.now() }).catch(() => {
        toast('이미지는 이번 실행 동안만 보관될 수 있어요 (저장 공간 부족)');
      });
      const cut = state.cuts.find(c => c.id === cutId);
      if (cut && cut.approved) { cut.approved = false; saveState(); }
      syncCardStatuses();
      refreshLists();
      schedulePaint();
      toast('이미지를 넣었어요');
    } catch (e) {
      toast('이 이미지를 브라우저가 못 읽어요. JPG·PNG로 저장해서 넣어 주세요.');
    }
  }

  /* ---------------- AI 생성 ---------------- */
  async function generateCut(cutId) {
    const cut = state.cuts.find(c => c.id === cutId);
    if (!cut) return;
    if (!apiKey) {
      toast('OpenAI 키를 먼저 넣어 주세요 (03단계)');
      document.getElementById('s3').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (!cut.scene.trim() && !cut.action.trim() && !cut.lines.trim()) {
      toast('상황이나 대사를 먼저 적어 주세요');
      return;
    }
    const idx = state.cuts.indexOf(cut);
    const btn = document.querySelector(`.genrow[data-id="${cutId}"] [data-act="gen"]`)
      || document.querySelector(`.cut-card[data-id="${cutId}"] [data-act="gen"]`);
    const label = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '생성 중…'; }
    showGenStatus(cutId, '생성 중…');

    try {
      const prompt = buildPrompt(cut, idx, true);
      const json = await callImages(prompt);
      const item = json && json.data && json.data[0];
      let dataUrl = null;
      if (item && item.b64_json) dataUrl = 'data:image/png;base64,' + item.b64_json;
      else if (item && item.url) {
        const r = await fetch(item.url);
        const blob = await r.blob();
        dataUrl = await readFileAsDataUrl(blob);
      }
      if (!dataUrl) throw new Error('이미지 데이터를 못 받았어요');

      images.set(cutId, { data: dataUrl, source: 'api' });
      imgCache.delete(cutId);
      await Idb.put({ id: cutId, data: dataUrl, source: 'api', at: Date.now() }).catch(() => {});
        if (cut.approved) { cut.approved = false; saveState(); }
      syncCardStatuses();
      refreshLists();
      schedulePaint();
      showGenStatus(cutId, 'AI 원화 완료');
      toast(`${idx + 1}컷 원화를 만들었어요`);
    } catch (err) {
      showGenStatus(cutId, '실패');
      toast(String(err.message || err).slice(0, 120));
      console.warn('[toon-studio] generate failed', err);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label || 'AI 생성'; }
    }
  }

  function showGenStatus(cutId, text) {
    const row = document.querySelector(`.genrow[data-id="${cutId}"] .gstat`);
    if (row) { row.textContent = text; row.classList.toggle('have', text === 'AI 원화 완료'); }
  }

  async function callImages(prompt) {
    const headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey };
    const base = { prompt, size: '1024x1536', n: 1 };

    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST', headers,
        body: JSON.stringify(Object.assign({}, base, { model: 'gpt-image-1', quality: state.quality }))
      });
    } catch (e) {
      throw new Error('네트워크 문제로 요청이 막혔어요. 무료 기본 모드(프롬프트 복사 → 이미지 넣기)를 써 주세요.');
    }
    if (res.ok) return res.json();

    const firstText = await res.text().catch(() => '');
    const firstMsg = safeErr(firstText);

    if (res.status === 400 || res.status === 403 || res.status === 404) {
      let res2;
      try {
        res2 = await fetch(API_URL, {
          method: 'POST', headers,
          body: JSON.stringify(Object.assign({}, base, { model: 'dall-e-3', response_format: 'b64_json' }))
        });
      } catch (e) {
        throw new Error('네트워크 문제로 요청이 막혔어요.');
      }
      if (res2.ok) return res2.json();
      const secondMsg = safeErr(await res2.text().catch(() => ''));
      throw new Error(`생성 실패 (${res2.status}) ${secondMsg || firstMsg}`);
    }
    if (res.status === 401) throw new Error('키가 맞지 않아요. OpenAI 키를 다시 확인해 주세요.');
    if (res.status === 429) throw new Error('한도·요청 초과예요. 잠시 뒤 다시 시도해 주세요.');
    throw new Error(`생성 실패 (${res.status}) ${firstMsg}`);
  }

  function safeErr(t) {
    try {
      const o = JSON.parse(t);
      return (o.error && (o.error.message || o.error.code)) || t.slice(0, 160);
    } catch (e) { return String(t || '').slice(0, 160); }
  }

  /* ---------------- 개별/일괄 저장 ---------------- */
  function renderToCanvas(cut, idx, scale) {
    const c = document.createElement('canvas');
    c.width = Math.round(CUT_W * scale);
    c.height = Math.round(CUT_H * scale);
    const ctx = c.getContext('2d');
    drawCut(ctx, cut, idx, scale);
    return c;
  }

  function canvasToBlob(c) {
    return new Promise((res) => c.toBlob(res, 'image/png'));
  }

  function downloadBlob(blob, name) {
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000);
  }

  async function saveOne(cut, idx, withCheck) {
    if (withCheck && !(cut.approved && allChecks(cut))) {
      const ok = confirm(`${idx + 1}컷은 아직 승인 전이에요. 그래도 PNG로 저장할까요?`);
      if (!ok) return;
    }
    const c = renderToCanvas(cut, idx, 1);
    const blob = await canvasToBlob(c);
    downloadBlob(blob, `${String(idx + 1).padStart(2, '0')}.png`);
    toast(`${idx + 1}컷 PNG를 저장했어요`);
  }

  let exporting = false;
  async function exportZip() {
    if (exporting) return;
    if (!allApproved()) {
      toast('미승인 컷이 있어요. 05 최종 검수를 마저 해주세요.');
      document.getElementById('s5').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const noImg = state.cuts.filter(c => !images.has(c.id)).length;
    if (noImg) {
      const ok = confirm(`이미지 없는 컷이 ${noImg}개 있어요. 그 컷은 ‘그림 자리’ 화면으로 저장됩니다. 계속할까요?`);
      if (!ok) return;
    }

    exporting = true;
    const exBtn = $('#btnExport');
    const oldLabel = exBtn.textContent;
    exBtn.disabled = true;

    try {
      const blobs = [];
      for (let i = 0; i < state.cuts.length; i++) {
        exBtn.textContent = `그리는 중 ${i + 1}/${state.cuts.length}`;
        await new Promise(r => setTimeout(r, 20));
        const c = renderToCanvas(state.cuts[i], i, 1);
        blobs.push(await canvasToBlob(c));
      }

      if (typeof JSZip === 'undefined') {
        exBtn.textContent = 'ZIP 없이 저장 중';
        for (let i = 0; i < blobs.length; i++) {
          downloadBlob(blobs[i], `${String(i + 1).padStart(2, '0')}.png`);
          await new Promise(r => setTimeout(r, 450));
        }
        toast('ZIP 라이브러리를 못 불러와 PNG를 하나씩 저장했어요');
      } else {
        exBtn.textContent = 'ZIP 만드는 중…';
        const zip = new JSZip();
        blobs.forEach((b, i) => zip.file(`${String(i + 1).padStart(2, '0')}.png`, b));
        const out = await zip.generateAsync({ type: 'blob' }, (meta) => {
          exBtn.textContent = `ZIP ${Math.round(meta.percent)}%`;
        });
        downloadBlob(out, `여기다툰_${stamp()}.zip`);
        toast(`${blobs.length}컷을 ZIP으로 저장했어요`);
      }
    } catch (e) {
      toast('저장 중 문제가 생겼어요: ' + String(e.message || e));
    } finally {
      exporting = false;
      exBtn.textContent = oldLabel || '일괄 저장 (ZIP)';
      updateHeaderBits();
    }
  }

  /* ---------------- 미리보기 모달 ---------------- */
  let modalIdx = 0;
  function openModal(cutId, idx) {
    modalIdx = typeof idx === 'number' ? idx : state.cuts.findIndex(c => c.id === cutId);
    if (modalIdx < 0) return;
    renderModal();
    $('#modal').hidden = false;
  }
  function renderModal() {
    const cut = state.cuts[modalIdx];
    if (!cut) return;
    $('#modalTitle').textContent = `${modalIdx + 1}컷${modalIdx === 0 ? ' · 표지' : ''} / ${state.cuts.length}컷`;
    const c = $('#modalCanvas');
    c.width = 720; c.height = 900;
    drawCut(c.getContext('2d'), cut, modalIdx, 720 / CUT_W);
  }
  function closeModal() { $('#modal').hidden = true; }

  /* ---------------- 이벤트 ---------------- */
  function bindEvents() {
    /* 대본 */
    $('#btnParse').addEventListener('click', loadScript);
    $('#btnSample').addEventListener('click', () => {
      $('#scriptInput').value = SAMPLE_SCRIPT;
      if (!$('#hookInput').value.trim()) $('#hookInput').value = '육퇴 3초 만에 물 달라는 두 딸';
      state.hook = $('#hookInput').value;
      loadScript();
    });
    $('#btnAddCut').addEventListener('click', () => {
      if (state.cuts.length >= 10) { toast('여기다툰은 10컷까지예요'); return; }
      state.cuts.push(makeCut({}));
      saveState();
      renderCutStack();
      refreshLists();
      const last = $('#cutStack').lastElementChild;
      if (last) last.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    $('#btnClear').addEventListener('click', () => {
      if (!confirm('입력한 대본 글자만 지울게요 (이미 만든 컷 카드는 그대로 남아요).')) return;
      $('#scriptInput').value = '';
      $('#parseInfo').textContent = '대본을 지웠어요. 새로 붙여넣어 주세요.';
    });
    $('#hookInput').addEventListener('input', (e) => {
      state.hook = e.target.value;
      markDirty();
      schedulePaint();
    });

    /* 그림체 */
    $('#stylePrompt').addEventListener('input', (e) => {
      styleState.prompt = e.target.value;
      saveStyle();
    });
    $('#btnStyleReset').addEventListener('click', () => {
      styleState.prompt = DEFAULT_STYLE;
      styleState.chars = {};
      saveStyle();
      renderStyleUI();
      toast('그림체·캐릭터를 기본값으로 되돌렸어요');
    });
    $('#btnCopyStyle').addEventListener('click', async () => {
      const txt = `[그림체]\n${(styleState.prompt || DEFAULT_STYLE).trim()}\n\n[등장인물]\n${charLines()}`;
      const ok = await copyText(txt);
      toast(ok ? '그림체와 캐릭터 설정을 복사했어요' : '복사가 막혔어요. 길게 눌러 복사해 주세요.');
    });
    $('#charEditor').addEventListener('input', (e) => {
      const key = e.target.dataset.char;
      if (!key) return;
      styleState.chars[key] = e.target.value;
      saveStyle();
    });

    /* 참고 이미지 */
    $('#refInput').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      await addRefs(files);
    });
    const refDrop = $('#refDrop');
    ['dragenter', 'dragover'].forEach(ev => refDrop.addEventListener(ev, (e) => { e.preventDefault(); refDrop.classList.add('dragover'); }));
    ['dragleave', 'drop'].forEach(ev => refDrop.addEventListener(ev, (e) => { e.preventDefault(); refDrop.classList.remove('dragover'); }));
    refDrop.addEventListener('drop', async (e) => {
      const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      await addRefs(files);
    });
    $('#refStrip').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act="refdel"]');
      if (!btn) return;
      refs = refs.filter(r => r.id !== btn.dataset.id);
      saveRefs();
      renderRefs();
    });

    /* API 키 */
    $('#btnKeySave').addEventListener('click', () => {
      const v = $('#apiKey').value.trim();
      if (!v) { toast('키를 입력해 주세요'); return; }
      apiKey = v;
      try { localStorage.setItem(LS.key, v); } catch (e) {}
      renderKeyState();
      toast('키를 이 브라우저에만 저장했어요');
    });
    $('#btnKeyDelete').addEventListener('click', () => {
      apiKey = '';
      try { localStorage.removeItem(LS.key); } catch (e) {}
      renderKeyState();
      toast('키를 지웠어요');
    });
    $('#genQuality').addEventListener('change', (e) => {
      state.quality = e.target.value;
      markDirty();
    });

    /* 글자 크기·말풍선 */
    $('#fontScale').addEventListener('input', (e) => {
      state.fontScale = parseFloat(e.target.value);
      $('#fontScaleOut').textContent = Math.round(state.fontScale * 100) + '%';
      markDirty();
      schedulePaint();
    });
    $('#bubbleStyle').addEventListener('change', (e) => {
      state.bubble = e.target.value;
      markDirty();
      schedulePaint();
    });

    /* 컷 카드 위임 */
    $('#cutStack').addEventListener('input', (e) => {
      const card = e.target.closest('.cut-card');
      const field = e.target.dataset.field;
      if (!card || !field || e.target.tagName !== 'TEXTAREA') return;
      const cut = state.cuts.find(c => c.id === card.dataset.id);
      if (!cut) return;
      cut[field] = e.target.value;
      if (cut.approved) { cut.approved = false; syncCardStatuses(); }
      markDirty();
      schedulePaint();
      refreshLists();
    });
    $('#cutStack').addEventListener('change', (e) => {
      if (e.target.dataset.role === 'file') {
        const f = e.target.files && e.target.files[0];
        const id = e.target.dataset.id || (e.target.closest('.cut-card') || {}).dataset.id;
        e.target.value = '';
        if (f && id) applyImageFile(id, f);
        return;
      }
      const card = e.target.closest('.cut-card');
      if (card && e.target.dataset.field === 'tail') {
        const cut = state.cuts.find(c => c.id === card.dataset.id);
        if (!cut) return;
        cut.tail = e.target.value;
        markDirty();
        schedulePaint();
      }
    });

    /* 이미지 선택 (전역: 카드 + 03 목록) */
    document.addEventListener('change', (e) => {
      const el = e.target;
      if (el && el.dataset && el.dataset.role === 'file' && !el.closest('#cutStack')) {
        const f = el.files && el.files[0];
        const id = el.dataset.id;
        el.value = '';
        if (f && id) applyImageFile(id, f);
      }
    });

    /* 액션 위임 */
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;

      if (act === 'view') {
        const id = el.dataset.id || (el.closest('.cut-card') || {}).dataset.id;
        openModal(id);
        return;
      }
      if (act === 'approve') {
        const row = el.closest('.revrow');
        const cut = state.cuts.find(c => c.id === row.dataset.id);
        if (!cut) return;
        if (!allChecks(cut)) { toast('세 가지 체크를 먼저 채워 주세요'); return; }
        cut.approved = !cut.approved;
        markDirty();
        renderReview();
        syncCardStatuses();
        renderThumbs();
        updateHeaderBits();
        schedulePaint();
        return;
      }
      const card = el.closest('.cut-card');
      const holder = el.closest('[data-id]');
      const gid = el.dataset.id || (card || {}).dataset.id || (holder || {}).dataset.id;
      if (!gid) return;
      const cut = state.cuts.find(c => c.id === gid);
      if (!cut) return;
      const idx = state.cuts.indexOf(cut);

      if (act === 'copy') {
        copyText(buildPrompt(cut, idx, false)).then(ok => {
          toast(ok ? `${idx + 1}컷 프롬프트를 복사했어요` : '복사가 막혔어요');
        });
      } else if (act === 'gen') {
        generateCut(gid);
      } else if (act === 'png') {
        saveOne(cut, idx, true);
      } else if (act === 'del') {
        if (!confirm(`${idx + 1}컷 카드를 지울까요?`)) return;
        images.delete(gid);
        imgCache.delete(gid);
        Idb.del(gid).catch(() => {});
        state.cuts.splice(idx, 1);
        markDirty();
        renderCutStack();
        refreshLists();
      }
    });

    /* 검수 체크박스 */
    $('#reviewList').addEventListener('change', (e) => {
      const cb = e.target;
      if (!cb.dataset.check) return;
      const row = cb.closest('.revrow');
      const cut = state.cuts.find(c => c.id === row.dataset.id);
      if (!cut) return;
      cut.checks[cb.dataset.check] = cb.checked;
      if (!allChecks(cut)) cut.approved = false;
      markDirty();
      renderReview();
      syncCardStatuses();
      renderThumbs();
      updateHeaderBits();
      schedulePaint();
    });

    /* 저장 */
    $('#btnExport').addEventListener('click', exportZip);
    $('#sbAction').addEventListener('click', () => {
      const mode = $('#sbAction').dataset.mode;
      if (mode === 'export') exportZip();
      else if (mode === 'review') document.getElementById('s5').scrollIntoView({ behavior: 'smooth', block: 'start' });
      else document.getElementById('s1').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('#btnPreviewAll').addEventListener('click', () => {
      if (!state.cuts.length) { toast('컷을 먼저 나눠 주세요'); return; }
      const firstUn = state.cuts.findIndex(c => !(c.approved && allChecks(c)));
      openModal(null, firstUn >= 0 ? firstUn : 0);
    });

    /* 모달 */
    $('#modalClose').addEventListener('click', closeModal);
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
    $('#modalPrev').addEventListener('click', () => {
      modalIdx = (modalIdx - 1 + state.cuts.length) % state.cuts.length;
      renderModal();
    });
    $('#modalNext').addEventListener('click', () => {
      modalIdx = (modalIdx + 1) % state.cuts.length;
      renderModal();
    });
    $('#modalSave').addEventListener('click', () => {
      const cut = state.cuts[modalIdx];
      if (cut) saveOne(cut, modalIdx, true);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('#modal').hidden) closeModal();
    });

    /* 단계 내비 하이라이트 */
    const navLinks = $$('#stepNav a');
    const obs = new IntersectionObserver((entries) => {
      entries.forEach(en => {
        if (!en.isIntersecting) return;
        const id = en.target.id;
        navLinks.forEach(a => a.classList.toggle('on', a.dataset.step === id));
      });
    }, { rootMargin: '-30% 0px -55% 0px', threshold: 0 });
    navLinks.forEach(a => {
      const sec = document.getElementById(a.dataset.step);
      if (sec) obs.observe(sec);
    });
  }

  async function addRefs(files) {
    if (!files.length) return;
    const room = 3 - refs.length;
    if (room <= 0) { toast('참고 이미지는 3장까지 등록돼요'); return; }
    for (const f of files.slice(0, room)) {
      if (!/^image\//.test(f.type)) continue;
      try {
        const raw = await readFileAsDataUrl(f);
        const data = await shrinkImage(raw, 640, 0.82);
        refs.push({ id: 'r' + Date.now() + Math.floor(Math.random() * 999), data });
      } catch (e) {
        toast('이 이미지는 브라우저가 못 읽어요 (JPG·PNG로 넣어 주세요)');
      }
    }
    saveRefs();
    renderRefs();
    toast('참고 이미지를 등록했어요');
  }

  /* ---------------- 시작 ---------------- */
  async function boot() {
    loadLocal();

    // 화면 값 채우기
    $('#hookInput').value = state.hook || '';
    $('#fontScale').value = String(state.fontScale || 1);
    $('#fontScaleOut').textContent = Math.round((state.fontScale || 1) * 100) + '%';
    $('#bubbleStyle').value = state.bubble || 'round';
    $('#genQuality').value = state.quality || 'medium';

    renderStyleUI();
    bindEvents();

    // 저장된 이미지 불러오기
    try {
      const recs = await Idb.all();
      const ids = new Set(state.cuts.map(c => c.id));
      recs.forEach(r => { if (ids.has(r.id)) images.set(r.id, { data: r.data, source: r.source || 'upload' }); });
    } catch (e) { /* IndexedDB 없이도 동작 */ }

    renderCutStack();
    renderGenList();
    renderThumbs();
    renderReview();
    updateHeaderBits();
    schedulePaint();

    if (state.cuts.length) {
      if (!$('#scriptInput').value) {
        $('#parseInfo').innerHTML = `저장된 <b>${state.cuts.length}컷</b>을 이어서 열었어요.`;
      }
    }

    await ensureFonts();
    schedulePaint();
  }

  function ensureFonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    const jobs = ['400 40px ToonSans', '500 40px ToonSans', '700 40px ToonSans', '800 40px ToonSans']
      .map(f => document.fonts.load(f, '가나다라마바사아자차카타파하').catch(() => null));
    return Promise.all(jobs).catch(() => null);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // 테스트·점검용 (브라우저 콘솔에서만 쓰는 내부 핸들)
  window.__toonStudio = {
    state: () => state,
    loadSample: () => { $('#scriptInput').value = SAMPLE_SCRIPT; $('#hookInput').value = '육퇴 3초 만에 물 달라는 두 딸'; state.hook = $('#hookInput').value; return loadScript(); },
    renderAt: (idx, scale) => renderToCanvas(state.cuts[idx], idx, scale || 1)
  };
})();
