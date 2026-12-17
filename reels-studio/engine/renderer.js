/* ============================================================
   은희 숏폼 제작실 · 캔버스 렌더러
   9:16 (1080×1920 / 720×1280) · 프리셋 5종 · Ken Burns · 자막 타임라인
   ============================================================ */
(function (global) {
  'use strict';

  /* ---------- 폰트 ---------- */
  var FONTS = [
    { id: 'pretendard-eb', name: 'Pretendard ExtraBold', file: 'Pretendard-ExtraBold.woff2', family: 'PretendardEB', weight: '800' },
    { id: 'pretendard-b', name: 'Pretendard Bold', file: 'Pretendard-Bold.woff2', family: 'PretendardB', weight: '700' },
    { id: 'jua', name: 'Jua (주아)', file: 'Jua-Regular.woff2', family: 'JuaR', weight: '400' },
    { id: 'nanum-sr-eb', name: 'NanumSquareRound ExtraBold', file: 'NanumSquareRoundEB.woff2', family: 'NanumSREB', weight: '800' },
    { id: 'black-han', name: 'Black Han Sans', file: 'BlackHanSans-Regular.woff2', family: 'BlackHanSansR', weight: '400' },
    { id: 'nanum-gothic', name: 'Nanum Gothic', file: 'NanumGothic-Regular.woff2', family: 'NanumGothicR', weight: '400' }
  ];

  var loaded = {};

  function fontById(id) {
    return FONTS.filter(function (f) { return f.id === id; })[0] || FONTS[0];
  }

  function loadFont(id) {
    var f = fontById(id);
    if (loaded[f.id]) return loaded[f.id];
    loaded[f.id] = new Promise(function (resolve) {
      try {
        var face = new FontFace(f.family, 'url("./assets/fonts/' + f.file + '")', { weight: f.weight });
        face.load().then(function (ff) {
          document.fonts.add(ff);
          resolve(f.family);
        }).catch(function () { resolve(f.family); });
      } catch (e) { resolve(f.family); }
    });
    return loaded[f.id];
  }

  function family(id) { return '"' + fontById(id).family + '", "Noto Sans KR", sans-serif'; }

  /* ---------- 기본 유틸 ---------- */
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // 글자 단위 줄바꿈 (한국어: 공백·글자 폭 기준)
  function wrapLines(ctx, text, maxWidth, maxLines) {
    var out = [];
    String(text || '').split('\n').forEach(function (para) {
      if (!para) { out.push(''); return; }
      var line = '';
      for (var i = 0; i < para.length; i++) {
        var test = line + para[i];
        if (ctx.measureText(test).width > maxWidth && line) {
          out.push(line);
          line = para[i];
        } else {
          line = test;
        }
      }
      if (line) out.push(line);
    });
    if (maxLines && out.length > maxLines) {
      out = out.slice(0, maxLines);
      out[maxLines - 1] = out[maxLines - 1].slice(0, Math.max(1, out[maxLines - 1].length - 1)) + '…';
    }
    return out;
  }

  function drawLines(ctx, lines, x, y, lineHeight, align) {
    ctx.textAlign = align || 'left';
    lines.forEach(function (l, i) { ctx.fillText(l, x, y + i * lineHeight); });
    return y + lines.length * lineHeight;
  }

  function alphaAt(t, start, end, fade) {
    fade = fade === undefined ? 0.28 : fade;
    if (t < start) return 0;
    if (t > end) return 0;
    var a = 1;
    if (t < start + fade) a = (t - start) / fade;
    if (t > end - fade * 0.6) a = Math.max(0, (end - t) / (fade * 0.6));
    return clamp(a, 0, 1);
  }

  /* ---------- 이미지/영상 그리기 ---------- */
  function drawBlurBackdrop(ctx, src, W, H) {
    var sw = src.videoWidth || src.naturalWidth || src.width;
    var sh = src.videoHeight || src.naturalHeight || src.height;
    if (!sw || !sh) return;
    var scale = Math.max(W / sw, H / sh) * 1.14;
    var dw = sw * scale, dh = sh * scale;
    ctx.save();
    try { ctx.filter = 'blur(' + Math.round(W * 0.045) + 'px) saturate(1.15) brightness(0.82)'; } catch (e) {}
    ctx.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
    ctx.restore();
  }

  function drawCover(ctx, src, W, H, scale, dx, dy) {
    var sw = src.videoWidth || src.naturalWidth || src.width;
    var sh = src.videoHeight || src.naturalHeight || src.height;
    if (!sw || !sh) return;
    var s = Math.max(W / sw, H / sh) * (scale || 1);
    var dw = sw * s, dh = sh * s;
    var x = (W - dw) / 2 + (dx || 0);
    var y = (H - dh) / 2 + (dy || 0);
    ctx.drawImage(src, x, y, dw, dh);
  }

  function drawContain(ctx, src, W, H, scale) {
    var sw = src.videoWidth || src.naturalWidth || src.width;
    var sh = src.videoHeight || src.naturalHeight || src.height;
    if (!sw || !sh) return;
    var s = Math.min(W / sw, H / sh) * (scale || 1);
    var dw = sw * s, dh = sh * s;
    ctx.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }

  function drawMedia(ctx, item, W, H, progress, kenBurns, preset) {
    var src = item.el;
    if (!src) return;
    var sw = src.videoWidth || src.naturalWidth || src.width || 1;
    var sh = src.videoHeight || src.naturalHeight || src.height || 1;
    var aspect = sw / sh;
    var target = W / H;
    var kb = kenBurns ? (1 + 0.075 * progress) : 1;

    ctx.save();
    ctx.fillStyle = '#0f0d0c';
    ctx.fillRect(0, 0, W, H);

    // 집누누형: 상하 여백 없이 어떤 비율이든 꽉 채운다 (정방형·가로는 가운데 기준 크롭)
    if (preset === 'zipnunu') {
      var panZ = (progress - 0.5) * W * 0.012;
      drawCover(ctx, src, W, H, kb, panZ, -(kb - 1) * H * 0.22);
      ctx.restore();
      return;
    }

    if (Math.abs(aspect - target) < 0.13) {
      // 세로 영상/사진 → 꽉 차게
      if (kb > 1) {
        var pan = (progress - 0.5) * W * 0.02;
        drawCover(ctx, src, W, H, kb, pan, -(kb - 1) * H * 0.28);
      } else {
        drawCover(ctx, src, W, H, 1, 0, 0);
      }
    } else {
      // 정방형·가로 → 상하 블러 배경 + 원본 중앙 배치
      drawBlurBackdrop(ctx, src, W, H);
      drawContain(ctx, src, W, H, 0.985 + (kenBurns ? 0.02 * progress : 0));
    }
    ctx.restore();
  }

  function scrims(ctx, W, H, strength, preset) {
    if (preset === 'zipnunu') {
      // 상단은 완전히 비우고, 하단 자막 자리만 살짝 어둡게
      var gz = ctx.createLinearGradient(0, H * 0.46, 0, H);
      gz.addColorStop(0, 'rgba(10,8,7,0)');
      gz.addColorStop(0.55, 'rgba(10,8,7,0.20)');
      gz.addColorStop(1, 'rgba(10,8,7,0.52)');
      ctx.fillStyle = gz;
      ctx.fillRect(0, H * 0.46, W, H * 0.54);
      return;
    }
    var g1 = ctx.createLinearGradient(0, 0, 0, H * 0.38);
    g1.addColorStop(0, 'rgba(12,10,9,' + (0.55 * strength) + ')');
    g1.addColorStop(1, 'rgba(12,10,9,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H * 0.38);

    var g2 = ctx.createLinearGradient(0, H * 0.52, 0, H);
    g2.addColorStop(0, 'rgba(12,10,9,0)');
    g2.addColorStop(1, 'rgba(12,10,9,' + (0.68 * strength) + ')');
    ctx.fillStyle = g2;
    ctx.fillRect(0, H * 0.52, W, H * 0.48);
  }

  /* ---------- 뱃지 ---------- */
  function drawBadge(ctx, W, H, state, alpha) {
    var b = state.texts.badge;
    if (!b.on || !b.text) return;
    var fs = Math.round(W * 0.032);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '800 ' + fs + 'px ' + family(state.style.badgeFont || state.style.font);
    var tw = ctx.measureText(b.text).width;
    var padX = fs * 0.9, padY = fs * 0.62;
    var bw = tw + padX * 2, bh = fs + padY * 2;
    var colors = {
      garden: ['#FF7A1A', '#fff'],
      choice: ['rgba(255,255,255,0.94)', '#1c1a18'],
      vlog: ['rgba(28,26,24,0.72)', '#fff'],
      free: ['rgba(18,16,15,0.55)', '#fff']
    }[state.preset] || ['rgba(255,255,255,0.9)', '#1c1a18'];
    ctx.fillStyle = colors[0];
    roundRect(ctx, W * 0.055, H * 0.055, bw, bh, bh / 2);
    ctx.fill();
    ctx.fillStyle = colors[1];
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text, W * 0.055 + padX, H * 0.055 + bh / 2 + fs * 0.03);
    ctx.restore();
  }

  /* ---------- 상단 2줄 제목 ---------- */
  function drawTitle(ctx, W, H, state, alpha, yStart) {
    var t = state.texts.title;
    if (!t.on || (!t.line1 && !t.line2)) return;
    var base = state.preset === 'vlog' ? 0.062 : 0.055;
    var fs = Math.round(W * base);
    var lh = fs * 1.2;
    var maxW = W * 0.88;
    var x = W * 0.055;
    var y = yStart === undefined ? H * 0.145 : yStart;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '800 ' + fs + 'px ' + family(state.style.font);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.42)';
    ctx.shadowBlur = fs * 0.28;
    ctx.shadowOffsetY = fs * 0.06;

    var l1 = wrapLines(ctx, t.line1, maxW, 2);
    var lineNo = 0;
    l1.forEach(function (ln) {
      ctx.fillStyle = state.style.titleColor || '#ffffff';
      ctx.fillText(ln, x, y + lineNo * lh);
      lineNo++;
    });
    if (t.line2) {
      var l2 = wrapLines(ctx, t.line2, maxW, 2);
      l2.forEach(function (ln) {
        ctx.fillStyle = state.preset === 'garden' ? (state.style.accent2 || '#FFE033')
          : (state.style.titleColor2 || state.style.accent2 || '#FFE033');
        ctx.fillText(ln, x, y + lineNo * lh);
        lineNo++;
      });
    }
    ctx.restore();
  }

  /* ---------- 하단 자막 ---------- */
  function drawSubtitle(ctx, W, H, state, alpha, bottomY) {
    var s = state.texts.subtitle;
    if (!s.on || !s.text) return;
    var fs = Math.round(W * 0.036);
    var maxW = W * 0.86;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '700 ' + fs + 'px ' + family(state.style.font);
    var lines = wrapLines(ctx, s.text, maxW, 3);
    var lh = fs * 1.42;
    var padX = fs * 0.85, padY = fs * 0.62;
    var boxW = 0;
    lines.forEach(function (l) { boxW = Math.max(boxW, ctx.measureText(l).width); });
    boxW = Math.min(maxW + padX * 2, boxW + padX * 2);
    var boxH = lines.length * lh + padY * 2 - fs * 0.28;
    var bx = (W - boxW) / 2;
    var by = (bottomY || H * 0.79) - boxH;

    if (state.preset === 'vlog') {
      // 아이폰 알림창 스타일 자막 (카드 폭에 맞춰 다시 줄바꿈)
      drawNotification(ctx, W, H, state, s.text, fs, bottomY || H * 0.845, alpha);
      ctx.restore();
      return;
    }

    ctx.fillStyle = state.style.subBg === false ? 'rgba(0,0,0,0)' : 'rgba(16,14,13,0.52)';
    if (state.style.subBg !== false) {
      roundRect(ctx, bx, by, boxW, boxH, fs * 0.5);
      ctx.fill();
    }
    ctx.fillStyle = state.style.subColor || '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    lines.forEach(function (l, i) {
      ctx.fillText(l, W / 2, by + padY + i * lh);
    });
    ctx.restore();
  }

  // 아이폰 알림 배너 스타일 자막
  function drawNotification(ctx, W, H, state, text, fs, bottomY, alpha) {
    var cardW = W * 0.9;
    var padX = W * 0.032;
    var padY = W * 0.026;
    var iconS = fs * 1.35;
    var labelFs = Math.round(fs * 0.58);
    var lh = fs * 1.26;
    var cx = (W - cardW) / 2;

    ctx.save();
    ctx.globalAlpha = alpha;

    var textX = cx + padX + iconS + fs * 0.42;
    var bodyW = cx + cardW - padX - textX;

    ctx.font = '700 ' + fs + 'px ' + family(state.style.font);
    var lines = wrapLines(ctx, text, bodyW, 3);
    var textH = labelFs + fs * 0.34 + lines.length * lh;
    var innerH = Math.max(iconS, textH);
    var cardH = innerH + padY * 2;
    var cy = bottomY - cardH;

    // 카드
    ctx.fillStyle = 'rgba(250,250,252,0.94)';
    roundRect(ctx, cx, cy, cardW, cardH, fs * 0.85);
    ctx.fill();

    // 앱 아이콘
    var ix = cx + padX, iy = cy + padY;
    var ig = ctx.createLinearGradient(ix, iy, ix + iconS, iy + iconS);
    ig.addColorStop(0, '#FFB76B');
    ig.addColorStop(1, '#FF7A9C');
    ctx.fillStyle = ig;
    roundRect(ctx, ix, iy, iconS, iconS, iconS * 0.28);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 ' + Math.round(iconS * 0.42) + 'px ' + family(state.style.font);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('오늘', ix + iconS / 2, iy + iconS / 2 + iconS * 0.02);

    // 앱 이름 + 시간
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(72,66,60,0.66)';
    ctx.font = '700 ' + labelFs + 'px ' + family(state.style.font);
    ctx.fillText('지금', textX, cy + padY);

    // 본문
    ctx.fillStyle = '#1b1917';
    ctx.font = '700 ' + fs + 'px ' + family(state.style.font);
    var by = cy + padY + labelFs + fs * 0.34;
    lines.forEach(function (l, i) {
      ctx.fillText(l, textX, by + i * lh);
    });
    ctx.restore();
  }

  /* ---------- 1·2·3 선택지 ---------- */
  function drawChoices(ctx, W, H, state, alpha) {
    var c = state.texts.choices;
    if (!c.on || !c.items || !c.items.filter(Boolean).length) return;
    var items = c.items.filter(function (x) { return String(x || '').trim(); });
    var fs = Math.round(W * 0.036);
    var rowH = fs * 2.05;
    var gap = fs * 0.42;
    var cardW = W * 0.86;
    var cx = (W - cardW) / 2;
    var totalH = items.length * rowH + (items.length - 1) * gap;
    var startY = H * 0.545 - totalH / 2 + H * 0.06;

    ctx.save();
    items.forEach(function (txt, i) {
      var a = alpha * clamp((alpha > 0.98 ? 1 : alpha) * (1 - i * 0.04), 0, 1);
      var y = startY + i * (rowH + gap);
      ctx.globalAlpha = a;

      ctx.fillStyle = 'rgba(18,16,15,0.62)';
      roundRect(ctx, cx, y, cardW, rowH, rowH / 2);
      ctx.fill();

      // 번호 원
      var r = rowH * 0.33;
      var nx = cx + rowH * 0.55, ny = y + rowH / 2;
      ctx.beginPath();
      ctx.arc(nx, ny, r, 0, Math.PI * 2);
      var g = ctx.createLinearGradient(nx - r, ny - r, nx + r, ny + r);
      g.addColorStop(0, '#FFC46B');
      g.addColorStop(1, '#FF7A9C');
      ctx.fillStyle = g;
      ctx.fill();

      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 ' + Math.round(r * 1.15) + 'px ' + family(state.style.font);
      ctx.fillText(String(i + 1), nx, ny + r * 0.04);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 ' + fs + 'px ' + family(state.style.font);
      var lines = wrapLines(ctx, txt, cardW - (rowH * 1.2) - fs * 0.6, 2);
      var ly = ny - (lines.length - 1) * fs * 0.62;
      ctx.textBaseline = 'middle';
      lines.forEach(function (l, k) {
        ctx.fillText(l, nx + r + fs * 0.55, ly + k * fs * 1.24);
      });
    });
    ctx.restore();
  }

  /* ---------- 집누누형: 단계 알약 배지 + 2줄 테두리 자막 ---------- */
  // 단어(공백) 단위 줄바꿈 — 한글 자막이 어절 중간에서 끊기지 않는다
  function wrapWords(ctx, text, maxWidth) {
    var out = [];
    String(text || '').split('\n').forEach(function (para) {
      var words = String(para).trim().split(/\s+/).filter(Boolean);
      if (!words.length) return;
      var line = '';
      words.forEach(function (w) {
        var test = line ? line + ' ' + w : w;
        if (ctx.measureText(test).width > maxWidth && line) {
          out.push(line);
          line = w;
        } else {
          line = test;
        }
      });
      if (line) out.push(line);
    });
    return out;
  }

  function drawStepCaption(ctx, W, H, state, alpha, stepText, clipSub) {
    var s = state.texts.subtitle;
    var step = String(stepText || '').trim();
    var subText = String(clipSub || '').trim() || String(s.text || '');
    var subOn = s.on !== false && String(subText).trim();
    if (!step && !subOn) return;

    var fs = Math.round(W * 0.043);          // 1080 기준 약 46px
    var lh = Math.round(fs * 1.3);
    var maxW = W * 0.84;
    var bottomY = H * 0.818;                 // 아이콘·프로필 영역 바로 위

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 자막 2줄: 단어 단위로 끊고, 2줄을 넘으면 글자를 조금씩 줄여서 맞춘다
    var lines = [];
    if (subOn) {
      for (var k = 0; k < 4; k++) {
        ctx.font = '700 ' + fs + 'px ' + family(state.style.font);
        lh = Math.round(fs * 1.3);
        lines = wrapWords(ctx, subText, maxW).filter(function (l) { return String(l).length; });
        if (lines.length <= 2) break;
        fs = Math.round(fs * 0.92);
      }
      if (lines.length > 2) {
        lines = lines.slice(0, 2);
        lines[1] = lines[1].slice(0, Math.max(1, lines[1].length - 1)) + '…';
      }
    }

    if (lines.length) {
      var blockTop = bottomY - lines.length * lh;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = Math.max(4, fs * 0.15);
      ctx.strokeStyle = 'rgba(34,21,10,0.94)';   // 짙은 갈색 테두리
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = fs * 0.34;
      lines.forEach(function (l, i) {
        var y = blockTop + lh * (i + 0.5);
        ctx.strokeText(l, W / 2, y);
      });
      ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.fillStyle = state.style.subColor || '#FFFFFF';
      lines.forEach(function (l, i) {
        var y = blockTop + lh * (i + 0.5);
        ctx.fillText(l, W / 2, y);
      });
    }

    // 단계 알약 배지 (자막 바로 위 중앙)
    if (step) {
      var fsB = Math.round(W * 0.031);          // 1080 기준 약 33px
      var padX = fsB * 0.92, padY = fsB * 0.52;
      var bh = fsB + padY * 2;
      var gap = fsB * 0.58;
      var anchor = lines.length ? (bottomY - lines.length * lh) : bottomY;
      var by = anchor - gap - bh;

      ctx.font = '800 ' + fsB + 'px ' + family(state.style.badgeFont || state.style.font);
      var tw = ctx.measureText(step).width;
      var bw = Math.min(W * 0.78, tw + padX * 2);
      var bx = (W - bw) / 2;

      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = fsB * 0.35;
      ctx.fillStyle = 'rgba(20,20,20,0.78)';
      roundRect(ctx, bx, by, bw, bh, bh / 2);
      ctx.fill();
      ctx.shadowColor = 'rgba(0,0,0,0)';

      ctx.fillStyle = '#FDE68A';                 // 연한 크림/노랑
      ctx.textBaseline = 'middle';
      var t = step;
      if (tw > bw - padX * 2) {                  // 알약 폭을 넘으면 말줄임
        while (t.length > 2 && ctx.measureText(t + '…').width > bw - padX * 2) t = t.slice(0, -1);
        t = t + '…';
      }
      ctx.fillText(t, W / 2, by + bh / 2 + fsB * 0.03);
    }
    ctx.restore();
  }

  /* ---------- 하단 CTA ---------- */
  function drawCta(ctx, W, H, state, alpha) {
    var c = state.texts.cta;
    if (!c.on || !c.text) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    var fs = Math.round(W * 0.03);
    ctx.font = '800 ' + fs + 'px ' + family(state.style.font);
    var tw = ctx.measureText(c.text).width;
    var padX = fs * 0.95, padY = fs * 0.55;
    var bw = tw + padX * 2, bh = fs + padY * 2;
    var bx = (W - bw) / 2, by = H * 0.885;
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    roundRect(ctx, bx, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.fillStyle = '#1d1a18';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(c.text, W / 2, by + bh / 2 + fs * 0.03);
    ctx.restore();
  }

  /* ---------- 메인 ---------- */
  function clipBounds(state, idx) {
    var n = state.clips.length || 1;
    var per = state.duration / n;
    return { start: idx * per, end: (idx + 1) * per, per: per };
  }

  function drawFrame(canvas, state, t) {
    var W = canvas.width, H = canvas.height;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    var clips = state.clips;
    if (!clips.length) {
      // 빈 상태
      var g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#2a2320');
      g.addColorStop(1, '#151110');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 ' + Math.round(W * 0.038) + 'px ' + family(state.style.font);
      ctx.fillText('사진이나 영상을 넣어주세요', W / 2, H / 2);
      ctx.font = '400 ' + Math.round(W * 0.026) + 'px ' + family(state.style.font);
      ctx.fillText('아래 1번 단계에서 고르면 바로 보여요', W / 2, H / 2 + W * 0.055);
      return;
    }

    var n = clips.length;
    var per = state.duration / n;
    var idx = clamp(Math.floor(t / per), 0, n - 1);
    var local = clamp((t - idx * per) / per, 0, 1);
    var item = clips[idx];

    drawMedia(ctx, item, W, H, local, state.kenBurns, state.preset);
    scrims(ctx, W, H, state.preset === 'vlog' ? 0.9 : 1, state.preset);

    var texts = state.texts;
    var titleA = alphaAt(t, texts.title.start, texts.title.end);
    var subA = alphaAt(t, texts.subtitle.start, texts.subtitle.end);
    var chA = alphaAt(t, texts.choices.start, texts.choices.end);
    var ctaA = alphaAt(t, texts.cta.start, texts.cta.end);
    var badgeA = alphaAt(t, 0, state.duration, 0.4);

    if (state.preset !== 'zipnunu') drawBadge(ctx, W, H, state, badgeA);

    if (state.preset === 'zipnunu') {
      // 상단 비움 · 하단 1/3에 단계 배지 + 2줄 테두리 자막만
      drawStepCaption(ctx, W, H, state, subA, item.step, item.sub);
    } else if (state.preset === 'choice') {
      drawTitle(ctx, W, H, state, titleA, H * 0.15);
      drawSubtitle(ctx, W, H, state, subA, H * 0.44);
      drawChoices(ctx, W, H, state, chA);
      drawCta(ctx, W, H, state, ctaA);
    } else if (state.preset === 'vlog') {
      drawTitle(ctx, W, H, state, titleA, H * 0.115);
      drawSubtitle(ctx, W, H, state, subA, H * 0.845);
      drawCta(ctx, W, H, state, ctaA);
    } else {
      drawTitle(ctx, W, H, state, titleA, H * 0.135);
      drawSubtitle(ctx, W, H, state, subA, H * 0.83);
      drawCta(ctx, W, H, state, ctaA);
    }

    // 진행 바
    if (state.progressBar) {
      var p = clamp(t / state.duration, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, H - Math.round(H * 0.004), W, Math.round(H * 0.004));
      ctx.fillStyle = '#FFD36B';
      ctx.fillRect(0, H - Math.round(H * 0.004), W * p, Math.round(H * 0.004));
    }
  }

  global.Renderer = {
    FONTS: FONTS,
    fontById: fontById,
    loadFont: loadFont,
    family: family,
    drawFrame: drawFrame,
    clipBounds: clipBounds
  };
})(window);
