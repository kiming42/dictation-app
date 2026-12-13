// ==========================================
// ✍️ 溫習記字神器 + 打卡慶祝模組 (V27)
// ==========================================
const STUDY_STATS_STORAGE_KEY = 'dictation_study_stats_v27';

// ---------- 1. 漸進式「半遮蓋」提示模式 ----------
let hintMaskSeed = Date.now();
const peekTimers = new Map();

function resetHintMaskSeed() {
  hintMaskSeed = Math.floor(Math.random() * 100000) + 1;
  clearAllPeekTimers();
}

function clearAllPeekTimers() {
  for (const timer of peekTimers.values()) clearTimeout(timer);
  peekTimers.clear();
}

function seededRand(seed) {
  let x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

function buildHintMaskedHtml(text, seedOffset = 0) {
  const hasCjk = /[\u4e00-\u9fff]/.test(text);
  if (hasCjk) {
    const chars = Array.from(text);
    const cjkIndices = [];
    chars.forEach((c, idx) => {
      if (/[\u4e00-\u9fff]/.test(c)) cjkIndices.push(idx);
    });
    if (cjkIndices.length === 0) return escapeXml(text);

    // 決定性隨機遮住約一半中文字（至少 1 字），同一次練習期間位置保持穩定
    const shuffled = [...cjkIndices];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const r = seededRand(hintMaskSeed + seedOffset * 97 + i * 31);
      const j = Math.floor(r * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const hideCount = cjkIndices.length === 1 ? 1 : Math.ceil(cjkIndices.length / 2);
    const hiddenSet = new Set(shuffled.slice(0, hideCount));

    return chars.map((ch, idx) => {
      if (hiddenSet.has(idx)) return '<span class="hint-blank">＿</span>';
      return escapeXml(ch);
    }).join('');
  }

  // 英文模式：保留首尾字母，中間換成底線（例：e _ _ _ _ _ _ t）
  return text.replace(/[A-Za-z]+/g, (word) => {
    if (word.length <= 1) return '<span class="hint-blank">_</span>';
    if (word.length === 2) return `${escapeXml(word[0])}<span class="hint-blank">_</span>`;
    const blanks = Array(word.length - 2).fill('_').join(' ');
    return `${escapeXml(word[0])}<span class="hint-blank">${blanks}</span>${escapeXml(word[word.length - 1])}`;
  });
}

function peekSentenceHint(activePos, realIdx) {
  if (!currentDictation || textDisplayMode !== 'hint') return;
  const sentences = getSentences(currentDictation.content);
  const fullText = sentences[realIdx];
  const textEl = document.getElementById(`sentence-text-${activePos}`);
  if (!textEl || !fullText) return;

  if (peekTimers.has(activePos)) clearTimeout(peekTimers.get(activePos));

  // 短暫顯示 2 秒完整答案，之後自動恢復半遮蓋
  textEl.innerHTML = escapeXml(fullText);
  const timer = setTimeout(() => {
    peekTimers.delete(activePos);
    const el = document.getElementById(`sentence-text-${activePos}`);
    if (el && textDisplayMode === 'hint') {
      el.innerHTML = buildHintMaskedHtml(fullText, realIdx);
    }
  }, 2000);
  peekTimers.set(activePos, timer);
}

// ---------- 2. ✍️ 筆順動畫＋螢幕描紅 (Hanzi Writer) ----------
let hanziWriterInstance = null;
let strokeCharsList = [];
let activeStrokeChar = '';
let strokeOutlineVisible = true;

function extractCjkChars(text) {
  const seen = new Set();
  const list = [];
  for (const ch of Array.from(text || '')) {
    if (/[\u4e00-\u9fff]/.test(ch) && !seen.has(ch)) {
      seen.add(ch);
      list.push(ch);
    }
  }
  return list;
}

function openStrokeModal(sentenceText) {
  const chars = extractCjkChars(sentenceText);
  if (chars.length === 0) {
    showToast('這一句沒有可查詢筆順的中文字');
    return;
  }
  if (typeof HanziWriter === 'undefined') {
    showToast('⚠️ 筆順引擎載入中，請確認網路連線後重試');
    return;
  }

  strokeCharsList = chars;
  strokeOutlineVisible = true;
  updateOutlineBtnText();
  document.getElementById('strokeModal').classList.add('active');
  renderStrokeCharTabs(chars[0]);
  loadHanziCharacter(chars[0]);
}

function closeStrokeModal() {
  document.getElementById('strokeModal').classList.remove('active');
  hanziWriterInstance = null;
  document.getElementById('hanziWriterTarget').innerHTML = '';
}

function renderStrokeCharTabs(selectedChar) {
  const container = document.getElementById('strokeCharTabs');
  container.innerHTML = '';
  strokeCharsList.forEach((ch) => {
    const btn = document.createElement('button');
    btn.className = 'stroke-char-tab' + (ch === selectedChar ? ' active' : '');
    btn.innerText = ch;
    btn.onclick = () => {
      renderStrokeCharTabs(ch);
      loadHanziCharacter(ch);
    };
    container.appendChild(btn);
  });
}

function loadHanziCharacter(char) {
  activeStrokeChar = char;
  const target = document.getElementById('hanziWriterTarget');
  const feedback = document.getElementById('strokeFeedback');
  target.innerHTML = '';
  feedback.innerText = `正在載入「${char}」筆順資料...`;

  try {
    hanziWriterInstance = HanziWriter.create('hanziWriterTarget', char, {
      width: 240,
      height: 240,
      padding: 12,
      showOutline: strokeOutlineVisible,
      strokeAnimationSpeed: 1.0,
      delayBetweenStrokes: 260,
      strokeColor: '#1C1C1E',
      radicalColor: '#007AFF',
      outlineColor: '#D8DEE9',
      drawingColor: '#007AFF',
      drawingWidth: 18,
      showHintAfterMisses: 2,
      highlightOnComplete: true,
      onLoadCharDataSuccess: () => {
        feedback.innerText = `已載入「${char}」· 可播放筆順或點「螢幕描紅」練寫`;
        hanziWriterInstance.animateCharacter();
      },
      onLoadCharDataError: () => {
        feedback.innerText = `⚠️ 暫時找不到「${char}」的筆順資料（或離線中）`;
      }
    });
  } catch (err) {
    feedback.innerText = `⚠️ 無法顯示「${char}」筆順`;
  }
}

function animateStrokeChar() {
  if (!hanziWriterInstance) return;
  document.getElementById('strokeFeedback').innerText = `▶️ 正在示範「${activeStrokeChar}」標準筆順...`;
  hanziWriterInstance.animateCharacter({
    onComplete: () => {
      document.getElementById('strokeFeedback').innerText = `示範完畢 · 試試撳「✍️ 螢幕描紅」自己寫一次！`;
    }
  });
}

function startStrokeQuiz() {
  if (!hanziWriterInstance) return;
  document.getElementById('strokeFeedback').innerText = `✍️ 請直接在米字格內跟筆順寫出「${activeStrokeChar}」`;
  hanziWriterInstance.quiz({
    onMistake: (strokeData) => {
      document.getElementById('strokeFeedback').innerText = `第 ${strokeData.strokeNum + 1} 筆有少少偏咗，再試一次（連錯 2 次會提示）`;
    },
    onCorrectStroke: (strokeData) => {
      document.getElementById('strokeFeedback').innerText = `👍 第 ${strokeData.strokeNum + 1} 筆寫得好準！剩餘 ${strokeData.strokesRemaining} 筆`;
    },
    onComplete: (summaryData) => {
      const msg = summaryData.totalMistakes === 0
        ? `🎉 完美！一次過寫啱「${activeStrokeChar}」！`
        : `🎉 完成「${activeStrokeChar}」！（共提示 ${summaryData.totalMistakes} 次）`;
      document.getElementById('strokeFeedback').innerText = msg;
      showToast(msg);
    }
  });
}

function toggleStrokeOutline() {
  strokeOutlineVisible = !strokeOutlineVisible;
  updateOutlineBtnText();
  if (hanziWriterInstance) {
    if (strokeOutlineVisible) hanziWriterInstance.showOutline();
    else hanziWriterInstance.hideOutline();
  }
}

function updateOutlineBtnText() {
  const btn = document.getElementById('btnToggleOutline');
  if (btn) btn.innerText = strokeOutlineVisible ? '👁 隱藏底字（盲寫）' : '👁 顯示底字描寫';
}

// ---------- 3. 🗣️ 多音字發音修正 ----------
let currentPronounceOriginal = '';

function getSpokenText(originalText) {
  if (!currentDictation || !currentDictation.pronunciationMap) return originalText;
  const custom = currentDictation.pronunciationMap[originalText];
  return (custom && custom.trim()) ? custom.trim() : originalText;
}

function openPronounceModal(realIdx) {
  if (!currentDictation) return;
  const sentences = getSentences(currentDictation.content);
  const orig = sentences[realIdx];
  if (!orig) return;

  currentPronounceOriginal = orig;
  const existing = currentDictation.pronunciationMap?.[orig] || '';
  document.getElementById('pronounceOriginalText').innerText = orig;
  document.getElementById('pronounceReplacementInput').value = existing;
  document.getElementById('pronounceModal').classList.add('active');
}

function closePronounceModal() {
  document.getElementById('pronounceModal').classList.remove('active');
}

function clearPronounceOverrideInput() {
  document.getElementById('pronounceReplacementInput').value = '';
  showToast('已清空替代字，按儲存即可還原');
}

function testPronounceOverride() {
  const val = document.getElementById('pronounceReplacementInput').value.trim() || currentPronounceOriginal;
  if (!val) return;
  if (typeof previewSpokenText === 'function') {
    previewSpokenText(val);
  }
}

function savePronounceOverride() {
  if (!currentDictation || !currentPronounceOriginal) return;
  const replacement = document.getElementById('pronounceReplacementInput').value.trim();

  if (!currentDictation.pronunciationMap) currentDictation.pronunciationMap = {};
  if (!replacement || replacement === currentPronounceOriginal) {
    delete currentDictation.pronunciationMap[currentPronounceOriginal];
    showToast('已還原使用原字朗讀');
  } else {
    currentDictation.pronunciationMap[currentPronounceOriginal] = replacement;
    showToast('✅ 已儲存多音字發音修正');
  }

  persistDictations();
  closePronounceModal();
  updateDetailUI();
}

// ---------- 4. 🎉 溫習打卡＋彩帶慶祝動畫 ----------
function getLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getStudyStats() {
  const defaults = { streak: 0, lastStudyDate: '', totalSessions: 0, totalWords: 0, historyDates: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(STUDY_STATS_STORAGE_KEY));
    return saved ? { ...defaults, ...saved } : defaults;
  } catch (e) {
    return defaults;
  }
}

function getEffectiveStreak(stats) {
  if (!stats.lastStudyDate) return 0;
  const today = getLocalDateStr();
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yesterday = getLocalDateStr(yestDate);
  if (stats.lastStudyDate === today || stats.lastStudyDate === yesterday) {
    return stats.streak || 0;
  }
  return 0;
}

function renderStreakBanner() {
  const stats = getStudyStats();
  const today = getLocalDateStr();
  const checkedToday = (stats.lastStudyDate === today);
  const activeStreak = getEffectiveStreak(stats);

  const countEl = document.getElementById('streakCountText');
  const subEl = document.getElementById('streakSubText');
  const badgeEl = document.getElementById('streakTodayBadge');
  const dotsRow = document.getElementById('streakDotsRow');
  if (!countEl || !dotsRow) return;

  countEl.innerText = activeStreak > 0 ? `連續溫習 ${activeStreak} 天` : '準備開始今日默書';
  subEl.innerText = stats.totalSessions > 0
    ? `累計完成 ${stats.totalSessions} 次默書 · 共 ${stats.totalWords} 項`
    : '完成一次默書即可自動打卡記錄';

  badgeEl.innerText = checkedToday ? '✓ 今日已打卡' : '今日未打卡';
  badgeEl.classList.toggle('done', checkedToday);

  const historySet = new Set(stats.historyDates || []);
  const weekdayNames = ['日', '一', '二', '三', '四', '五', '六'];
  dotsRow.innerHTML = '';

  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - offset);
    const ds = getLocalDateStr(dt);
    const isChecked = historySet.has(ds);
    const isToday = (offset === 0);
    dotsRow.innerHTML += `
      <div class="streak-day-cell">
        <div class="streak-day-dot ${isChecked ? 'checked' : ''} ${isToday ? 'today' : ''}">${isChecked ? '✓' : ''}</div>
        <span>${isToday ? '今' : weekdayNames[dt.getDay()]}</span>
      </div>`;
  }
}

