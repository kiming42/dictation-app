// ==========================================
// 💡 英文記字攻略卡 + *word* 重點標記 + 廣東話聽攻略 (V33)
// ==========================================
const GUIDE_STOP_WORDS = new Set([
  'that', 'this', 'with', 'from', 'they', 'have', 'were', 'been', 'will', 'your',
  'want', 'other', 'there', 'their', 'about', 'would', 'could', 'should', 'which',
  'where', 'when', 'what', 'them', 'then', 'than', 'some', 'into', 'very', 'more',
  'most', 'many', 'much', 'such', 'only', 'also', 'just', 'like', 'make', 'made',
  'here', 'does', 'done', 'doing', 'goes', 'going', 'went', 'come', 'came', 'over',
  'under', 'after', 'before', 'because', 'while', 'places'
]);

let guideWordList = [];
let guideFilterMode = 'all'; // 'all' | 'unknown'
let currentEditingGuideWord = '';
let activeGuidePlayingIdx = -1;

// ===== 1. *word* 標記解析與共用相容層 =====
function stripStarMarkup(text) {
  if (!text) return '';
  return String(text).replace(/\*([^*\n]+)\*/g, '$1');
}

function extractStarredWordsFromText(text) {
  const results = [];
  const regex = /\*([^*\n]+)\*/g;
  let m;
  while ((m = regex.exec(text || '')) !== null) {
    const clean = m[1].trim().replace(/^[.,!?;:"'()]+|[.,!?;:"'()]+$/g, '');
    if (clean) results.push(clean);
  }
  return results;
}

// 同時支援 *word* 黃色螢光筆高亮 + 🖍️ 紅字陷阱字
function renderSentenceWithStarsAndTraps(rawText) {
  if (!rawText) return '';
  const hasStars = /\*[^*\n]+\*/.test(rawText);
  const cleanText = stripStarMarkup(rawText);
  const trapIndices = (typeof getSentenceTrapIndices === 'function')
    ? new Set(getSentenceTrapIndices(cleanText))
    : new Set();

  if (!hasStars) {
    return (typeof renderTextWithTraps === 'function')
      ? renderTextWithTraps(cleanText)
      : escapeXml(cleanText);
  }

  // 解析 *...* 區段，保留在 cleanText 中的起訖索引
  const segments = [];
  let rawPos = 0;
  let cleanPos = 0;
  const regex = /\*([^*\n]+)\*/g;
  let m;

  while ((m = regex.exec(rawText)) !== null) {
    if (m.index > rawPos) {
      const plain = rawText.slice(rawPos, m.index);
      const len = Array.from(plain).length;
      segments.push({ text: plain, starred: false, start: cleanPos });
      cleanPos += len;
    }
    const inner = m[1];
    const len = Array.from(inner).length;
    segments.push({ text: inner, starred: true, start: cleanPos });
    cleanPos += len;
    rawPos = m.index + m[0].length;
  }
  if (rawPos < rawText.length) {
    const tail = rawText.slice(rawPos);
    segments.push({ text: tail, starred: false, start: cleanPos });
  }

  const renderCharsWithTrap = (str, offset) => {
    const chars = Array.from(str);
    let html = '';
    let inTrap = false;
    chars.forEach((ch, i) => {
      const isTrap = trapIndices.has(offset + i);
      if (isTrap && !inTrap) { html += '<span class="trap-char">'; inTrap = true; }
      else if (!isTrap && inTrap) { html += '</span>'; inTrap = false; }
      html += escapeXml(ch);
    });
    if (inTrap) html += '</span>';
    return html;
  };

  return segments.map(seg => {
    const innerHtml = renderCharsWithTrap(seg.text, seg.start);
    if (!seg.starred) return innerHtml;
    const focusWord = seg.text.trim().replace(/^[.,!?;:"'()]+|[.,!?;:"'()]+$/g, '');
    const safeArg = encodeURIComponent(focusWord);
    return `<mark class="star-vocab-mark" onclick="event.stopPropagation(); openGuidesModal(decodeURIComponent('${safeArg}'))" title="點擊查看記字攻略">${innerHtml}</mark>`;
  }).join('');
}

// ===== 2. 取得本份默書的所有攻略生字清單 =====
function collectGuideWords(dic) {
  if (!dic) return [];
  const sentences = getSentences(dic.content);
  const seen = new Set();
  const list = [];

  const pushUnique = (w) => {
    const clean = String(w || '').trim().replace(/^[.,!?;:"'()]+|[.,!?;:"'()]+$/g, '');
    if (!clean || !/[A-Za-z]/.test(clean)) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push(clean);
    }
  };

  // 優先收集所有用 *word* 標記的重點生字
  sentences.forEach(s => extractStarredWordsFromText(s).forEach(pushUnique));

  // 若整份默書沒有任何 *word* 標記，自動智慧提取
  if (list.length === 0) {
    const avgWords = sentences.reduce((acc, s) => acc + stripStarMarkup(s).split(/\s+/).length, 0) / Math.max(1, sentences.length);
    if (avgWords <= 3.2) {
      // 詞語表模式：每行本身就是一個詞語／片語
      sentences.forEach(s => pushUnique(stripStarMarkup(s)));
    } else {
      // 句子模式：抽出 4 字母以上、非基礎常見字的重點詞
      sentences.forEach(s => {
        const words = stripStarMarkup(s).match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g) || [];
        words.forEach(w => {
          if (w.length >= 4 && !GUIDE_STOP_WORDS.has(w.toLowerCase())) pushUnique(w);
        });
      });
    }
  }

  // 也把已手動儲存過攻略但尚未列入的字放進來
  if (dic.guideMap) {
    Object.keys(dic.guideMap).forEach(k => {
      const saved = dic.guideMap[k];
      pushUnique(saved?.word || k);
    });
  }

  return list;
}

// ===== 3. 離線自動生成「基礎記字攻略」（避免牽強聯想及錯誤示範）=====
function findMeaningForWord(word, dic) {
  if (!dic || !dic.meaningMap) return '';
  const targetLower = word.toLowerCase();
  for (const [k, v] of Object.entries(dic.meaningMap)) {
    const cleanK = stripStarMarkup(k).trim().toLowerCase();
    if (cleanK === targetLower && v && v.trim()) return v.trim();
  }
  return '';
}

function findExampleSentenceForWord(word, dic) {
  if (!dic) return '';
  const sentences = getSentences(dic.content);
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const reg = new RegExp(`\\b${escaped}\\b`, 'i');
  for (const s of sentences) {
    const clean = stripStarMarkup(s);
    if (clean.length > word.length + 3 && reg.test(clean)) {
      return clean;
    }
  }
  return '';
}

function buildAutoGuideForWord(word, dic) {
  const key = word.toLowerCase();
  const saved = dic?.guideMap?.[key] || {};
  const isSingleWord = /^[A-Za-z]+$/.test(word);

  // 音節拆字
  let autoSyls = [word];
  if (isSingleWord && typeof splitIntoSyllables === 'function') {
    autoSyls = splitIntoSyllables(word);
  }
  const autoSylDisplay = (isSingleWord && autoSyls.length <= 1)
    ? `${word}（一嚿讀完）`
    : autoSyls.join('-');

  // Phonics 特徵與正面小心位分析
  const lower = word.toLowerCase();
  const breakdownNotes = [];
  const watchNotes = [];

  if (isSingleWord && autoSyls.length > 1) {
    breakdownNotes.push(autoSyls.join(' + '));
  } else if (isSingleWord && word.length >= 3) {
    const onsetMatch = lower.match(/^([bcdfghjklmnpqrstvwxyz]+)(.+)$/);
    if (onsetMatch) breakdownNotes.push(`${onsetMatch[1]} + ${onsetMatch[2]}`);
    else breakdownNotes.push(word);
  } else {
    breakdownNotes.push(word);
  }

  if (isSingleWord && /[aeiou][^aeiouwxy]e$/.test(lower) && lower.length >= 4) {
    breakdownNotes.push('尾 e 唔讀音');
    watchNotes.push('記得補返尾 e');
  }
  if (/tion$/.test(lower)) {
    breakdownNotes.push('字尾 tion 讀 shun 音');
    watchNotes.push('字尾固定寫 tion');
  } else if (/ture$/.test(lower)) {
    breakdownNotes.push('字尾 ture 讀 cher 音');
    watchNotes.push('字尾固定寫 ture');
  }
  if (/ph/.test(lower)) watchNotes.push('f 音呢度係寫 ph');
  if (/igh/.test(lower)) watchNotes.push('gh 唔發音但一定要寫');
  if (/^kn/.test(lower)) watchNotes.push('開頭 k 唔發音，記得寫 kn');
  if (/^wr/.test(lower)) watchNotes.push('開頭 w 唔發音，記得寫 wr');

  const dblMatch = lower.match(/([bcdfghjklmnpqrstvwxz])\1/);
  if (dblMatch) watchNotes.push(`記住係雙寫「${dblMatch[0]}」`);

  // 整合家長標記過的紅字陷阱字母
  if (dic?.trapMap) {
    const traps = dic.trapMap[word] || dic.trapMap[lower];
    if (Array.isArray(traps) && traps.length > 0) {
      const chars = Array.from(word);
      const redChars = traps.map(i => chars[i]).filter(Boolean).join('');
      if (redChars) watchNotes.unshift(`紅字重點：一定要寫啱「${redChars}」`);
    }
  }

  const autoBreakdown = breakdownNotes.join('，') + '。';
  const autoWatchOut = watchNotes.length > 0
    ? watchNotes.slice(0, 2).join('，') + '。'
    : '跟住音節順序逐段拼就唔易串漏。';

  return {
    word: saved.word || word,
    syllables: saved.syllables || autoSylDisplay,
    meaning: saved.meaning || findMeaningForWord(word, dic) || '',
    breakdown: saved.breakdown || autoBreakdown,
    mnemonic: saved.mnemonic || '',
    watchOut: saved.watchOut || autoWatchOut,
    example: saved.example || findExampleSentenceForWord(word, dic) || '',
    isCustom: Boolean(dic?.guideMap?.[key])
  };
}

function buildCantoneseGuideScript(guide) {
  const parts = [];
  parts.push(`呢個字讀 ${guide.word}。`);
  if (guide.meaning) parts.push(`意思係：${guide.meaning}。`);
  if (guide.breakdown) parts.push(`拆開嚟記：${guide.breakdown.replace(/。$/, '')}。`);
  if (guide.mnemonic) parts.push(`聯想記法：${guide.mnemonic.replace(/。$/, '')}。`);
  if (guide.watchOut) parts.push(`小心位：${guide.watchOut.replace(/。$/, '')}。`);
  return parts.join('');
}

// ===== 4. 攻略頁 UI 渲染與互動 =====
function isWordMarkedUnknown(word) {
  if (!currentDictation || !Array.isArray(currentDictation.guideUnknown)) return true;
  return currentDictation.guideUnknown.includes(word.toLowerCase());
}

function initGuideUnknownDefaults(dic, words) {
  // guideMastered 儲存「已識」的字（新字預設屬於「未識，繼續溫」）
  if (!Array.isArray(dic.guideMastered)) dic.guideMastered = [];
}

function isWordMastered(word) {
  if (!currentDictation || !Array.isArray(currentDictation.guideMastered)) return false;
  return currentDictation.guideMastered.includes(word.toLowerCase());
}

function toggleGuideWordMastered(idx) {
  const word = guideWordList[idx];
  if (!currentDictation || !word) return;
  if (!Array.isArray(currentDictation.guideMastered)) currentDictation.guideMastered = [];
  const key = word.toLowerCase();
  const pos = currentDictation.guideMastered.indexOf(key);
  if (pos === -1) {
    currentDictation.guideMastered.push(key);
    showToast(`✓ 已標記「${word}」為已識`);
  } else {
    currentDictation.guideMastered.splice(pos, 1);
    showToast(`已放回「未識，繼續溫」`);
  }
  persistDictations();
  renderGuideCards();
}

function openGuidesModal(focusWord = '') {
  if (!currentDictation) return;
  if (isPlayingAuto) togglePlayPause();
  stopAudio();

  guideFilterMode = 'all';
  guideWordList = collectGuideWords(currentDictation);
  initGuideUnknownDefaults(currentDictation, guideWordList);

  const aiBtn = document.getElementById('btnAiGenerateGuides');
  if (aiBtn) {
    const hasKey = Boolean(typeof getActiveGeminiKey === 'function' && getActiveGeminiKey());
    aiBtn.style.display = hasKey ? 'inline-flex' : 'none';
  }

  document.getElementById('guideQuickAddInput').value = '';
  document.getElementById('guideModal').classList.add('active');
  renderGuideCards(focusWord);
}

function closeGuidesModal() {
  stopGuideAudio();
  document.getElementById('guideModal').classList.remove('active');
}

function setGuideFilterMode(mode) {
  guideFilterMode = mode;
  renderGuideCards();
}

function renderGuideCards(scrollToWord = '') {
  if (!currentDictation) return;
  guideWordList = collectGuideWords(currentDictation);

  const unknownCount = guideWordList.filter(w => !isWordMastered(w)).length;
  const allBtn = document.getElementById('guideFilterAll');
  const unkBtn = document.getElementById('guideFilterUnknown');
  if (allBtn) {
    allBtn.innerText = `全部生字 (${guideWordList.length})`;
    allBtn.classList.toggle('active', guideFilterMode === 'all');
  }
  if (unkBtn) {
    unkBtn.innerText = `未識 (${unknownCount})`;
    unkBtn.classList.toggle('active', guideFilterMode === 'unknown');
  }

  const container = document.getElementById('guideCardsContainer');
  container.innerHTML = '';

  const visiblePairs = guideWordList
    .map((w, idx) => ({ word: w, idx }))
    .filter(item => guideFilterMode === 'all' || !isWordMastered(item.word));

  if (visiblePairs.length === 0) {
    container.innerHTML = `
      <div class="guide-empty-box">
        <div style="font-size:32px; margin-bottom:6px;">${guideWordList.length === 0 ? '💡' : '🎉'}</div>
        <div style="font-weight:700; margin-bottom:4px;">${guideWordList.length === 0 ? '尚未有重點英文生字' : '所有生字都標記「已識」啦！'}</div>
        <div style="font-size:12.5px; color:var(--text-muted);">${guideWordList.length === 0 ? '可在上方輸入框用 *word* 包住生字加入句子，或先新增英文默書內容。' : '切換到「全部生字」即可隨時重溫。'}</div>
      </div>`;
    return;
  }

  visiblePairs.forEach(({ word, idx }) => {
    const g = buildAutoGuideForWord(word, currentDictation);
    const scriptText = buildCantoneseGuideScript(g);
    const mastered = isWordMastered(word);
    const isPlayingThis = (activeGuidePlayingIdx === idx);

    const mnemonicHtml = g.mnemonic
      ? `<div class="guide-field-row"><span class="guide-field-tag mnemonic">聯想記法</span><div class="guide-field-val">${escapeXml(g.mnemonic)}</div></div>`
      : '';
    const exampleHtml = g.example
      ? `<div class="guide-field-row"><span class="guide-field-tag">例句</span><div class="guide-field-val">${escapeXml(g.example)}</div></div>`
      : '';

    container.innerHTML += `
      <div class="guide-card ${mastered ? 'mastered' : ''}" id="guide-card-${idx}">
        <div class="guide-card-head">
          <div>
            <span class="guide-word-highlight">${escapeXml(g.word)}</span>
            <div class="guide-syllable-sub">${escapeXml(g.syllables)}</div>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <button class="guide-icon-btn edit" onclick="openEditGuideModal(${idx})" title="修改攻略">✏️</button>
            <button class="guide-icon-btn speak" onclick="playGuideEnglishWord(${idx})" title="讀英文原字">
              <svg class="icon icon-sm" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
            </button>
          </div>
        </div>

        <div class="guide-fields-list">
          <div class="guide-field-row">
            <span class="guide-field-tag">意思</span>
            <div class="guide-field-val">${g.meaning ? escapeXml(g.meaning) : '<span style="color:var(--text-muted);">未填（點右上 ✏️ 或「貼上攻略」補上）</span>'}</div>
          </div>
          <div class="guide-field-row">
            <span class="guide-field-tag">拆解</span>
            <div class="guide-field-val">${escapeXml(g.breakdown)}</div>
          </div>
          ${mnemonicHtml}
          <div class="guide-field-row">
            <span class="guide-field-tag watch">小心位</span>
            <div class="guide-field-val">${escapeXml(g.watchOut)}</div>
          </div>
          ${exampleHtml}
        </div>

        <div class="guide-audio-panel">
          <div class="guide-audio-header">
            <span>🔊 <strong>聽攻略</strong></span>
            <span style="color:var(--text-muted); font-size:12px;">廣東話講重點</span>
          </div>
          <div class="guide-audio-btns">
            <button class="guide-play-btn ${isPlayingThis ? 'playing' : ''}" onclick="playCantoneseGuideCard(${idx})">
              ${isPlayingThis ? '🔊 播放中...' : '▶ 聽攻略'}
            </button>
            <button class="guide-sub-btn" onclick="playCantoneseGuideCard(${idx})">↺ 重播</button>
            <button class="guide-sub-btn" onclick="stopGuideAudio()">⏹ 停</button>
          </div>
          <details class="guide-script-details">
            <summary>睇攻略稿</summary>
            <div class="guide-script-body">${escapeXml(scriptText)}</div>
          </details>
        </div>

        <div class="guide-card-foot">
          <button class="guide-mastery-btn ${mastered ? 'done' : ''}" onclick="toggleGuideWordMastered(${idx})">
            ${mastered ? '✓ 已識（點擊改回未識）' : '✕ 未識，繼續溫'}
          </button>
          <button class="guide-sub-btn" onclick="openPhonicsFromGuide(${idx})">🔤 拆音</button>
        </div>
      </div>`;
  });

  if (scrollToWord) {
    const targetIdx = guideWordList.findIndex(w => w.toLowerCase() === scrollToWord.toLowerCase());
    if (targetIdx !== -1) {
      setTimeout(() => {
        const card = document.getElementById(`guide-card-${targetIdx}`);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          card.classList.add('pulse-focus');
          setTimeout(() => card.classList.remove('pulse-focus'), 1200);
        }
      }, 120);
    }
  }
}

function openPhonicsFromGuide(idx) {
  const word = guideWordList[idx];
  if (!word) return;
  stopGuideAudio();
  if (typeof openPhonicsModal === 'function') openPhonicsModal(word);
}

// 攻略頁內快速加一句（支援 *word*）
function quickAddStarredSentence() {
  if (!currentDictation) return;
  const input = document.getElementById('guideQuickAddInput');
  const val = (input.value || '').trim();
  if (!val) {
    showToast('請輸入生字或句子（用 *word* 包住重點字）');
    input.focus();
    return;
  }

  const existing = (currentDictation.content || '').trim();
  const prevLen = getSentences(existing).length;
  currentDictation.content = existing ? `${existing}\n${val}` : val;
  persistDictations();

  if (activeSentenceIndices.length === prevLen) {
    activeSentenceIndices.push(prevLen);
  }

  input.value = '';
  renderList();
  updateDetailUI();
  renderGuideCards();
  showToast('✅ 已加入默書清單並更新攻略');
}

// ===== 5. 🔊 廣東話講重點＋英文讀字 語音播放引擎 =====
function playUrlAndWait(url, reqId) {
  return new Promise(resolve => {
    if (reqId !== playRequestId) { resolve(false); return; }
    globalAudio.onended = () => { globalAudio.onended = null; globalAudio.onerror = null; resolve(true); };
    globalAudio.onerror = () => { globalAudio.onended = null; globalAudio.onerror = null; resolve(false); };
    globalAudio.src = url;
    globalAudio.play().catch(() => resolve(false));
  });
}

function speakFallbackAndWait(text, lang, rate, reqId) {
  return new Promise(resolve => {
    if (!('speechSynthesis' in window) || reqId !== playRequestId) { resolve(false); return; }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const matched = voices.find(v => v.lang.toLowerCase() === lang.toLowerCase()) ||
                    voices.find(v => v.lang.toLowerCase().startsWith(lang.split('-')[0].toLowerCase()));
    if (matched) utter.voice = matched;
    utter.onend = () => resolve(true);
    utter.onerror = () => resolve(false);
    window.speechSynthesis.speak(utter);
  });
}

async function speakTextWithAccentWait(text, accent, rate, reqId) {
  if (reqId !== playRequestId) return false;
  const gender = document.getElementById('voiceGender')?.value || 'female';
  const opts = { accent, gender, baseSpeed: rate, finalSpeed: rate, readPunc: false, isWordByWord: false };

  try {
    const url = await fetchOrGetCachedAudioUrl(text, opts);
    if (url && reqId === playRequestId) {
      return await playUrlAndWait(url, reqId);
    }
  } catch (e) {}

  if (reqId !== playRequestId) return false;
  return await speakFallbackAndWait(text, accent, parseFloat(rate) || 0.9, reqId);
}

function stopGuideAudio() {
  stopAudio();
  if (activeGuidePlayingIdx !== -1) {
    activeGuidePlayingIdx = -1;
    if (document.getElementById('guideModal')?.classList.contains('active')) {
      renderGuideCards();
    }
  }
}

function playGuideEnglishWord(idx) {
  const word = guideWordList[idx];
  if (!word) return;
  const accent = (typeof getPreferredEnglishAccent === 'function') ? getPreferredEnglishAccent() : 'en-US';
  playCustomSsml(`<prosody rate="0.85">${escapeXml(word)}</prosody>`, `guide_en|${word}`, word, accent);
}

async function playCantoneseGuideCard(idx) {
  const word = guideWordList[idx];
  if (!word || !currentDictation) return;

  unlockAudioEngine();
  stopAudio();
  const reqId = playRequestId;
  activeGuidePlayingIdx = idx;
  renderGuideCards();

  const g = buildAutoGuideForWord(word, currentDictation);
  const enAccent = (typeof getPreferredEnglishAccent === 'function') ? getPreferredEnglishAccent() : 'en-US';

  // 先用純正英文讀一次生字，再切廣東話講解重點
  await speakTextWithAccentWait(g.word, enAccent, '0.85', reqId);
  if (reqId !== playRequestId) return;
  await sleep(220);
  if (reqId !== playRequestId) return;

  const cantoParts = [];
  if (g.meaning) cantoParts.push(`意思係，${g.meaning}。`);
  if (g.breakdown) cantoParts.push(`拆開嚟記，${g.breakdown.replace(/。$/, '')}。`);
  if (g.mnemonic) cantoParts.push(`聯想記法，${g.mnemonic.replace(/。$/, '')}。`);
  if (g.watchOut) cantoParts.push(`小心位，${g.watchOut.replace(/。$/, '')}。`);
  const cantoScript = cantoParts.join(' ') || `呢個字係 ${g.word}。`;

  await speakTextWithAccentWait(cantoScript, 'zh-HK', '0.96', reqId);

  if (reqId === playRequestId && activeGuidePlayingIdx === idx) {
    activeGuidePlayingIdx = -1;
    if (document.getElementById('guideModal')?.classList.contains('active')) {
      renderGuideCards();
    }
  }
}

// ===== 6. 單張攻略編輯 =====
function openEditGuideModal(idx) {
  const word = guideWordList[idx];
  if (!word || !currentDictation) return;
  stopGuideAudio();
  currentEditingGuideWord = word;
  const g = buildAutoGuideForWord(word, currentDictation);

  document.getElementById('editGuideWordTitle').innerText = `✏️ 編輯「${g.word}」攻略`;
  document.getElementById('egSyllables').value = g.syllables;
  document.getElementById('egMeaning').value = g.meaning;
  document.getElementById('egBreakdown').value = g.breakdown;
  document.getElementById('egMnemonic').value = g.mnemonic;
  document.getElementById('egWatchOut').value = g.watchOut;
  document.getElementById('egExample').value = g.example;

  document.getElementById('editGuideModal').classList.add('active');
}

function closeEditGuideModal() {
  document.getElementById('editGuideModal').classList.remove('active');
}

function saveSingleGuideEdit() {
  if (!currentDictation || !currentEditingGuideWord) return;
  const key = currentEditingGuideWord.toLowerCase();
  if (!currentDictation.guideMap) currentDictation.guideMap = {};

  const meaning = document.getElementById('egMeaning').value.trim();
  currentDictation.guideMap[key] = {
    word: currentEditingGuideWord,
    syllables: document.getElementById('egSyllables').value.trim(),
    meaning,
    breakdown: document.getElementById('egBreakdown').value.trim(),
    mnemonic: document.getElementById('egMnemonic').value.trim(),
    watchOut: document.getElementById('egWatchOut').value.trim(),
    example: document.getElementById('egExample').value.trim()
  };

  // 若清單有完全對應的單字項，一併同步中文意思
  if (meaning) {
    if (!currentDictation.meaningMap) currentDictation.meaningMap = {};
    getSentences(currentDictation.content).forEach(s => {
      if (stripStarMarkup(s).trim().toLowerCase() === key && !currentDictation.meaningMap[s]) {
        currentDictation.meaningMap[s] = meaning;
      }
    });
  }

  persistDictations();
  closeEditGuideModal();
  renderGuideCards();
  updateDetailUI();
  showToast(`✅ 已儲存「${currentEditingGuideWord}」攻略`);
}

// ===== 7. 免 API Key 神技：複製生字問 AI + 貼上 JSON 批次匯入 =====
function buildGuideAiPrompt(words) {
  return `請幫香港小學生為以下英文生字製作「廣東話記字攻略」，嚴格只輸出 JSON 陣列（不要多餘前言或解說）。
規則：
1. syllables：音節拆法（如 choc-o-late），單音節寫「字（一嚿讀完）」。
2. meaning：簡短香港地道繁體中文意思。
3. breakdown：Phonics／音節拆解（如 choc + o + late，尾 e 唔讀音。）。
4. mnemonic：用香港廣東話寫一句有趣聯想記法（簡單短字若無需硬砌可留空字串 ""）。
5. watchOut：正面提醒易漏字母（千萬不要寫出錯誤拼法，如「中間係 o，尾 e 唔好漏。」）。
6. example：一句簡單小學例句附括號中文翻譯。

生字清單：${words.join(', ')}

JSON 格式範例：
[
  {
    "word": "chocolate",
    "syllables": "choc-o-late",
    "meaning": "朱古力，好甜好好食。",
    "breakdown": "choc + o + late，尾 e 唔讀音。",
    "mnemonic": "先飲 choco 奶，再 late 遲到。",
    "watchOut": "中間係 o，尾 e 唔好漏。",
    "example": "I like chocolate.（我鍾意食朱古力。）"
  }
]`;
}

function copyWordsPromptForAI() {
  if (guideWordList.length === 0) {
    showToast('目前沒有生字可複製');
    return;
  }
  const promptText = buildGuideAiPrompt(guideWordList);
  navigator.clipboard.writeText(promptText).then(() => {
    showToast('📋 已複製提問指令！貼畀 AI 生成後再按「📥 貼上攻略」', 3200);
  }).catch(() => {
    openPasteGuideModal();
    document.getElementById('pasteGuideTextarea').value = promptText;
    showToast('請手動全選複製上方文字問 AI');
  });
}

function openPasteGuideModal() {
  document.getElementById('pasteGuideTextarea').value = '';
  document.getElementById('pasteGuideModal').classList.add('active');
}

function closePasteGuideModal() {
  document.getElementById('pasteGuideModal').classList.remove('active');
}

function applyImportedGuidesData(parsed) {
  if (!currentDictation) return 0;
  if (!currentDictation.guideMap) currentDictation.guideMap = {};
  if (!currentDictation.meaningMap) currentDictation.meaningMap = {};

  const items = Array.isArray(parsed)
    ? parsed
    : Object.entries(parsed).map(([k, v]) => ({ word: k, ...(v || {}) }));

  const sentences = getSentences(currentDictation.content);
  let count = 0;

  items.forEach(item => {
    if (!item || !item.word) return;
    const cleanWord = String(item.word).trim();
    const key = cleanWord.toLowerCase();
    currentDictation.guideMap[key] = {
      word: cleanWord,
      syllables: String(item.syllables || '').trim(),
      meaning: String(item.meaning || '').trim(),
      breakdown: String(item.breakdown || '').trim(),
      mnemonic: String(item.mnemonic || '').trim(),
      watchOut: String(item.watchOut || '').trim(),
      example: String(item.example || '').trim()
    };

    if (item.meaning) {
      sentences.forEach(s => {
        if (stripStarMarkup(s).trim().toLowerCase() === key && !currentDictation.meaningMap[s]) {
          currentDictation.meaningMap[s] = String(item.meaning).trim();
        }
      });
    }
    count++;
  });

  persistDictations();
  return count;
}

function importPastedGuideJson() {
  const raw = (document.getElementById('pasteGuideTextarea').value || '').trim();
  if (!raw) { showToast('請先貼上 AI 產生的 JSON 攻略'); return; }

  try {
    let cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    // 容錯：擷取最外層 [...] 或 {...}
    const arrStart = cleaned.indexOf('[');
    const arrEnd = cleaned.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd > arrStart) {
      cleaned = cleaned.slice(arrStart, arrEnd + 1);
    }
    const parsed = JSON.parse(cleaned);
    const count = applyImportedGuidesData(parsed);
    if (count === 0) throw new Error('Empty');

    closePasteGuideModal();
    renderGuideCards();
    updateDetailUI();
    showToast(`🎉 成功匯入 ${count} 隻生字攻略！`);
  } catch (err) {
    showToast('❌ JSON 格式未能解析，請確認完整貼上 AI 回覆');
  }
}

// 選填：如有設定 Gemini Key，直接一鍵生成全部攻略
async function generateAllGuidesWithGemini() {
  const apiKey = (typeof getActiveGeminiKey === 'function') ? getActiveGeminiKey() : '';
  if (!apiKey) { showToast('請先到系統設定填入 Gemini Key，或使用「📋 複製問 AI」'); return; }
  if (guideWordList.length === 0) return;

  const btn = document.getElementById('btnAiGenerateGuides');
  const origLabel = btn.innerText;
  btn.disabled = true;
  btn.innerText = '⏳ AI 撰寫中...';

  try {
    const prompt = buildGuideAiPrompt(guideWordList.slice(0, 25));
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3 }
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    let raw = (json?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '')
      .replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const s = raw.indexOf('['), e = raw.lastIndexOf(']');
    if (s !== -1 && e > s) raw = raw.slice(s, e + 1);

    const count = applyImportedGuidesData(JSON.parse(raw));
    renderGuideCards();
    updateDetailUI();
    showToast(`✨ AI 已為 ${count} 隻生字寫好廣東話攻略！`);
  } catch (err) {
    showToast('❌ AI 生成失敗，可改用「📋 複製問 AI」免費貼上');
  } finally {
    btn.disabled = false;
    btn.innerText = origLabel;
  }
}

// ===== 8. 無縫相容層：自動讓舊模組正確忽略 *word* 星號 =====
(function installStarMarkupCompatibilityHooks() {
  if (typeof window.getSpokenText === 'function') {
    const orig = window.getSpokenText;
    window.getSpokenText = function (text) {
      const clean = stripStarMarkup(text);
      const res = orig(text);
      if (res !== text) return stripStarMarkup(res);
      return stripStarMarkup(orig(clean));
    };
  }

  if (typeof window.buildHintMaskedHtml === 'function') {
    const orig = window.buildHintMaskedHtml;
    window.buildHintMaskedHtml = function (text, seedOffset) {
      return orig(stripStarMarkup(text), seedOffset);
    };
  }

  if (typeof window.getCurrentSpellTarget === 'function') {
    const orig = window.getCurrentSpellTarget;
    window.getCurrentSpellTarget = function () {
      const res = orig();
      return { realIdx: res.realIdx, text: stripStarMarkup(res.text) };
    };
  }

  if (typeof window.getSentenceMeaning === 'function') {
    const orig = window.getSentenceMeaning;
    window.getSentenceMeaning = function (text) {
      return orig(text) || orig(stripStarMarkup(text));
    };
  }

  if (typeof window.getSentenceTrapIndices === 'function') {
    const orig = window.getSentenceTrapIndices;
    window.getSentenceTrapIndices = function (text) {
      const clean = stripStarMarkup(text);
      const a = orig(clean);
      return a.length > 0 ? a : orig(text);
    };
  }

  if (typeof window.openTrapModal === 'function') {
    window.openTrapModal = function (realIdx) {
      if (!currentDictation) return;
      const sentences = getSentences(currentDictation.content);
      const raw = sentences[realIdx];
      if (!raw) return;
      const clean = stripStarMarkup(raw);
      currentTrapOriginal = clean;
      currentTrapIndices = new Set(getSentenceTrapIndices(clean));
      renderTrapCharCanvas();
      document.getElementById('trapModal').classList.add('active');
    };
  }

  if (typeof window.openPhonicsModal === 'function') {
    const orig = window.openPhonicsModal;
    window.openPhonicsModal = function (text) {
      return orig(stripStarMarkup(text));
    };
  }
})();
