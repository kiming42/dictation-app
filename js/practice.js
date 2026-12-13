// ==========================================
// 🚀 V30 進階實戰模組：英文中文解釋 + 聽聲串字測驗 + 易錯陷阱字
// ==========================================

// ==========================================
// 1. 🖍️ 易錯陷阱字（紅字重點）
// ==========================================
let currentTrapOriginal = '';
let currentTrapIndices = new Set();

function getSentenceTrapIndices(sentenceText) {
  if (!currentDictation || !currentDictation.trapMap) return [];
  const arr = currentDictation.trapMap[sentenceText];
  return Array.isArray(arr) ? arr : [];
}

function hasTrapForSentence(sentenceText) {
  return getSentenceTrapIndices(sentenceText).length > 0;
}

function renderTextWithTraps(sentenceText) {
  const indices = getSentenceTrapIndices(sentenceText);
  if (indices.length === 0) return escapeXml(sentenceText);
  const trapSet = new Set(indices);
  const chars = Array.from(sentenceText);
  let html = '';
  let inTrap = false;

  chars.forEach((ch, idx) => {
    const isTrap = trapSet.has(idx);
    if (isTrap && !inTrap) {
      html += '<span class="trap-char">';
      inTrap = true;
    } else if (!isTrap && inTrap) {
      html += '</span>';
      inTrap = false;
    }
    html += escapeXml(ch);
  });
  if (inTrap) html += '</span>';
  return html;
}

function openTrapModal(realIdx) {
  if (!currentDictation) return;
  const sentences = getSentences(currentDictation.content);
  const text = sentences[realIdx];
  if (!text) return;

  currentTrapOriginal = text;
  currentTrapIndices = new Set(getSentenceTrapIndices(text));
  renderTrapCharCanvas();
  document.getElementById('trapModal').classList.add('active');
}

function closeTrapModal() {
  document.getElementById('trapModal').classList.remove('active');
}

function renderTrapCharCanvas() {
  const canvas = document.getElementById('trapCharCanvas');
  const preview = document.getElementById('trapPreviewText');
  canvas.innerHTML = '';

  const chars = Array.from(currentTrapOriginal);
  chars.forEach((ch, idx) => {
    if (/\s/.test(ch)) {
      const gap = document.createElement('span');
      gap.className = 'trap-space-gap';
      canvas.appendChild(gap);
      return;
    }
    const btn = document.createElement('button');
    btn.className = 'trap-char-tile' + (currentTrapIndices.has(idx) ? ' selected' : '');
    btn.innerText = ch;
    btn.onclick = () => {
      if (currentTrapIndices.has(idx)) currentTrapIndices.delete(idx);
      else currentTrapIndices.add(idx);
      renderTrapCharCanvas();
    };
    canvas.appendChild(btn);
  });

  // 即時紅字預覽
  let previewHtml = '';
  chars.forEach((ch, idx) => {
    previewHtml += currentTrapIndices.has(idx)
      ? `<span class="trap-char">${escapeXml(ch)}</span>`
      : escapeXml(ch);
  });
  preview.innerHTML = previewHtml || '';
}

function clearCurrentTrapSelection() {
  currentTrapIndices.clear();
  renderTrapCharCanvas();
}

function saveTrapSelection() {
  if (!currentDictation || !currentTrapOriginal) return;
  if (!currentDictation.trapMap) currentDictation.trapMap = {};

  if (currentTrapIndices.size === 0) {
    delete currentDictation.trapMap[currentTrapOriginal];
    showToast('已清除該句陷阱字標記');
  } else {
    currentDictation.trapMap[currentTrapOriginal] = Array.from(currentTrapIndices).sort((a, b) => a - b);
    showToast('🖍️ 已儲存紅字重點標記');
  }
  persistDictations();
  closeTrapModal();
  updateDetailUI();
}

// ==========================================
// 2. 🌐 英文中文解釋（自動翻譯 + 手動編輯 + 睇中文默英文）
// ==========================================
function getSentenceMeaning(sentenceText) {
  if (!currentDictation || !currentDictation.meaningMap) return '';
  return (currentDictation.meaningMap[sentenceText] || '').trim();
}