function recordStudyCheckIn(wordCount) {
  const stats = getStudyStats();
  const today = getLocalDateStr();
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yesterday = getLocalDateStr(yestDate);

  if (stats.lastStudyDate !== today) {
    stats.streak = (stats.lastStudyDate === yesterday) ? (stats.streak + 1) : 1;
    stats.lastStudyDate = today;
  }

  const dates = new Set(stats.historyDates || []);
  dates.add(today);
  stats.historyDates = Array.from(dates).sort().slice(-30);
  stats.totalSessions = (stats.totalSessions || 0) + 1;
  stats.totalWords = (stats.totalWords || 0) + (wordCount || 0);

  localStorage.setItem(STUDY_STATS_STORAGE_KEY, JSON.stringify(stats));
  renderStreakBanner();
  return stats;
}

function triggerDictationCelebration({ wordCount = 0, source = 'auto', score = null }) {
  const stats = recordStudyCheckIn(wordCount);

  document.getElementById('celebWordsCount').innerText = `${wordCount} 項`;
  document.getElementById('celebStreakCount').innerText = `第 ${stats.streak} 天`;
  document.getElementById('celebSubtitle').innerText =
    source === 'grading'
      ? '批改完成兼打卡成功，錯字都幫你記好啦！'
      : '今日默書打卡成功，表現好叻！';

  const scoreBox = document.getElementById('celebScoreBox');
  if (score && score.total > 0) {
    const pct = Math.round((score.correct / score.total) * 100);
    scoreBox.style.display = 'block';
    document.getElementById('celebScoreVal').innerText = `${pct}%`;
  } else {
    scoreBox.style.display = 'none';
  }

  document.getElementById('celebGradeBtn').style.display = (source === 'grading') ? 'none' : 'inline-flex';
  document.getElementById('celebrationModal').classList.add('active');
  launchConfettiAnimation();
}

