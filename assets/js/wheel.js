// assets/js/wheel.js
(() => {
  'use strict';

  const STORAGE_KEY = 'randomWheel.v1';
  const LEGACY_KEY = 'wheelQuestions';
  const LEGACY_DEFAULT_QUESTIONS = ['Câu hỏi 1', 'Câu hỏi 2', 'Câu hỏi 3'];
  const DEFAULT_DURATION = '3000-5000';
  const DURATIONS = {
    '3000-5000': [3000, 5000],
    '5000-7000': [5000, 7000],
    '7000-10000': [7000, 10000],
  };
  const MAX_QUESTIONS = 1000;
  const TAU = Math.PI * 2;
  const SETTLE_MS = 520;
  const TOAST_MS = 6000;

  const PALETTE = [
    '#4f46e5', '#e11d48', '#f59e0b', '#0f766e', '#2563eb', '#9333ea',
    '#c2410c', '#15803d', '#db2777', '#0e7490', '#facc15', '#dc2626',
  ];
  const LIGHT_TEXT = '#ffffff';
  const DARK_TEXT = '#1b1300';
  const EMPTY_FILL = '#e8e4f7';
  const EMPTY_STROKE = '#a79fd6';
  const FONT_FAMILY = '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (id) => document.getElementById(id);

  const els = {
    stage: $('stage'),
    wheelWrap: $('wheelWrap'),
    wheel: $('wheel'),
    canvas: $('wheelCanvas'),
    spinBtn: $('spinBtn'),
    hubText: $('hubText'),
    status: $('status'),
    exitStageBtn: $('exitStageBtn'),
    panel: $('panel'),
    countBadge: $('countBadge'),
    textarea: $('questionInput'),
    notice: $('notice'),
    shuffleBtn: $('shuffleBtn'),
    clearAllBtn: $('clearAllBtn'),
    suggestBtns: Array.from(document.querySelectorAll('.suggestion-btn')),
    durationInputs: Array.from(document.querySelectorAll('input[name="spinDuration"]')),
    soundToggle: $('toggleSoundCheckbox'),
    fullscreenBtn: $('fullscreenBtn'),
    fullscreenLabel: $('fullscreenLabel'),
    resultDialog: $('resultDialog'),
    resultText: $('resultText'),
    spinAgainBtn: $('spinAgainBtn'),
    closeResultBtn: $('closeResultBtn'),
    removeQuestionBtn: $('removeQuestionBtn'),
    confirmDialog: $('confirmDialog'),
    confirmTitle: $('confirmTitle'),
    confirmText: $('confirmText'),
    confirmCancelBtn: $('confirmCancelBtn'),
    confirmOkBtn: $('confirmOkBtn'),
    toast: $('toast'),
    toastMsg: $('toastMsg'),
    toastUndo: $('toastUndo'),
  };
  const ctx = els.canvas.getContext('2d');

  const state = {
    questions: [],
    sound: true,
    duration: DEFAULT_DURATION,
    phase: 'idle', // idle | spinning | settling
    loading: false,
    rotation: 0,
    resultIndex: -1,
    colors: [],
    pendingInput: 0,
    toastTimer: 0,
    toastUndo: null,
    confirmResolve: null,
    buildRaf: 0,
  };

  const audio = { spin: null, result: null };

  // ---------- Helpers ----------
  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function clip(text, max = 64) {
    const flat = String(text).replace(/\s+/g, ' ').trim();
    const chars = Array.from(flat);
    if (chars.length <= max) return flat;
    return chars.slice(0, max - 1).join('').trimEnd() + '…';
  }

  function parseLines(text) {
    return String(text)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, MAX_QUESTIONS);
  }

  function sanitizeStoredQuestions(value) {
    if (!Array.isArray(value)) return null;
    return value
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, MAX_QUESTIONS);
  }

  function arraysEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  // ---------- Color ----------
  function channel(value) {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function luminance(hex) {
    const raw = hex.replace('#', '');
    const r = parseInt(raw.slice(0, 2), 16);
    const g = parseInt(raw.slice(2, 4), 16);
    const b = parseInt(raw.slice(4, 6), 16);
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  }

  function contrastRatio(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    const hi = Math.max(la, lb);
    const lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }

  const textColorCache = new Map();
  function textColorFor(background) {
    if (!textColorCache.has(background)) {
      textColorCache.set(
        background,
        contrastRatio(background, LIGHT_TEXT) >= contrastRatio(background, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT
      );
    }
    return textColorCache.get(background);
  }

  function segmentColors(count) {
    const out = new Array(count);
    for (let i = 0; i < count; i++) {
      let bg = PALETTE[i % PALETTE.length];
      if (count > 1 && i === count - 1 && bg === out[0].bg) {
        bg = PALETTE[(i + 1) % PALETTE.length];
        if (bg === out[i - 1].bg) bg = PALETTE[(i + 2) % PALETTE.length];
      }
      out[i] = { bg, fg: textColorFor(bg) };
    }
    return out;
  }

  // ---------- Storage ----------
  function storageGet(key) {
    try {
      return { ok: true, value: window.localStorage.getItem(key) };
    } catch (err) {
      console.warn('Không đọc được localStorage:', err);
      return { ok: false, value: null };
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (err) {
      console.warn('Không lưu được localStorage:', err);
      return false;
    }
  }

  function setNotice(source, message) {
    els.notice.dataset.source = source;
    els.notice.textContent = message;
    els.notice.hidden = false;
  }

  function clearNotice(source) {
    if (els.notice.hidden) return;
    if (source && els.notice.dataset.source !== source) return;
    els.notice.hidden = true;
    els.notice.textContent = '';
    delete els.notice.dataset.source;
  }

  function saveData() {
    const ok = storageSet(
      STORAGE_KEY,
      JSON.stringify({ questions: state.questions, sound: state.sound, duration: state.duration })
    );
    if (ok) clearNotice('storage');
    else setNotice('storage', 'Không lưu được vào trình duyệt — thay đổi chỉ còn trong phiên này.');
    return ok;
  }

  function loadState() {
    let saved = null;
    let migrated = false;
    const current = storageGet(STORAGE_KEY);
    if (current.ok && current.value) {
      try {
        const parsed = JSON.parse(current.value);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) saved = parsed;
        else console.warn('Dữ liệu lưu không đúng định dạng, dùng mặc định.');
      } catch (err) {
        console.warn('Dữ liệu lưu bị hỏng, dùng mặc định:', err);
      }
    }
    if (!saved) {
      const legacy = storageGet(LEGACY_KEY);
      if (legacy.ok && legacy.value) {
        try {
          const arr = JSON.parse(legacy.value);
          if (Array.isArray(arr)) {
            saved = { questions: arr };
            migrated = true;
          }
        } catch (err) {
          console.warn('Dữ liệu wheelQuestions cũ bị hỏng, bỏ qua:', err);
        }
      }
    }
    const storedQuestions = saved ? sanitizeStoredQuestions(saved.questions) : null;
    // Bản cũ lưu sẵn 3 câu mẫu; bỏ để người dùng gõ ngay, vẫn giữ câu họ thêm sau đó.
    const hasLegacyDefaults =
      storedQuestions !== null &&
      LEGACY_DEFAULT_QUESTIONS.every((question, i) => storedQuestions[i] === question);
    state.questions =
      storedQuestions === null
        ? []
        : hasLegacyDefaults
          ? storedQuestions.slice(LEGACY_DEFAULT_QUESTIONS.length)
          : storedQuestions;
    state.sound = saved && typeof saved.sound === 'boolean' ? saved.sound : true;
    state.duration =
      saved && Object.prototype.hasOwnProperty.call(DURATIONS, saved.duration)
        ? saved.duration
        : DEFAULT_DURATION;
    if (migrated || hasLegacyDefaults) saveData();
  }

  // ---------- Toast ----------
  function hideToast() {
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = 0;
    }
    state.toastUndo = null;
    els.toast.hidden = true;
    els.toastUndo.hidden = true;
  }

  function showToast(message, undoSnapshot) {
    hideToast();
    els.toastMsg.textContent = message;
    if (undoSnapshot) {
      state.toastUndo = undoSnapshot.slice();
      els.toastUndo.hidden = false;
    }
    els.toast.hidden = false;
    state.toastTimer = window.setTimeout(hideToast, TOAST_MS);
  }

  // ---------- Drawing ----------
  function wrapLines(text, maxWidth, maxLines) {
    const flat = String(text).replace(/\s+/g, ' ').trim();
    const words = flat.split(' ').filter(Boolean);
    const tokens = [];
    for (const word of words) {
      if (ctx.measureText(word).width <= maxWidth) {
        tokens.push(word);
        continue;
      }
      let part = '';
      for (const ch of Array.from(word)) {
        const test = part + ch;
        if (part && ctx.measureText(test).width > maxWidth) {
          tokens.push(part);
          part = ch;
        } else {
          part = test;
        }
      }
      if (part) tokens.push(part);
    }
    const lines = [];
    let current = '';
    let truncated = false;
    for (const token of tokens) {
      if (!current) {
        current = token;
        continue;
      }
      const candidate = current + ' ' + token;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = token;
        if (lines.length === maxLines) {
          truncated = true;
          break;
        }
      }
    }
    if (!truncated && current && lines.length < maxLines) lines.push(current);
    if (truncated && lines.length) {
      let last = lines[lines.length - 1];
      const chars = Array.from(last);
      while (chars.length > 1 && ctx.measureText(chars.join('') + '…').width > maxWidth) {
        chars.pop();
      }
      lines[lines.length - 1] = chars.join('') + '…';
    }
    return { lines, truncated };
  }

  function fitLabel(text, maxWidth, maxHeight, options) {
    const { minFont, maxFont, maxLines } = options;
    let usable = null;
    for (let cap = 1; cap <= maxLines; cap++) {
      const fontSize = Math.min(maxFont, maxHeight / (1.18 * cap));
      if (fontSize < minFont) break;
      ctx.font = `700 ${fontSize}px ${FONT_FAMILY}`;
      const result = wrapLines(text, maxWidth, cap);
      const lineHeight = fontSize * 1.18;
      usable = { fontSize, lineHeight, lines: result.lines };
      if (!result.truncated) return usable;
    }
    if (!usable) {
      const fontSize = Math.max(minFont, Math.min(maxFont, maxHeight / 1.18));
      ctx.font = `700 ${fontSize}px ${FONT_FAMILY}`;
      const result = wrapLines(text, maxWidth, 1);
      usable = { fontSize, lineHeight: fontSize * 1.18, lines: result.lines };
    }
    return usable;
  }

  function drawFittedLabel(text, x, y, maxWidth, maxHeight, options) {
    const layout = fitLabel(text, maxWidth, maxHeight, options);
    ctx.font = `700 ${layout.fontSize}px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const firstY = y - ((layout.lines.length - 1) * layout.lineHeight) / 2;
    for (let i = 0; i < layout.lines.length; i++) {
      ctx.fillText(layout.lines[i], x, firstY + i * layout.lineHeight);
    }
  }

  function drawWheel(size, questions, colors) {
    const cx = size / 2;
    const cy = size / 2;
    const n = questions.length;
    const rim = Math.max(3, size * 0.012);
    const R = size / 2 - rim / 2 - 1;
    ctx.save();
    if (n === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TAU);
      ctx.fillStyle = EMPTY_FILL;
      ctx.fill();
      ctx.lineWidth = Math.max(2, size * 0.012);
      ctx.strokeStyle = EMPTY_STROKE;
      ctx.setLineDash([Math.max(6, size * 0.028), Math.max(6, size * 0.028)]);
      ctx.stroke();
      ctx.restore();
      return;
    }
    const seg = TAU / n;
    const sliceArc = 2 * (R * 0.5) * Math.sin(seg / 2);
    const separator = Math.max(0.75, Math.min(size * 0.004, sliceArc * 0.16));
    for (let i = 0; i < n; i++) {
      const a0 = -Math.PI / 2 + i * seg;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, a0, a0 + seg);
      ctx.closePath();
      ctx.fillStyle = colors[i].bg;
      ctx.fill();
      if (n > 1) {
        ctx.lineWidth = separator;
        ctx.strokeStyle = 'rgba(255,255,255,0.82)';
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.lineWidth = rim;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    if (n === 1) {
      ctx.fillStyle = colors[0].fg;
      drawFittedLabel(questions[0], cx, cy + R * 0.62, R * 1.32, R * 0.54, {
        minFont: 10,
        maxFont: Math.max(26, Math.min(42, size * 0.06)),
        maxLines: 4,
      });
    } else if (n <= 80) {
      const labelRadius = R * 0.63;
      const availHeight = 2 * labelRadius * Math.sin(seg / 2) * 0.84;
      if (availHeight >= 12) {
        const maxWidth = R * 0.54;
        const maxFont = Math.max(17, Math.min(30, Math.min(size * 0.044, availHeight * 0.62)));
        for (let i = 0; i < n; i++) {
          const mid = -Math.PI / 2 + (i + 0.5) * seg;
          const flipped = Math.cos(mid) < 0;
          const rot = flipped ? mid + Math.PI : mid;
          const x = flipped ? -labelRadius : labelRadius;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(rot);
          ctx.fillStyle = colors[i].fg;
          drawFittedLabel(questions[i], x, 0, maxWidth, availHeight, {
            minFont: 8,
            maxFont,
            maxLines: 3,
          });
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  function buildWheel() {
    const cssSize = Math.max(120, Math.round(els.wheelWrap.getBoundingClientRect().width || 320));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const backing = Math.max(1, Math.round(cssSize * dpr));
    if (els.canvas.width !== backing || els.canvas.height !== backing) {
      els.canvas.width = backing;
      els.canvas.height = backing;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssSize, cssSize);
    state.colors = segmentColors(state.questions.length);
    drawWheel(cssSize, state.questions, state.colors);
  }

  function scheduleBuild() {
    if (state.buildRaf) return;
    state.buildRaf = requestAnimationFrame(() => {
      state.buildRaf = 0;
      buildWheel();
    });
  }

  // ---------- UI ----------
  function setStatus(text) {
    els.status.textContent = text;
  }

  function updateStatus() {
    if (state.phase !== 'idle') return;
    if (state.loading) {
      setStatus('Đang tải gợi ý…');
      return;
    }
    const n = state.questions.length;
    if (n === 0) setStatus('Chưa có câu hỏi — nhập danh sách để quay.');
    else setStatus(`Sẵn sàng — ${n} câu hỏi.`);
  }

  function updateMeta() {
    const q = state.questions;
    const duplicates = q.length - new Set(q).size;
    els.countBadge.textContent = duplicates > 0 ? `${q.length} câu · ${duplicates} trùng` : `${q.length} câu`;
    els.countBadge.title =
      duplicates > 0 ? 'Câu trùng lặp được tính thành nhiều ô trên vòng quay.' : '';
  }

  function syncControls() {
    const locked = state.phase !== 'idle' || state.loading;
    const n = state.questions.length;
    els.textarea.disabled = locked;
    els.shuffleBtn.disabled = locked || n < 2;
    els.clearAllBtn.disabled = locked || n === 0;
    for (const btn of els.suggestBtns) btn.disabled = locked;
    for (const radio of els.durationInputs) radio.disabled = locked;
    els.spinBtn.disabled = locked || n === 0;
    els.wheelWrap.classList.toggle('is-spinning', state.phase === 'spinning');
    els.wheelWrap.classList.toggle('is-empty', n === 0);
    if (locked) els.wheelWrap.setAttribute('aria-busy', 'true');
    else els.wheelWrap.removeAttribute('aria-busy');
  }

  function syncSettingsUI() {
    els.soundToggle.checked = state.sound;
    for (const radio of els.durationInputs) radio.checked = radio.value === state.duration;
  }

  function commitQuestions(next, options = {}) {
    if (state.phase !== 'idle' || state.loading) return false;
    hideToast();
    state.questions = next.slice(0, MAX_QUESTIONS);
    state.resultIndex = -1;
    if (options.syncTextarea) els.textarea.value = state.questions.join('\n');
    els.wheelWrap.classList.remove('is-win');
    buildWheel();
    updateMeta();
    syncControls();
    updateStatus();
    saveData();
    return true;
  }

  function applyTextarea() {
    const raw = els.textarea.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (raw.length > MAX_QUESTIONS) {
      setNotice('input', `Chỉ hỗ trợ tối đa ${MAX_QUESTIONS} câu — đã bỏ bớt ${raw.length - MAX_QUESTIONS} câu.`);
    } else {
      clearNotice('input');
    }
    const next = raw.slice(0, MAX_QUESTIONS);
    if (!arraysEqual(next, state.questions)) commitQuestions(next);
  }

  function flushPendingInput() {
    if (!state.pendingInput) return;
    clearTimeout(state.pendingInput);
    state.pendingInput = 0;
    applyTextarea();
  }

  // ---------- Audio ----------
  function ensureAudio() {
    if (!state.sound) return;
    if (!audio.spin) {
      audio.spin = new Audio('./assets/sounds/spin.mp3');
      audio.spin.loop = true;
      audio.result = new Audio('./assets/sounds/result.mp3');
    }
  }

  function playSafe(el) {
    if (!el) return;
    const promise = el.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch((err) => console.warn('Không phát được âm thanh:', err && err.message ? err.message : err));
    }
  }

  function startSpinSound() {
    if (!state.sound) return;
    ensureAudio();
    if (!audio.spin) return;
    try {
      audio.spin.currentTime = 0;
    } catch (err) {
      console.warn('Không đặt lại được âm thanh quay:', err);
    }
    playSafe(audio.spin);
  }

  function stopSpinSound() {
    if (!audio.spin) return;
    audio.spin.pause();
    try {
      audio.spin.currentTime = 0;
    } catch (err) {
      console.warn('Không đặt lại được âm thanh quay:', err);
    }
  }

  function playResultSound() {
    if (!state.sound) return;
    ensureAudio();
    if (!audio.result) return;
    try {
      audio.result.currentTime = 0;
    } catch (err) {
      console.warn('Không đặt lại được âm thanh kết quả:', err);
    }
    playSafe(audio.result);
  }

  // ---------- Spin ----------
  function prefersReducedMotion() {
    return reducedMotionQuery.matches;
  }

  function spin() {
    if (state.phase !== 'idle' || state.loading) return;
    flushPendingInput();
    const n = state.questions.length;
    if (n === 0) {
      updateStatus();
      els.textarea.focus();
      return;
    }
    hideToast();
    els.wheelWrap.classList.remove('is-win');

    const winner = Math.floor(Math.random() * n);
    const seg = TAU / n;
    const jitter = (Math.random() - 0.5) * seg * 0.56;
    const theta = winner * seg + seg / 2 + jitter;
    const reduced = prefersReducedMotion();
    const [minMs, maxMs] = DURATIONS[state.duration] || DURATIONS[DEFAULT_DURATION];
    const duration = reduced ? 0 : n === 1 ? 700 : Math.round(minMs + Math.random() * (maxMs - minMs));
    const spins = reduced ? 0 : n === 1 ? 1 : 3 + Math.floor(duration / 1500);

    const startRot = state.rotation;
    const startMod = ((startRot % TAU) + TAU) % TAU;
    const targetMod = (((-theta) % TAU) + TAU) % TAU;
    const align = (((targetMod - startMod) % TAU) + TAU) % TAU;
    const delta = spins * TAU + align;
    const targetRot = startRot + delta;

    state.phase = 'spinning';
    state.resultIndex = winner;
    els.hubText.textContent = '…';
    els.spinBtn.setAttribute('aria-label', 'Đang quay vòng quay');
    setStatus('Đang quay…');
    syncControls();
    startSpinSound();

    if (reduced) {
      state.rotation = targetRot % TAU;
      els.wheel.style.transform = `rotate(${state.rotation}rad)`;
      finishSpin(winner, 180);
      return;
    }

    let last = performance.now();
    let elapsed = 0;
    const frame = (now) => {
      const dt = clamp(now - last, 0, 50);
      last = now;
      elapsed += dt;
      const t = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - t, 4);
      state.rotation = startRot + delta * eased;
      els.wheel.style.transform = `rotate(${state.rotation}rad)`;
      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        state.rotation = targetRot % TAU;
        els.wheel.style.transform = `rotate(${state.rotation}rad)`;
        finishSpin(winner, SETTLE_MS);
      }
    };
    requestAnimationFrame(frame);
  }

  function finishSpin(winner, settleMs) {
    state.phase = 'settling';
    stopSpinSound();
    playResultSound();
    const color = state.colors[winner];
    els.wheelWrap.style.setProperty('--win', color ? color.bg : '#5b4bdb');
    els.wheelWrap.classList.add('is-win');
    els.hubText.textContent = '✓';
    syncControls();
    window.setTimeout(() => {
      state.phase = 'idle';
      els.hubText.textContent = 'QUAY';
      els.spinBtn.setAttribute('aria-label', 'Quay vòng quay');
      syncControls();
      openResult(winner);
    }, settleMs);
  }

  function openResult(index) {
    const n = state.questions.length;
    if (index < 0 || index >= n) return;
    state.resultIndex = index;
    const text = state.questions[index];
    els.resultText.textContent = text;
    els.resultText.classList.toggle('is-long', text.length > 80);
    els.resultText.classList.toggle('is-xlong', text.length > 220);
    const color = state.colors[index];
    els.resultDialog.style.setProperty('--win', color ? color.bg : '#5b4bdb');
    setStatus(`Kết quả: ${clip(text, 64)}`);
    if (!els.resultDialog.open) els.resultDialog.showModal();
  }

  // ---------- Confirm dialog ----------
  function askConfirm({ title, message, confirmLabel, danger }) {
    if (els.confirmDialog.open) return Promise.resolve(false);
    return new Promise((resolve) => {
      state.confirmResolve = resolve;
      els.confirmTitle.textContent = title;
      els.confirmText.textContent = message;
      els.confirmOkBtn.textContent = confirmLabel || 'Đồng ý';
      els.confirmOkBtn.classList.toggle('btn--danger', Boolean(danger));
      els.confirmOkBtn.classList.toggle('btn--primary', !danger);
      els.confirmDialog.returnValue = '';
      els.confirmDialog.showModal();
      els.confirmCancelBtn.focus();
    });
  }

  // ---------- Actions ----------
  function shuffleQuestions() {
    if (state.phase !== 'idle' || state.loading) return;
    flushPendingInput();
    if (state.questions.length < 2) return;
    const arr = state.questions.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    if (commitQuestions(arr, { syncTextarea: true })) {
      setStatus(`Đã xáo trộn ${arr.length} câu.`);
    }
  }

  async function clearAllQuestions() {
    if (state.phase !== 'idle' || state.loading) return;
    flushPendingInput();
    const prev = state.questions.slice();
    if (!prev.length) return;
    const ok = await askConfirm({
      title: 'Xoá tất cả câu hỏi?',
      message: `Toàn bộ ${prev.length} câu sẽ bị xoá khỏi vòng quay. Bạn có thể hoàn tác ngay sau đó.`,
      confirmLabel: 'Xoá tất cả',
      danger: true,
    });
    if (!ok || state.phase !== 'idle' || state.loading) return;
    if (!arraysEqual(state.questions, prev)) return;
    if (commitQuestions([], { syncTextarea: true })) {
      showToast(`Đã xoá tất cả ${prev.length} câu`, prev);
    }
  }

  async function loadSuggestion(btn) {
    if (state.phase !== 'idle' || state.loading) return;
    flushPendingInput();
    const file = btn.dataset.file;
    if (!file) return;
    const label = btn.textContent.trim();
    if (state.questions.length > 0) {
      const ok = await askConfirm({
        title: 'Thay danh sách hiện tại?',
        message: `Bộ gợi ý “${label}” sẽ thay thế ${state.questions.length} câu đang có. Bạn có thể hoàn tác ngay sau đó.`,
        confirmLabel: 'Thay thế',
        danger: true,
      });
      if (!ok || state.phase !== 'idle' || state.loading) return;
    }
    const prev = state.questions.slice();
    state.loading = true;
    clearNotice('load');
    btn.textContent = 'Đang tải…';
    btn.setAttribute('aria-busy', 'true');
    setStatus('Đang tải gợi ý…');
    syncControls();

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`./assets/data/${encodeURIComponent(file)}`, {
        signal: controller.signal,
        cache: 'no-cache',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const list = parseLines(text);
      if (list.length === 0) throw new Error('File gợi ý rỗng');
      state.loading = false;
      btn.textContent = label;
      btn.removeAttribute('aria-busy');
      if (commitQuestions(list, { syncTextarea: true })) {
        setStatus(`Đã tải ${list.length} câu từ “${label}”.`);
        showToast(`Đã tải ${list.length} câu gợi ý`, prev);
      }
    } catch (err) {
      console.warn(`Tải gợi ý thất bại (${file}):`, err);
      setNotice('load', 'Không tải được bộ gợi ý. Kiểm tra kết nối hoặc thử lại sau.');
      setStatus('Tải gợi ý thất bại.');
    } finally {
      window.clearTimeout(timeoutId);
      state.loading = false;
      btn.textContent = label;
      btn.removeAttribute('aria-busy');
      syncControls();
    }
  }

  // ---------- Fullscreen / stage-only ----------
  function isExpanded() {
    return document.fullscreenElement === els.stage || document.body.classList.contains('stage-only');
  }

  function updateExpandedUI() {
    const expanded = isExpanded();
    els.fullscreenBtn.setAttribute('aria-pressed', String(expanded));
    els.fullscreenLabel.textContent = expanded ? 'Thoát toàn màn hình' : 'Toàn màn hình';
    els.panel.inert = expanded;
  }

  function setStageOnly(on) {
    document.body.classList.toggle('stage-only', on);
    updateExpandedUI();
    scheduleBuild();
    if (on) els.exitStageBtn.focus({ preventScroll: true });
    else els.fullscreenBtn.focus({ preventScroll: true });
  }

  async function exitExpanded() {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch (err) {
        console.warn('Không thoát được toàn màn hình:', err);
      }
    }
    if (document.body.classList.contains('stage-only')) setStageOnly(false);
  }

  async function toggleExpanded() {
    if (isExpanded()) {
      await exitExpanded();
      return;
    }
    if (document.fullscreenEnabled && typeof els.stage.requestFullscreen === 'function') {
      try {
        await els.stage.requestFullscreen();
        return;
      } catch (err) {
        console.warn('Không vào được toàn màn hình, chuyển sang phủ kín:', err);
      }
    }
    setStageOnly(true);
  }

  // ---------- Events ----------
  els.wheel.addEventListener('click', spin);
  els.spinBtn.addEventListener('click', spin);
  els.shuffleBtn.addEventListener('click', shuffleQuestions);
  els.clearAllBtn.addEventListener('click', clearAllQuestions);

  for (const btn of els.suggestBtns) {
    btn.addEventListener('click', () => loadSuggestion(btn));
  }

  for (const radio of els.durationInputs) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      if (!Object.prototype.hasOwnProperty.call(DURATIONS, radio.value)) return;
      state.duration = radio.value;
      saveData();
    });
  }

  els.soundToggle.addEventListener('change', () => {
    state.sound = els.soundToggle.checked;
    if (!state.sound) {
      stopSpinSound();
      if (audio.result) audio.result.pause();
    } else if (state.phase === 'spinning') {
      ensureAudio();
      playSafe(audio.spin);
    }
    saveData();
  });

  els.textarea.addEventListener('input', () => {
    if (state.phase !== 'idle' || state.loading) return;
    hideToast();
    if (state.pendingInput) clearTimeout(state.pendingInput);
    state.pendingInput = window.setTimeout(() => {
      state.pendingInput = 0;
      applyTextarea();
    }, 140);
  });

  els.textarea.addEventListener('blur', () => {
    if (state.phase !== 'idle' || state.loading) return;
    flushPendingInput();
    const normalized = state.questions.join('\n');
    if (els.textarea.value !== normalized) els.textarea.value = normalized;
    clearNotice('input');
  });

  els.resultDialog.addEventListener('close', () => {
    els.wheelWrap.classList.remove('is-win');
    window.setTimeout(() => {
      if (state.phase !== 'idle') return;
      const target = els.spinBtn.disabled ? els.textarea : els.spinBtn;
      target.focus({ preventScroll: true });
    }, 0);
  });

  els.resultDialog.addEventListener('click', (event) => {
    if (event.target === els.resultDialog) els.resultDialog.close();
  });

  els.spinAgainBtn.addEventListener('click', () => {
    els.resultDialog.close();
    spin();
  });

  els.closeResultBtn.addEventListener('click', () => els.resultDialog.close());

  els.removeQuestionBtn.addEventListener('click', () => {
    const index = state.resultIndex;
    if (state.phase !== 'idle' || index < 0 || index >= state.questions.length) return;
    const prev = state.questions.slice();
    const removed = prev[index];
    const next = prev.slice();
    next.splice(index, 1);
    els.resultDialog.close();
    if (commitQuestions(next, { syncTextarea: true })) {
      showToast(`Đã xoá “${clip(removed, 40)}”`, prev);
    }
  });

  els.confirmOkBtn.addEventListener('click', () => els.confirmDialog.close('ok'));
  els.confirmCancelBtn.addEventListener('click', () => els.confirmDialog.close('cancel'));
  els.confirmDialog.addEventListener('close', () => {
    const resolve = state.confirmResolve;
    state.confirmResolve = null;
    if (resolve) resolve(els.confirmDialog.returnValue === 'ok');
  });

  els.toastUndo.addEventListener('click', () => {
    const snapshot = state.toastUndo;
    hideToast();
    if (!snapshot) return;
    if (commitQuestions(snapshot, { syncTextarea: true })) {
      setStatus(`Đã hoàn tác — ${state.questions.length} câu.`);
    }
  });

  els.fullscreenBtn.addEventListener('click', toggleExpanded);
  els.exitStageBtn.addEventListener('click', exitExpanded);

  document.addEventListener('fullscreenchange', () => {
    updateExpandedUI();
    scheduleBuild();
    if (document.fullscreenElement === els.stage) {
      const target = els.spinBtn.disabled ? els.exitStageBtn : els.spinBtn;
      target.focus({ preventScroll: true });
    } else if (!document.body.classList.contains('stage-only') && state.phase === 'idle') {
      els.fullscreenBtn.focus({ preventScroll: true });
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (document.body.classList.contains('stage-only') && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      setStageOnly(false);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!audio.spin) return;
    if (document.hidden) {
      if (!audio.spin.paused) audio.spin.pause();
    } else if (state.sound && state.phase === 'spinning') {
      playSafe(audio.spin);
    }
  });

  window.addEventListener('pagehide', () => {
    if (state.phase === 'idle' && !state.loading) {
      flushPendingInput();
      saveData();
    }
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    if (state.phase !== 'idle' || state.loading || state.pendingInput) return;
    if (document.activeElement === els.textarea) return;
    let parsed;
    try {
      parsed = JSON.parse(event.newValue);
    } catch (err) {
      console.warn('Bỏ qua dữ liệu đồng bộ không hợp lệ:', err);
      return;
    }
    if (!parsed || typeof parsed !== 'object') return;
    let questionsChanged = false;
    const nextQuestions = sanitizeStoredQuestions(parsed.questions);
    if (nextQuestions && !arraysEqual(nextQuestions, state.questions)) {
      hideToast();
      state.questions = nextQuestions;
      state.resultIndex = -1;
      els.textarea.value = state.questions.join('\n');
      els.wheelWrap.classList.remove('is-win');
      buildWheel();
      updateMeta();
      questionsChanged = true;
    }
    if (typeof parsed.sound === 'boolean' && parsed.sound !== state.sound) {
      state.sound = parsed.sound;
      els.soundToggle.checked = parsed.sound;
      if (!parsed.sound) {
        stopSpinSound();
        if (audio.result) audio.result.pause();
      }
    }
    if (
      typeof parsed.duration === 'string' &&
      Object.prototype.hasOwnProperty.call(DURATIONS, parsed.duration) &&
      parsed.duration !== state.duration
    ) {
      state.duration = parsed.duration;
      for (const radio of els.durationInputs) radio.checked = radio.value === state.duration;
    }
    syncControls();
    if (questionsChanged) {
      if (state.questions.length === 0) setStatus('Chưa có câu hỏi — nhập danh sách để quay.');
      else setStatus(`Đã cập nhật từ thẻ khác — ${state.questions.length} câu.`);
    }
  });

  window.addEventListener('resize', scheduleBuild);

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(scheduleBuild).observe(els.wheelWrap);
  }

  // ---------- Init ----------
  loadState();
  syncSettingsUI();
  els.textarea.value = state.questions.join('\n');
  updateMeta();
  syncControls();
  updateStatus();
  updateExpandedUI();
  buildWheel();
})();