function hasAnyMeaningForCurrent() {
  if (!currentDictation || !currentDictation.meaningMap) return false;
  const sentences = getSentences(currentDictation.content);
  return sentences.some(s => Boolean((currentDictation.meaningMap[s] || '').trim()));
}

function openMeaningModal() {
  if (!currentDictation) return;
  const sentences = getSentences(currentDictation.content);
  const container = document.getElementById('meaningListContainer');
  container.innerHTML = '';

  sentences.forEach((sText, idx) => {
    const val = getSentenceMeaning(sText);
    container.innerHTML += `
      <div class="meaning-edit-row">
        <div class="meaning-edit-en"><span class="meaning-idx">${idx + 1}.</span> ${escapeXml(sText)}</div>
        <input type="text" class="meaning-edit-input" data-idx="${idx}" value="${escapeXml(val)}" placeholder="輸入中文解釋（例如：n. 鄰居）">
      </div>`;
  });

  document.getElementById('meaningAutoStatus').innerText = '';
  document.getElementById('meaningModal').classList.add('active');
}

function closeMeaningModal() {
  document.getElementById('meaningModal').classList.remove('active');
}

function saveAllMeanings(switchToMeaningMode = false) {
  if (!currentDictation) return;
  const sentences = getSentences(currentDictation.content);
  if (!currentDictation.meaningMap) currentDictation.meaningMap = {};

  document.querySelectorAll('#meaningListContainer .meaning-edit-input').forEach(input => {
    const idx = parseInt(input.getAttribute('data-idx'));
    const orig = sentences[idx];
    if (!orig) return;
    const val = input.value.trim();
    if (val) currentDictation.meaningMap[orig] = val;
    else delete currentDictation.meaningMap[orig];
  });

  persistDictations();
  closeMeaningModal();

  if (switchToMeaningMode) {
    if (!hasAnyMeaningForCurrent()) {
      showToast('⚠️ 請先輸入或自動翻譯中文解釋');
    } else {
      textDisplayMode = 'meaning';
      showToast('🇭🇰 已切換至「睇中文默英文」模式');
    }
  } else {
    showToast('✅ 已儲存中文解釋');
  }
  updateDetailUI();
}