function closeCelebrationModal() {
  document.getElementById('celebrationModal').classList.remove('active');
}

function celebrationGoToGrading() {
  closeCelebrationModal();
  if (typeof toggleGradingMode === 'function') toggleGradingMode();
}

// 輕量原生 Canvas 彩帶動畫（60fps、零外掛依賴）
function launchConfettiAnimation() {
  const canvas = document.getElementById('celebrationCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  ctx.scale(dpr, dpr);
  canvas.style.display = 'block';

  const colors = ['#007AFF', '#34C759', '#FF9F0A', '#FF3B30', '#AF52DE', '#5AC8FA'];
  const pieces = Array.from({ length: 85 }, () => ({
    x: Math.random() * window.innerWidth,
    y: -20 - Math.random() * 140,
    w: 7 + Math.random() * 6,
    h: 5 + Math.random() * 5,
    vx: (Math.random() - 0.5) * 4,
    vy: 2.5 + Math.random() * 4.5,
    rot: Math.random() * 360,
    vRot: (Math.random() - 0.5) * 12,
    color: colors[Math.floor(Math.random() * colors.length)]
  }));

  const startTime = performance.now();
  function frame(now) {
    const elapsed = now - startTime;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    const alpha = elapsed > 2000 ? Math.max(0, 1 - (elapsed - 2000) / 800) : 1;
    ctx.globalAlpha = alpha;

    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.05;
      p.rot += p.vRot;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rot * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }

    if (elapsed < 2800) {
      requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      canvas.style.display = 'none';
    }
  }
  requestAnimationFrame(frame);
}