async function translateSingleFree(text) {
  // 免費通道 1：Google Translate 公開端點（繁體中文）
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      const translated = (data?.[0] || []).map(part => part?.[0] || '').join('').trim();
      if (translated) return translated;
    }
  } catch (e) {}

  // 免費通道 2：MyMemory 備援
  try {
    const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|zh-TW`);
    if (res.ok) {
      const data = await res.json();
      const t = data?.responseData?.translatedText?.trim();
      if (t && !t.includes('MYMEMORY WARNING')) return t;
    }
  } catch (e) {}

  return '';
}

async function autoTranslateAllMeanings() {
  if (!currentDictation) return;
  const sentences = getSentences(currentDictation.content);
  const inputs = Array.from(document.querySelectorAll('#meaningListContainer .meaning-edit-input'));
  const missing = [];

  inputs.forEach(inp => {
    const idx = parseInt(inp.getAttribute('data-idx'));
    if (!inp.value.trim() && sentences[idx]) {
      missing.push({ idx, text: sentences[idx], input: inp });
    }
  });

  if (missing.length === 0) {
    showToast('全部項目已經有中文解釋啦！');
    return;
  }

  const btn = document.getElementById('btnAutoTranslateAll');
  const statusEl = document.getElementById('meaningAutoStatus');
  btn.disabled = true;

  const geminiKey = (typeof getActiveGeminiKey === 'function') ? getActiveGeminiKey() : '';
  let geminiSuccess = false;

  // 優先使用 Gemini AI 一次過精準翻譯（香港繁體＋簡短詞性）
  if (geminiKey) {
    statusEl.innerText = `✨ 正在用 Gemini AI 為 ${missing.length} 項產生香港繁體中文解釋...`;
    try {
      const payloadList = missing.map((m, i) => `${i}: ${m.text}`).join('\n');
      const prompt = `你是香港小學英文老師。請為以下英文詞語或句子提供簡潔、準確、符合香港小學課本用字的【繁體中文解釋】：
- 單詞或短語請附簡短詞性（如：n. 鄰居、v. 保護、adj. 勇敢的）。
- 完整句子請直接給出自然繁體中文翻譯。
- 嚴格只回傳 JSON 陣列（長度必須為 ${missing.length}，順序對應），不要任何 Markdown 或多餘說明。
清單：
${payloadList}`;

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1 }
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const raw = (json?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '')
        .replace(/^```json?\s*|\s*```$/g, '').trim();
      const arr = JSON.parse(raw);

      if (Array.isArray(arr) && arr.length === missing.length) {
        missing.forEach((m, i) => {
          if (arr[i]) m.input.value = String(arr[i]).trim();
        });
        geminiSuccess = true;
        statusEl.innerText = `✨ Gemini AI 已完成 ${missing.length} 項解釋！你可微調後按「儲存」。`;
      }
    } catch (err) {
      console.warn('Gemini 翻譯失敗，改用免費通道:', err);
    }
  }

  // 免費翻譯備援
  if (!geminiSuccess) {
    let done = 0;
    for (const item of missing) {
      statusEl.innerText = `🌐 正在翻譯 (${done + 1}/${missing.length})...`;
      const translated = await translateSingleFree(item.text);
      if (translated) item.input.value = translated;
      done++;
    }
    statusEl.innerText = `🌐 已自動補上 ${done} 項中文解釋，建議按學校課本微調後按「儲存」。`;
  }

  btn.disabled = false;
}

// 睇中文默英文模式下：短暫偷睇 2 秒英文答案
function peekMeaningModeEnglish(activePos, realIdx) {
  if (!currentDictation || textDisplayMode !== 'meaning') return;
  const sentences = getSentences(currentDictation.content);
  const fullText = sentences[realIdx];
  const el = document.getElementById(`meaning-en-slot-${activePos}`);
  if (!el || !fullText) return;

  if (peekTimers.has(activePos)) clearTimeout(peekTimers.get(activePos));
  el.innerHTML = renderTextWithTraps(fullText);
  el.classList.add('peeking');

  const timer = setTimeout(() => {
    peekTimers.delete(activePos);
    const curEl = document.getElementById(`meaning-en-slot-${activePos}`);
    if (curEl && textDisplayMode === 'meaning') {
      curEl.innerText = '點擊 👁 偷睇英文 (2秒)';
      curEl.classList.remove('peeking');
    }
  }, 2000);
  peekTimers.set(activePos, timer);
}

// 自動掛鉤 Phonics 視窗，頂部同步顯示該生字的中文解釋
function updatePhonicsMeaningDisplay() {
  const el = document.getElementById('phonicsMeaningText');
  if (!el || !currentDictation || !activePhonicsWord) return;
  const sentences = getSentences(currentDictation.content);
  const matchedSentence = sentences.find(s => s.trim().toLowerCase() === activePhonicsWord.toLowerCase());
  const meaning = matchedSentence ? getSentenceMeaning(matchedSentence) : '';
  el.innerText = meaning;
  el.style.display = meaning ? 'block' : 'none';
}

window.addEventListener('DOMContentLoaded', () => {
  if (typeof window.renderPhonicsBody === 'function') {
    const _origRenderPhonics = window.renderPhonicsBody;
    window.renderPhonicsBody = function () {
      _origRenderPhonics();
      updatePhonicsMeaningDisplay();
    };
  }
});

// ==========================================
// 3. ⌨️ 英文「聽聲打字串字」互動測驗
// ==========================================
let spellQueueIndices = [];
let spellCurPos = 0;
let spellCorrectCount = 0;
let spellWrongIndices = [];
let spellCheckedCurrent = false;
let spellShowMeaningHint = false;
let spellShowLenHint = false;

function openSpellingTest(customIndices = null) {
  if (!currentDictation) return;
  const indices = Array.isArray(customIndices) && customIndices.length > 0
    ? [...customIndices]
    : [...activeSentenceIndices];

  if (indices.length === 0) {
    showToast('目前沒有可測驗的項目');
    return;
  }

  if (isPlayingAuto) togglePlayPause();
  stopAudio();
  if (isGradingMode) isGradingMode = false;
  if (isPronounceEditMode) isPronounceEditMode = false;
  if (isTrapEditMode) isTrapEditMode = false;

  spellQueueIndices = indices;
  spellCurPos = 0;
  spellCorrectCount = 0;
  spellWrongIndices = [];
  spellCheckedCurrent = false;
  spellShowMeaningHint = (textDisplayMode === 'meaning');
  spellShowLenHint = false;

  document.getElementById('spellQuizBox').style.display = 'flex';
  document.getElementById('spellSummaryBox').style.display = 'none';
  document.getElementById('spellingTestOverlay').classList.add('active');

  loadSpellingQuestion();
}

function closeSpellingTest() {
  stopAudio();
  document.getElementById('spellingTestOverlay').classList.remove('active');
  updateDetailUI();
}

function getCurrentSpellTarget() {
  const sentences = getSentences(currentDictation.content);
  const realIdx = spellQueueIndices[spellCurPos];
  return { realIdx, text: sentences[realIdx] || '' };
}

function loadSpellingQuestion() {
  const { text } = getCurrentSpellTarget();
  const total = spellQueueIndices.length;
  spellCheckedCurrent = false;
  spellShowLenHint = false;

  document.getElementById('spellTitle').innerText = currentDictation.title;
  document.getElementById('spellProgressSub').innerText = `第 ${spellCurPos + 1} / ${total} 題`;
  document.getElementById('spellScoreBadge').innerText = `答對 ${spellCorrectCount}`;
  document.getElementById('spellProgressFill').style.width = `${Math.round(((spellCurPos) / total) * 100)}%`;

  const input = document.getElementById('spellingInput');
  input.value = '';
  input.disabled = false;
  input.classList.remove('input-correct', 'input-wrong');

  document.getElementById('spellFeedbackBox').style.display = 'none';
  document.getElementById('btnSpellCheck').style.display = 'inline-flex';
  document.getElementById('btnSpellRetry').style.display = 'none';
  document.getElementById('btnSpellNext').style.display = 'none';

  renderSpellHints(text);
  setTimeout(() => input.focus(), 120);
  playSpellingAudio(false);
}

function renderSpellHints(targetText) {
  const meaning = getSentenceMeaning(targetText);
  const meaningBox = document.getElementById('spellMeaningBox');
  const lenBox = document.getElementById('spellLenHint');

  if (spellShowMeaningHint && meaning) {
    meaningBox.innerText = `中文意思：${meaning}`;
    meaningBox.style.display = 'block';
  } else {
    meaningBox.style.display = 'none';
  }

  if (spellShowLenHint) {
    const mask = targetText.replace(/[A-Za-z]/g, '_ ').trim();
    lenBox.innerText = `字數提示：${mask}（${targetText.replace(/\s+/g, '').length} 字母）`;
    lenBox.style.display = 'block';
  } else {
    lenBox.style.display = 'none';
  }
}

function toggleSpellMeaningHint() {
  const { text } = getCurrentSpellTarget();
  if (!getSentenceMeaning(text)) {
    showToast('這一句暫未設定中文解釋');
    return;
  }
  spellShowMeaningHint = !spellShowMeaningHint;
  renderSpellHints(text);
}

function toggleSpellLenHint() {
  const { text } = getCurrentSpellTarget();
  spellShowLenHint = !spellShowLenHint;
  renderSpellHints(text);
}

function playSpellingAudio(isSlow = false) {
  const { text } = getCurrentSpellTarget();
  if (!text) return;
  const spoken = (typeof getSpokenText === 'function') ? getSpokenText(text) : text;
  const accent = (typeof getPreferredEnglishAccent === 'function') ? getPreferredEnglishAccent() : 'en-US';
  const speed = isSlow ? '0.68' : (document.getElementById('setupSpeed')?.value || '0.85');

  if (isSlow) {
    const wordsSsml = spoken.split(/\s+/).map(w => {
      let c = w.trim();
      if (c.toLowerCase() === 'a') c = 'A';
      if (c.toLowerCase() === 'an') c = 'An';
      if (c.toLowerCase() === 'the') c = 'The';
      return escapeXml(c);
    }).join('<break time="400ms"/>');
    playCustomSsml(`<prosody rate="0.7">${wordsSsml}</prosody>`, `spell_slow|${spoken}`, spoken, accent);
  } else {
    playCustomSsml(`<prosody rate="${speed}">${escapeXml(spoken)}</prosody>`, `spell_norm|${speed}|${spoken}`, spoken, accent);
  }
}

function normalizeSpellingCompare(str) {
  return str
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

// 逐字母 Levenshtein 對齊比對，產生紅／綠／橙視覺化批改
function buildLetterDiffHtml(userRaw, targetRaw) {
  const uChars = Array.from(userRaw);
  const tChars = Array.from(targetRaw);
  const m = uChars.length;
  const n = tChars.length;

  const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const same = uChars[i - 1].toLowerCase() === tChars[j - 1].toLowerCase();
      dp[i][j] = same
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
    }
  }

  const ops = [];
  let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && uChars[i - 1].toLowerCase() === tChars[j - 1].toLowerCase()) {
      ops.push({ type: 'ok', ch: tChars[j - 1] });
      i--; j--;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      ops.push({ type: 'sub', wrong: uChars[i - 1], right: tChars[j - 1] });
      i--; j--;
    } else if (j > 0 && dp[i][j] === dp[i][j - 1] + 1) {
      ops.push({ type: 'miss', right: tChars[j - 1] });
      j--;
    } else {
      ops.push({ type: 'extra', wrong: uChars[i - 1] });
      i--;
    }
  }
  ops.reverse();

  return ops.map(op => {
    if (op.type === 'ok') return `<span class="diff-ok">${escapeXml(op.ch)}</span>`;
    if (op.type === 'sub') return `<span class="diff-wrong">${escapeXml(op.wrong)}</span><span class="diff-miss">${escapeXml(op.right)}</span>`;
    if (op.type === 'miss') return `<span class="diff-miss">${escapeXml(op.right)}</span>`;
    return `<span class="diff-wrong">${escapeXml(op.wrong)}</span>`;
  }).join('');
}

function submitSpellingAnswer() {
  if (spellCheckedCurrent) {
    nextSpellingQuestion();
    return;
  }

  const input = document.getElementById('spellingInput');
  const userText = normalizeSpellingCompare(input.value);
  if (!userText) {
    showToast('請先輸入英文串字');
    input.focus();
    return;
  }

  const { realIdx, text: rawTarget } = getCurrentSpellTarget();
  const targetText = normalizeSpellingCompare(rawTarget);
  const isCorrect = (userText.toLowerCase() === targetText.toLowerCase());

  spellCheckedCurrent = true;
  input.disabled = true;

  const fbBox = document.getElementById('spellFeedbackBox');
  fbBox.style.display = 'block';

  const meaning = getSentenceMeaning(rawTarget);
  const meaningLine = meaning ? `<div class="spell-fb-meaning">${escapeXml(meaning)}</div>` : '';

  if (isCorrect) {
    if (!spellWrongIndices.includes(realIdx)) spellCorrectCount++;
    input.classList.add('input-correct');
    fbBox.className = 'spell-feedback-box ok';
    fbBox.innerHTML = `
      <div class="spell-fb-title">✅ 完全正確！</div>
      <div class="spell-fb-answer">${renderTextWithTraps(rawTarget)}</div>
      ${meaningLine}
    `;
    document.getElementById('btnSpellRetry').style.display = 'none';
  } else {
    if (!spellWrongIndices.includes(realIdx)) spellWrongIndices.push(realIdx);
    input.classList.add('input-wrong');
    fbBox.className = 'spell-feedback-box wrong';
    const diffHtml = buildLetterDiffHtml(userText, targetText);
    fbBox.innerHTML = `
      <div class="spell-fb-title">❌ 差少少！紅字係錯位，橙框係漏字／正確字母：</div>
      <div class="spell-diff-line">${diffHtml}</div>
      <div class="spell-fb-correct-row">正確拼寫：<strong>${renderTextWithTraps(rawTarget)}</strong></div>
      ${meaningLine}
    `;
    document.getElementById('btnSpellRetry').style.display = 'inline-flex';
  }

  document.getElementById('spellScoreBadge').innerText = `答對 ${spellCorrectCount}`;
  document.getElementById('btnSpellCheck').style.display = 'none';
  const nextBtn = document.getElementById('btnSpellNext');
  nextBtn.style.display = 'inline-flex';
  nextBtn.innerText = (spellCurPos >= spellQueueIndices.length - 1) ? '🎉 查看成績' : '⏭ 下一題';
}

function retryCurrentSpelling() {
  spellCheckedCurrent = false;
  const input = document.getElementById('spellingInput');
  input.disabled = false;
  input.value = '';
  input.classList.remove('input-correct', 'input-wrong');
  document.getElementById('spellFeedbackBox').style.display = 'none';
  document.getElementById('btnSpellCheck').style.display = 'inline-flex';
  document.getElementById('btnSpellRetry').style.display = 'none';
  document.getElementById('btnSpellNext').style.display = 'none';
  input.focus();
  playSpellingAudio(false);
}

function nextSpellingQuestion() {
  if (spellCurPos < spellQueueIndices.length - 1) {
    spellCurPos++;
    loadSpellingQuestion();
  } else {
    finishSpellingTest();
  }
}

function finishSpellingTest() {
  stopAudio();
  const total = spellQueueIndices.length;
  const sentences = getSentences(currentDictation.content);

  // 更新錯題本與最近得分
  const mistakeSet = new Set(currentDictation.mistakes || []);
  const wrongSet = new Set(spellWrongIndices);
  spellQueueIndices.forEach(idx => {
    const txt = sentences[idx];
    if (!txt) return;
    if (wrongSet.has(idx)) mistakeSet.add(txt);
    else mistakeSet.delete(txt);
  });

  currentDictation.mistakes = Array.from(mistakeSet);
  currentDictation.lastScore = {
    correct: spellCorrectCount,
    total,
    date: getLocalDateStr()
  };
  persistDictations();
  renderList();

  document.getElementById('spellProgressFill').style.width = '100%';
  document.getElementById('spellQuizBox').style.display = 'none';
  document.getElementById('spellSummaryBox').style.display = 'block';

  const pct = Math.round((spellCorrectCount / total) * 100);
  document.getElementById('spellSummaryScore').innerText = `${spellCorrectCount} / ${total}（${pct}%）`;

  const wrongListEl = document.getElementById('spellWrongList');
  const retryWrongBtn = document.getElementById('btnSpellRetryWrong');

  if (spellWrongIndices.length === 0) {
    wrongListEl.innerHTML = '<div style="color:var(--success); font-weight:700; padding:12px 0;">🏆 100% 全部串啱，零錯字！</div>';
    retryWrongBtn.style.display = 'none';
  } else {
    wrongListEl.innerHTML = spellWrongIndices.map(idx => {
      const txt = sentences[idx];
      const m = getSentenceMeaning(txt);
      return `<div class="spell-wrong-chip"><strong>${escapeXml(txt)}</strong>${m ? ` <span>· ${escapeXml(m)}</span>` : ''}</div>`;
    }).join('');
    retryWrongBtn.style.display = 'inline-flex';
    retryWrongBtn.innerText = `🎯 只重測錯字 (${spellWrongIndices.length})`;
  }

  if (typeof recordStudyCheckIn === 'function') recordStudyCheckIn(total);
  if (typeof launchConfettiAnimation === 'function') launchConfettiAnimation();
}

function retryWrongSpellingItems() {
  if (spellWrongIndices.length > 0) {
    openSpellingTest([...spellWrongIndices]);
  }
}

document.addEventListener('keydown', (e) => {
  const overlay = document.getElementById('spellingTestOverlay');
  if (!overlay || !overlay.classList.contains('active')) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    submitSpellingAnswer();
  }
});
