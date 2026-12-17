// ==========================================
// 📱 主應用程式模組 (V33)
// ==========================================
const PLAY_SETTINGS_STORAGE_KEY = 'dictation_play_settings_v26';
const UI_PREFS_STORAGE_KEY = 'dictation_ui_prefs_v25';

let dictations = JSON.parse(localStorage.getItem('dictations')) || [];
let currentDictation = null;
let activeSentenceIndices = [];
let tempSelectedIndices = [];
let currentPlayingIndex = 0;

let homeLangFilter = 'all'; // 'all' | 'zh' | 'en' | 'archived'
let isKaiFontEnabled = false;
let textDisplayMode = 'show'; // 'show' | 'hint' | 'meaning' | 'hide'
let isShuffleMode = false;
let isPronounceEditMode = false;
let isTrapEditMode = false;

let isGradingMode = false;
let gradingResults = {};

let pinResolve = null;
let currentPinBuffer = '';
let confirmResolve = null;
let promptResolve = null;

Object.defineProperty(window, 'isTextHidden', {
  get: () => textDisplayMode === 'hide',
  configurable: true
});

const PLAY_ICON_SVG = '<svg class="icon icon-lg" viewBox="0 0 24 24"><polygon points="7 4 20 12 7 20 7 4" fill="currentColor" stroke="none"/></svg>';
const PAUSE_ICON_SVG = '<svg class="icon icon-lg" viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16" rx="1.2" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1.2" fill="currentColor" stroke="none"/></svg>';

const sleep = ms => new Promise(r => setTimeout(r, ms));
function escapeXml(unsafe) {
  if (!unsafe) return "";
  return String(unsafe).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c] || c));
}
function getSentences(content) {
  return content ? content.split(/\r?\n/).map(s => s.trim()).filter(Boolean) : [];
}
function persistDictations() {
  localStorage.setItem('dictations', JSON.stringify(dictations));
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

window.onload = () => {
  document.getElementById('parentPin').value = localStorage.getItem('parent_pin') || '1234';
  document.getElementById('geminiApiKey').value = localStorage.getItem('gemini_api_key') || '';
  loadUiPrefs();
  loadPlaySettings();
  checkUrlImport();
  renderStreakBanner();
  renderList();
};

// ===== Toast 與自訂彈窗 =====
function showToast(msg, duration = 2200) {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = 'toast-pill';
  el.innerText = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(-8px)';
    setTimeout(() => el.remove(), 260);
  }, duration);
}

function showConfirm(title, message, okText = '確定', isDanger = false) {
  return new Promise(resolve => {
    confirmResolve = resolve;
    document.getElementById('confirmTitle').innerText = title;
    document.getElementById('confirmMessage').innerText = message;
    const okBtn = document.getElementById('confirmOkBtn');
    okBtn.innerText = okText;
    okBtn.className = isDanger ? 'btn btn-danger' : 'btn btn-primary';
    document.getElementById('confirmModal').classList.add('active');
  });
}
function resolveConfirmModal(val) {
  document.getElementById('confirmModal').classList.remove('active');
  if (confirmResolve) { const fn = confirmResolve; confirmResolve = null; fn(val); }
}

function showPromptModal(title, defaultValue = '') {
  return new Promise(resolve => {
    promptResolve = resolve;
    document.getElementById('promptTitle').innerText = title;
    const input = document.getElementById('promptInput');
    input.value = defaultValue;
    document.getElementById('promptModal').classList.add('active');
    setTimeout(() => { input.focus(); input.select(); }, 80);
  });
}
function resolvePromptModal(val) {
  document.getElementById('promptModal').classList.remove('active');
  if (promptResolve) { const fn = promptResolve; promptResolve = null; fn(val); }
}

// ===== 外觀主題與楷體 =====
function loadUiPrefs() {
  let prefs = { theme: 'light', kaiFont: false };
  try { const s = JSON.parse(localStorage.getItem(UI_PREFS_STORAGE_KEY)); if (s) prefs = { ...prefs, ...s }; } catch (e) {}
  applyTheme(prefs.theme, false);
  isKaiFontEnabled = Boolean(prefs.kaiFont);
  syncKaiFontUI();
}
function saveUiPrefs(partial) {
  const next = { theme: document.body.getAttribute('data-theme') || 'light', kaiFont: isKaiFontEnabled, ...partial };
  localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(next));
}
function applyTheme(theme, save = false) {
  document.body.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#08090D' : (theme === 'warm' ? '#F6F1E7' : '#F3F5FA');
  ['Light', 'Warm', 'Dark'].forEach(t => {
    const el = document.getElementById('themeBtn' + t);
    if (el) el.classList.toggle('active', t.toLowerCase() === theme);
  });
  if (save) {
    saveUiPrefs({ theme });
    showToast(theme === 'dark' ? '已切換夜間深色模式' : (theme === 'warm' ? '已切換護眼米白模式' : '已切換極簡純白模式'));
  }
}
function toggleKaiFont() {
  isKaiFontEnabled = !isKaiFontEnabled;
  syncKaiFontUI();
  saveUiPrefs({ kaiFont: isKaiFontEnabled });
  showToast(isKaiFontEnabled ? '已切換楷體字型' : '已切換系統字型');
}
function syncKaiFontUI() {
  document.getElementById('sentenceCardList')?.classList.toggle('font-kai', isKaiFontEnabled);
  document.getElementById('kaiToggleBtn')?.classList.toggle('active-chip', isKaiFontEnabled);
}

// ===== 家長 PIN 驗證 =====
function getParentPin() {
  const raw = (localStorage.getItem('parent_pin') || '1234').replace(/\D/g, '');
  return raw.length === 4 ? raw : '1234';
}
function verifyParentPin(actionName) {
  return new Promise(resolve => {
    pinResolve = resolve;
    currentPinBuffer = '';
    document.getElementById('pinModalAction').innerText = `${actionName} · 請輸入 4 位數字密碼`;
    document.getElementById('pinErrorMsg').innerText = '';
    updatePinDotsUI();
    document.getElementById('pinModal').classList.add('active');
  });
}
function updatePinDotsUI() {
  document.querySelectorAll('#pinDots .pin-dot').forEach((dot, idx) => dot.classList.toggle('filled', idx < currentPinBuffer.length));
}
function pressPinKey(digit) {
  if (currentPinBuffer.length >= 4) return;
  currentPinBuffer += digit;
  document.getElementById('pinErrorMsg').innerText = '';
  updatePinDotsUI();
  if (currentPinBuffer.length === 4) {
    const entered = currentPinBuffer;
    setTimeout(() => {
      if (entered === getParentPin()) closePinModal(true);
      else if (entered === '0000') {
        localStorage.setItem('parent_pin', '1234');
        document.getElementById('parentPin').value = '1234';
        showToast('✅ 密碼已重置為預設 1234');
        closePinModal(true);
      } else {
        const dotsWrap = document.getElementById('pinDots');
        dotsWrap.classList.remove('shake'); void dotsWrap.offsetWidth; dotsWrap.classList.add('shake');
        document.getElementById('pinErrorMsg').innerText = '密碼錯誤，請再試一次';
        currentPinBuffer = ''; updatePinDotsUI();
      }
    }, 120);
  }
}
function backspacePinKey() { if (currentPinBuffer.length > 0) { currentPinBuffer = currentPinBuffer.slice(0, -1); updatePinDotsUI(); } }
function cancelPinModal() { closePinModal(false); }
function closePinModal(result) {
  document.getElementById('pinModal').classList.remove('active');
  currentPinBuffer = ''; updatePinDotsUI();
  if (pinResolve) { const fn = pinResolve; pinResolve = null; fn(result); }
}

// ===== 系統與播放設定 =====
function saveConfig(returnHome = false) {
  const rawPin = document.getElementById('parentPin').value.replace(/\D/g, '');
  if (rawPin.length !== 4) { showToast('⚠️ 家長密碼需為 4 位數字'); return; }
  localStorage.setItem('parent_pin', rawPin);
  localStorage.setItem('gemini_api_key', document.getElementById('geminiApiKey').value.trim());
  showToast('✅ 設定已儲存');
  if (returnHome) showPage('home-screen');
}

function getStoredPlaySettings() {
  const defaults = { zhAccent: 'zh-HK', enAccent: 'en-US', voiceGender: 'female', playMode: 'manual', setupRepeat: '2', setupDelay: 'smart', setupSpeed: '0.8', readPunctuation: false };
  try { const s = JSON.parse(localStorage.getItem(PLAY_SETTINGS_STORAGE_KEY)); return s ? { ...defaults, ...s } : defaults; }
  catch (e) { return defaults; }
}
function loadPlaySettings() {
  const s = getStoredPlaySettings();
  document.getElementById('voiceAccent').value = s.zhAccent;
  document.getElementById('voiceGender').value = s.voiceGender;
  document.getElementById('playMode').value = s.playMode;
  document.getElementById('setupRepeat').value = s.setupRepeat;
  document.getElementById('setupDelay').value = s.setupDelay;
  document.getElementById('setupSpeed').value = s.setupSpeed;
  document.getElementById('readPunctuation').checked = Boolean(s.readPunctuation);
  toggleAutoSettingsDisplay();
}
function savePlaySettings() {
  const prev = getStoredPlaySettings();
  const currentAccent = document.getElementById('voiceAccent').value;
  localStorage.setItem(PLAY_SETTINGS_STORAGE_KEY, JSON.stringify({
    zhAccent: currentAccent.startsWith('zh') ? currentAccent : prev.zhAccent,
    enAccent: currentAccent.startsWith('en') ? currentAccent : prev.enAccent,
    voiceGender: document.getElementById('voiceGender').value,
    playMode: document.getElementById('playMode').value,
    setupRepeat: document.getElementById('setupRepeat').value,
    setupDelay: document.getElementById('setupDelay').value,
    setupSpeed: document.getElementById('setupSpeed').value,
    readPunctuation: document.getElementById('readPunctuation').checked
  }));
  updateDetailUI();
}
function openSettingsModal() { document.getElementById('settingsModal').classList.add('active'); toggleAutoSettingsDisplay(); }
function closeSettingsModal() { document.getElementById('settingsModal').classList.remove('active'); updateDetailUI(); }
function toggleAutoSettingsDisplay() { document.getElementById('autoSettingsBox').style.display = (document.getElementById('playMode').value === 'auto') ? 'flex' : 'none'; }

async function checkUrlImport() {
  const urlParams = new URLSearchParams(window.location.search);
  if (!urlParams.has('v3')) return;
  try {
    const decompressed = LZString.decompressFromEncodedURIComponent(urlParams.get('v3'));
    const parts = decompressed ? decompressed.split('|||') : [];
    if (parts.length >= 3) {
      const ok = await showConfirm('收到分享默書', `「${parts[0]}」\n\n是否要匯入到你的清單中？`, '立即匯入');
      if (ok) {
        dictations.unshift({ id: Date.now(), title: parts[0], lang: parts[1], content: parts.slice(2).join('|||'), mistakes: [], archived: false, pronunciationMap: {}, meaningMap: {}, trapMap: {}, guideMap: {}, guideMastered: [] });
        persistDictations();
        showToast('✅ 成功匯入默書');
        renderList();
      }
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  } catch (e) {}
}

async function checkAndShowSettings() {
  if (await verifyParentPin('系統設定')) {
    document.getElementById('parentPin').value = getParentPin();
    document.getElementById('geminiApiKey').value = localStorage.getItem('gemini_api_key') || '';
    showPage('settings-screen');
  }
}

// ===== 頁面切換與首頁清單 =====
function showPage(pageId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(pageId).classList.add('active');
  document.getElementById('headerDropdown').classList.remove('active');
  window.scrollTo(0, 0);

  if (isPlayingAuto) { isPlayingAuto = false; updatePlayBtnUI(false); }
  stopAudio();
  releaseWakeLock();
  clearAllPeekTimers();
  setCountdownBar(0, false);
  setStatusText('準備就緒');

  if (pageId === 'home-screen') {
    renderStreakBanner();
    renderList();
  }
}
function toggleHeaderMenu() { document.getElementById('headerDropdown').classList.toggle('active'); }
document.addEventListener('click', (e) => {
  const menu = document.getElementById('headerDropdown');
  if (menu?.classList.contains('active') && !e.target.closest('#headerDropdown') && !e.target.closest('.header-btn')) {
    menu.classList.remove('active');
  }
});

function setHomeFilter(filter) {
  homeLangFilter = filter;
  document.getElementById('filterAll').classList.toggle('active', filter === 'all');
  document.getElementById('filterZh').classList.toggle('active', filter === 'zh');
  document.getElementById('filterEn').classList.toggle('active', filter === 'en');
  document.getElementById('filterArchived').classList.toggle('active', filter === 'archived');
  renderList();
}

function getHistoricalMistakeIndices(dic) {
  if (!dic || !Array.isArray(dic.mistakes) || dic.mistakes.length === 0) return [];
  const mistakeSet = new Set(dic.mistakes);
  const indices = [];
  getSentences(dic.content).forEach((s, i) => {
    const clean = (typeof stripStarMarkup === 'function') ? stripStarMarkup(s) : s;
    if (mistakeSet.has(s) || mistakeSet.has(clean)) indices.push(i);
  });
  return indices;
}

function renderList() {
  const listDiv = document.getElementById('dictation-list');
  const keyword = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  listDiv.innerHTML = '';

  const archivedCount = dictations.filter(d => Boolean(d.archived)).length;
  const archBtn = document.getElementById('filterArchived');
  if (archBtn) archBtn.innerText = archivedCount > 0 ? `已封存(${archivedCount})` : '已封存';

  const filtered = dictations.filter(d => {
    const isArch = Boolean(d.archived);
    if (homeLangFilter === 'archived') {
      if (!isArch) return false;
    } else {
      if (isArch) return false;
      if (homeLangFilter !== 'all' && (d.lang || 'zh') !== homeLangFilter) return false;
    }
    if (!keyword) return true;
    return (d.title || '').toLowerCase().includes(keyword) || (d.content || '').toLowerCase().includes(keyword);
  });

  if (filtered.length === 0) {
    const isArchView = (homeLangFilter === 'archived');
    listDiv.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon"><svg class="icon icon-lg" viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></div>
        <h3>${isArchView ? '暫無已封存的默書' : (dictations.length === 0 ? '尚未有默書紀錄' : '找不到相符的默書')}</h3>
        <p>${isArchView ? '考完試的舊默書可於詳情頁右上角 ⋮ 封存整理' : '點擊右下角「新增默書」，拍照或貼上即可開始'}</p>
      </div>`;
    return;
  }

  filtered.forEach(d => {
    const sentences = getSentences(d.content);
    const isEn = d.lang === 'en';
    const mistakeCount = getHistoricalMistakeIndices(d).length;
    const scorePill = d.lastScore ? `<span class="lang-pill score">上次 ${d.lastScore.correct}/${d.lastScore.total}</span>` : '';
    const mistakePill = mistakeCount > 0 ? `<span class="lang-pill mistake">待重練 ${mistakeCount}</span>` : '';
    const archPill = d.archived ? `<span class="lang-pill archived">📦 已封存</span>` : '';

    listDiv.innerHTML += `
      <div class="dictation-item" onclick="openDetailScreen('${d.id}')">
        <div class="dictation-item-main">
          <div class="dictation-item-title">${escapeXml(d.title)}</div>
          <div class="dictation-meta-row">
            <span class="lang-pill ${isEn ? 'en' : 'zh'}">${isEn ? '英文' : '中文'}</span>
            <span class="dictation-count">共 ${sentences.length} 項</span>
            ${scorePill}${mistakePill}${archPill}
          </div>
        </div>
        <svg class="icon icon-sm chevron-muted" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
      </div>`;
  });
}

// ===== 默書詳情頁 =====
function openDetailScreen(id) {
  currentDictation = dictations.find(d => String(d.id) === String(id));
  if (!currentDictation) { showToast('⚠️ 找不到這份默書紀錄'); return; }

  document.getElementById('detailTitle').innerText = currentDictation.title;
  const sentences = getSentences(currentDictation.content);
  activeSentenceIndices = sentences.map((_, i) => i);
  currentPlayingIndex = 0;
  isShuffleMode = false;
  isGradingMode = false;
  isPronounceEditMode = false;
  isTrapEditMode = false;
  textDisplayMode = 'show';
  gradingResults = {};
  clearAllPeekTimers();

  const saved = getStoredPlaySettings();
  document.getElementById('voiceAccent').value = (currentDictation.lang === 'en') ? saved.enAccent : saved.zhAccent;

  setStatusText('準備就緒');
  setCountdownBar(0, false);
  updatePlayBtnUI(false);
  syncKaiFontUI();
  updateDetailUI();
  showPage('detail-screen');
}

function updateDetailUI(scrollActiveIntoView = false) {
  if (!currentDictation) return;
  const sentences = getSentences(currentDictation.content);
  const mistakeSet = new Set(currentDictation.mistakes || []);
  const histMistakes = getHistoricalMistakeIndices(currentDictation);
  const pMap = currentDictation.pronunciationMap || {};
  const isEnglishDoc = (currentDictation.lang === 'en') || sentences.some(s => /[A-Za-z]{2,}/.test(s));

  document.getElementById('selectedCountBadge').innerText = `${activeSentenceIndices.length}/${sentences.length}`;
  document.getElementById('shuffleToggleBtn').classList.toggle('active-chip', isShuffleMode);
  document.getElementById('gradeModeBtn').classList.toggle('active-chip', isGradingMode);
  document.getElementById('pronounceModeBtn').classList.toggle('active-chip', isPronounceEditMode);
  document.getElementById('trapModeBtn').classList.toggle('active-chip', isTrapEditMode);
  document.getElementById('archiveMenuLabel').innerText = currentDictation.archived ? '取消封存' : '封存默書';

  // 英文專屬按鈕：記字攻略、串字測驗、中文解釋
  document.getElementById('wordGuideBtn').style.display = isEnglishDoc ? 'inline-flex' : 'none';
  document.getElementById('spellingTestBtn').style.display = isEnglishDoc ? 'inline-flex' : 'none';
  document.getElementById('meaningManageBtn').style.display = isEnglishDoc ? 'inline-flex' : 'none';

  const histBtn = document.getElementById('historyMistakesBtn');
  if (histMistakes.length > 0 && !isGradingMode) {
    histBtn.style.display = 'inline-flex';
    document.getElementById('historyMistakesCount').innerText = histMistakes.length;
  } else {
    histBtn.style.display = 'none';
  }

  // 四段文字遮蓋按鈕狀態
  const dispBtn = document.getElementById('displayModeBtn');
  const dispLabel = document.getElementById('displayModeLabel');
  dispBtn.classList.remove('active-chip', 'hint-chip', 'meaning-chip');
  if (textDisplayMode === 'show') {
    dispLabel.innerText = '👁 全顯示';
  } else if (textDisplayMode === 'hint') {
    dispLabel.innerText = '🌫️ 半遮蓋';
    dispBtn.classList.add('hint-chip');
  } else if (textDisplayMode === 'meaning') {
    dispLabel.innerText = '🇭🇰 睇中文默英文';
    dispBtn.classList.add('meaning-chip');
  } else {
    dispLabel.innerText = '🙈 全隱藏';
    dispBtn.classList.add('active-chip');
  }

  document.getElementById('gradingBanner').style.display = isGradingMode ? 'block' : 'none';
  document.getElementById('pronounceBanner').style.display = isPronounceEditMode ? 'flex' : 'none';
  document.getElementById('trapBanner').style.display = isTrapEditMode ? 'flex' : 'none';
  document.getElementById('floatingPlayerDock').style.display = isGradingMode ? 'none' : 'block';

  document.getElementById('contentListHeading').innerText = isGradingMode
    ? '逐項核對批改'
    : (isTrapEditMode ? '點選句子標記紅字重點' : (isPronounceEditMode ? '點選句子設定發音' : (isShuffleMode ? '默書內容（🔀 亂序中）' : '默書內容')));
  document.getElementById('contentListHint').innerText = isGradingMode
    ? '點 ✓ 正確 · 點 ✗ 錯字'
    : (textDisplayMode === 'hint' ? '輕點字面可偷睇 2 秒' : (textDisplayMode === 'meaning' ? '睇中文默寫英文 · 點 👁 偷睇' : '輕點黃字睇攻略 · ✍️筆順 · 🔤Phonics'));

  const voiceSelect = document.getElementById('voiceAccent');
  const accentText = voiceSelect.options[voiceSelect.selectedIndex]?.text.split(' ')[0] || '預設';
  const speed = document.getElementById('setupSpeed').value;
  const modeVal = document.getElementById('playMode').value;
  const delayVal = document.getElementById('setupDelay').value;
  const modeDesc = modeVal === 'auto'
    ? `自動默書 (${delayVal === 'smart' ? '⚡智能停頓' : delayVal + '秒'})`
    : '手動模式';
  document.getElementById('settingsSummaryText').innerText = `${modeDesc} · ${accentText} · ${speed}x`;

  const container = document.getElementById('sentenceCardList');
  container.innerHTML = '';

  activeSentenceIndices.forEach((realIdx, activePos) => {
    const sText = sentences[realIdx];
    if (sText === undefined) return;
    const cleanText = (typeof stripStarMarkup === 'function') ? stripStarMarkup(sText) : sText;

    const isActive = (!isGradingMode && !isPronounceEditMode && !isTrapEditMode && activePos === currentPlayingIndex);
    const grade = gradingResults[realIdx];
    const isHistMistake = mistakeSet.has(sText) || mistakeSet.has(cleanText);
    const customPronVal = pMap[sText] || pMap[cleanText];
    const hasChinese = /[\u4e00-\u9fff]/.test(cleanText);
    const hasEnglish = /[A-Za-z]{2,}/.test(cleanText);
    const meaning = getSentenceMeaning(sText);

    const extraClass = isGradingMode
      ? (grade === 'correct' ? 'grade-ok' : (grade === 'wrong' ? 'grade-wrong' : ''))
      : (isActive ? 'active' : '');

    let textInnerHtml = '';
    let textClass = 'sentence-text';
    let textClickAttr = '';

    if (textDisplayMode === 'hide' && !isGradingMode && !isPronounceEditMode && !isTrapEditMode) {
      textInnerHtml = escapeXml(cleanText);
      textClass += ' blur-text';
    } else if (textDisplayMode === 'meaning' && !isGradingMode && !isPronounceEditMode && !isTrapEditMode) {
      const zhLine = meaning
        ? `<div class="meaning-primary-prompt">${escapeXml(meaning)}</div>`
        : `<div class="meaning-primary-prompt empty">（未設中文解釋 · 請先按「🌐 中文解釋」）</div>`;
      textInnerHtml = `${zhLine}<div class="meaning-hidden-en" id="meaning-en-slot-${activePos}" onclick="event.stopPropagation(); peekMeaningModeEnglish(${activePos}, ${realIdx})">點擊 👁 偷睇英文 (2秒)</div>`;
    } else if (textDisplayMode === 'hint' && !isGradingMode && !isPronounceEditMode && !isTrapEditMode) {
      const meaningSub = meaning ? `<div class="sentence-meaning-sub">${escapeXml(meaning)}</div>` : '';
      textInnerHtml = `<span id="sentence-text-${activePos}">${buildHintMaskedHtml(cleanText, realIdx)}</span>${meaningSub}`;
      textClickAttr = `onclick="event.stopPropagation(); peekSentenceHint(${activePos}, ${realIdx})" title="點此偷睇 2 秒"`;
    } else {
      const mistakeTag = isHistMistake ? '<span class="mistake-dot-tag">曾錯</span>' : '';
      const pronTag = customPronVal ? `<span class="pronounce-dot-tag" onclick="event.stopPropagation(); openPronounceModal(${realIdx})">🗣️ 讀「${escapeXml(customPronVal)}」</span>` : '';
      const meaningSub = meaning ? `<div class="sentence-meaning-sub">${escapeXml(meaning)}</div>` : '';
      const mainHtml = (typeof renderSentenceWithStarsAndTraps === 'function')
        ? renderSentenceWithStarsAndTraps(sText)
        : renderTextWithTraps(cleanText);
      textInnerHtml = `${mainHtml}${mistakeTag}${pronTag}${meaningSub}`;
    }

    let rightControls = '';
    if (isGradingMode) {
      rightControls = `
        <div class="grade-btn-group">
          <button class="grade-btn ok ${grade === 'correct' ? 'selected' : ''}" onclick="event.stopPropagation(); markSentenceGrade(${realIdx}, 'correct')">✓</button>
          <button class="grade-btn wrong ${grade === 'wrong' ? 'selected' : ''}" onclick="event.stopPropagation(); markSentenceGrade(${realIdx}, 'wrong')">✗</button>
        </div>`;
    } else if (isTrapEditMode) {
      const trapCount = getSentenceTrapIndices(cleanText).length;
      rightControls = `<button class="btn ${trapCount > 0 ? 'btn-danger' : 'btn-soft-primary'} btn-sm" onclick="event.stopPropagation(); openTrapModal(${realIdx})">${trapCount > 0 ? `🖍️ 已標(${trapCount})` : '🖍️ 標記'}</button>`;
    } else if (isPronounceEditMode) {
      rightControls = `<button class="btn btn-soft-primary btn-sm" onclick="event.stopPropagation(); openPronounceModal(${realIdx})">🗣️ 修正</button>`;
    } else {
      const peekBtn = (textDisplayMode === 'hint')
        ? `<button class="mini-audio-btn" onclick="event.stopPropagation(); peekSentenceHint(${activePos}, ${realIdx})" title="偷睇 2 秒">👁</button>`
        : (textDisplayMode === 'meaning'
          ? `<button class="mini-audio-btn" onclick="event.stopPropagation(); peekMeaningModeEnglish(${activePos}, ${realIdx})" title="偷睇英文 2 秒">👁</button>`
          : '');
      const strokeBtn = (hasChinese && textDisplayMode === 'show')
        ? `<button class="mini-audio-btn" onclick="event.stopPropagation(); openStrokeModal(getSentences(currentDictation.content)[${realIdx}])" title="查筆順與描紅">✍️</button>`
        : '';
      const phonicsBtn = (hasEnglish && textDisplayMode === 'show')
        ? `<button class="mini-audio-btn" onclick="event.stopPropagation(); openPhonicsModal(getSentences(currentDictation.content)[${realIdx}])" title="Phonics 讀音拆字">🔤</button>`
        : '';
      rightControls = `
        <div class="sentence-card-actions">
          ${peekBtn}${strokeBtn}${phonicsBtn}
          <button class="mini-audio-btn" onclick="event.stopPropagation(); selectSentenceToPlaySlowly(${activePos})" title="逐字慢讀">🐌</button>
          <button class="mini-audio-btn" onclick="event.stopPropagation(); selectSentenceToPlay(${activePos})" title="正常朗讀">
            <svg class="icon icon-sm" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
          </button>
        </div>`;
    }

    container.innerHTML += `
      <div class="sentence-card ${extraClass}" id="sentence-card-${activePos}" onclick="handleSentenceCardClick(${activePos}, ${realIdx})">
        <div class="sentence-num">${activePos + 1}</div>
        <div class="${textClass}" ${textClickAttr}>${textInnerHtml}</div>
        ${rightControls}
      </div>`;
  });

  if (isGradingMode) updateGradingSummaryUI();

  if (scrollActiveIntoView && !isGradingMode) {
    document.getElementById(`sentence-card-${currentPlayingIndex}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function handleSentenceCardClick(activePos, realIdx) {
  if (isTrapEditMode) { openTrapModal(realIdx); return; }
  if (isPronounceEditMode) { openPronounceModal(realIdx); return; }
  selectSentenceToPlay(activePos);
}

// 🌫️ 四段遮蓋循環
async function cycleTextDisplayMode() {
  clearAllPeekTimers();
  if (textDisplayMode === 'show') {
    textDisplayMode = 'hint';
    resetHintMaskSeed();
    showToast('🌫️ 半遮蓋提示模式（輕點字面可偷睇 2 秒）');
  } else if (textDisplayMode === 'hint') {
    if (hasAnyMeaningForCurrent()) {
      textDisplayMode = 'meaning';
      showToast('🇭🇰 睇中文默英文模式（點 👁 可偷睇 2 秒）');
    } else {
      textDisplayMode = 'hide';
      showToast('🙈 已全部隱藏答案');
    }
  } else if (textDisplayMode === 'meaning') {
    textDisplayMode = 'hide';
    showToast('🙈 已全部隱藏答案');
  } else {
    if (await verifyParentPin('顯示答案')) {
      textDisplayMode = 'show';
      showToast('👁 已恢復全顯示');
    } else {
      return;
    }
  }
  updateDetailUI();
}

async function toggleTrapEditMode() {
  if (!isTrapEditMode) {
    if (textDisplayMode === 'hide' && !(await verifyParentPin('標記易錯陷阱字'))) return;
    if (isGradingMode) isGradingMode = false;
    if (isPronounceEditMode) isPronounceEditMode = false;
    if (isPlayingAuto) togglePlayPause();
    isTrapEditMode = true;
    showToast('🖍️ 點選任何一句即可標記紅字重點');
  } else {
    isTrapEditMode = false;
  }
  updateDetailUI();
}

async function togglePronounceEditMode() {
  if (!isPronounceEditMode) {
    if (textDisplayMode === 'hide' && !(await verifyParentPin('設定多音字發音'))) return;
    if (isGradingMode) isGradingMode = false;
    if (isTrapEditMode) isTrapEditMode = false;
    if (isPlayingAuto) togglePlayPause();
    isPronounceEditMode = true;
    showToast('🗣️ 點選任何一句即可修改發音');
  } else {
    isPronounceEditMode = false;
  }
  updateDetailUI();
}

// 🔀 亂序抽默
function toggleShuffleMode() {
  if (!currentDictation || activeSentenceIndices.length <= 1) { showToast('至少需要 2 項內容才可亂序'); return; }
  if (isPlayingAuto) togglePlayPause();
  stopAudio();

  isShuffleMode = !isShuffleMode;
  if (isShuffleMode) {
    const prevOrder = activeSentenceIndices.join(',');
    for (let attempt = 0; attempt < 5; attempt++) {
      for (let i = activeSentenceIndices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [activeSentenceIndices[i], activeSentenceIndices[j]] = [activeSentenceIndices[j], activeSentenceIndices[i]];
      }
      if (activeSentenceIndices.join(',') !== prevOrder) break;
    }
    showToast('🔀 已隨機打亂默書次序');
  } else {
    activeSentenceIndices.sort((a, b) => a - b);
    showToast('📋 已恢復原有順序');
  }
  currentPlayingIndex = 0;
  updateDetailUI(true);
}

// 📝 核對批改與錯字重練
async function toggleGradingMode() {
  if (!currentDictation) return;
  if (!isGradingMode) {
    if (textDisplayMode === 'hide') {
      const ok = await verifyParentPin('進入核對批改');
      if (!ok) return;
      textDisplayMode = 'show';
    }
    if (isPronounceEditMode) isPronounceEditMode = false;
    if (isTrapEditMode) isTrapEditMode = false;
    if (isPlayingAuto) togglePlayPause();
    stopAudio();
    isGradingMode = true;
    gradingResults = {};
    updateDetailUI();
    showToast('📝 請為每句標記 ✓ 或 ✗');
  } else {
    isGradingMode = false;
    updateDetailUI();
  }
}

function markSentenceGrade(realIdx, status) {
  if (gradingResults[realIdx] === status) delete gradingResults[realIdx];
  else gradingResults[realIdx] = status;
  updateDetailUI();
}

function markAllRemainingCorrect() {
  activeSentenceIndices.forEach(realIdx => {
    if (!gradingResults[realIdx]) gradingResults[realIdx] = 'correct';
  });
  updateDetailUI();
}

function updateGradingSummaryUI() {
  const total = activeSentenceIndices.length;
  let correct = 0, wrong = 0;
  activeSentenceIndices.forEach(idx => {
    if (gradingResults[idx] === 'correct') correct++;
    else if (gradingResults[idx] === 'wrong') wrong++;
  });
  const graded = correct + wrong;
  const pct = graded > 0 ? Math.round((correct / total) * 100) : 0;

  document.getElementById('gradingStatsText').innerText = `已批改 ${graded}/${total} · 正確 ${correct} · 錯字 ${wrong}（得分 ${pct}%）`;
  const retryBtn = document.getElementById('btnRetryMistakes');
  retryBtn.disabled = (wrong === 0);
  retryBtn.innerText = `🎯 只重默錯字 (${wrong})`;
}

function finishGrading(retryWrongOnly = false) {
  if (!currentDictation) return;
  const sentences = getSentences(currentDictation.content);
  const wrongIndices = [];
  let correctCount = 0;

  const mistakeSet = new Set(currentDictation.mistakes || []);
  activeSentenceIndices.forEach(realIdx => {
    const txt = sentences[realIdx];
    if (!txt) return;
    const clean = (typeof stripStarMarkup === 'function') ? stripStarMarkup(txt) : txt;
    if (gradingResults[realIdx] === 'wrong') {
      wrongIndices.push(realIdx);
      mistakeSet.add(clean);
    } else if (gradingResults[realIdx] === 'correct') {
      correctCount++;
      mistakeSet.delete(txt);
      mistakeSet.delete(clean);
    }
  });

  currentDictation.mistakes = Array.from(mistakeSet);
  const gradedCount = correctCount + wrongIndices.length;
  if (gradedCount > 0) {
    currentDictation.lastScore = {
      correct: correctCount,
      total: activeSentenceIndices.length,
      date: getLocalDateStr()
    };
  }
  persistDictations();
  renderList();

  isGradingMode = false;
  gradingResults = {};

  if (retryWrongOnly && wrongIndices.length > 0) {
    activeSentenceIndices = wrongIndices;
    isShuffleMode = false;
    currentPlayingIndex = 0;
    textDisplayMode = 'hide';
    updateDetailUI(true);
    showToast(`🎯 已抽出 ${wrongIndices.length} 個錯字，準備重默！`);
  } else {
    updateDetailUI();
    if (gradedCount > 0) {
      triggerDictationCelebration({
        wordCount: activeSentenceIndices.length,
        source: 'grading',
        score: { correct: correctCount, total: activeSentenceIndices.length }
      });
    } else {
      showToast('已結束批改模式');
    }
  }
}

function practiceHistoricalMistakes() {
  if (!currentDictation) return;
  const indices = getHistoricalMistakeIndices(currentDictation);
  if (indices.length === 0) { showToast('目前沒有待重練的錯字'); return; }
  if (isPlayingAuto) togglePlayPause();
  stopAudio();
  activeSentenceIndices = indices;
  isShuffleMode = false;
  currentPlayingIndex = 0;
  updateDetailUI(true);
  showToast(`🔥 已載入 ${indices.length} 個歷史錯字`);
}

// ===== 封存與刪除 =====
async function toggleArchiveCurrentDictation() {
  if (!currentDictation) return;
  document.getElementById('headerDropdown').classList.remove('active');
  currentDictation.archived = !currentDictation.archived;
  persistDictations();
  renderList();
  showToast(currentDictation.archived ? '📦 已封存至「已封存」分頁' : '📤 已移回主清單');
  if (currentDictation.archived) showPage('home-screen');
  else updateDetailUI();
}

// ===== 播放控制 =====
function setCountdownBar(percent, visible) {
  const wrap = document.getElementById('countdownBarWrap');
  const fill = document.getElementById('countdownBarFill');
  if (!wrap || !fill) return;
  wrap.style.display = visible ? 'block' : 'none';
  if (visible) fill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
}
function updatePlayBtnUI(isPlaying) {
  const btn = document.getElementById('mainPlayBtn');
  if (!btn) return;
  btn.innerHTML = isPlaying ? PAUSE_ICON_SVG : PLAY_ICON_SVG;
  btn.classList.toggle('playing', isPlaying);
}
function selectSentenceToPlay(pos) {
  if (isGradingMode) { currentPlayingIndex = pos; playCurrentSentence(false); return; }
  unlockAudioEngine();
  if (isPlayingAuto) togglePlayPause();
  currentPlayingIndex = pos;
  updateDetailUI(false);
  playCurrentSentence(false);
}
function selectSentenceToPlaySlowly(pos) {
  unlockAudioEngine();
  if (isPlayingAuto) togglePlayPause();
  currentPlayingIndex = pos;
  updateDetailUI(false);
  playCurrentSentence(true);
}
function prevSentence() {
  unlockAudioEngine();
  if (activeSentenceIndices.length === 0) return;
  if (isPlayingAuto) { forcePrevInAuto = true; stopAudio(); return; }
  currentPlayingIndex = (currentPlayingIndex > 0) ? currentPlayingIndex - 1 : activeSentenceIndices.length - 1;
  updateDetailUI(true);
  playCurrentSentence(false);
}
function nextSentence() {
  unlockAudioEngine();
  if (activeSentenceIndices.length === 0) return;
  if (isPlayingAuto) { forceNextInAuto = true; stopAudio(); return; }
  currentPlayingIndex = (currentPlayingIndex < activeSentenceIndices.length - 1) ? currentPlayingIndex + 1 : 0;
  updateDetailUI(true);
  playCurrentSentence(false);
}
function togglePlayPause() {
  unlockAudioEngine();
  if (document.getElementById('playMode').value === 'auto') {
    if (isPlayingAuto) {
      isPlayingAuto = false; stopAudio(); releaseWakeLock(); setCountdownBar(0, false); updatePlayBtnUI(false); setStatusText('已暫停自動播放');
    } else {
      if (activeSentenceIndices.length === 0) return;
      isPlayingAuto = true; updatePlayBtnUI(true); runAutoPlayLoop();
    }
  } else {
    if (activeSentenceIndices.length === 0) return;
    playCurrentSentence(false);
  }
}

// ===== 🎯 專注大按鈕模式 =====
function isFocusModeActive() { return document.getElementById('focusModeOverlay')?.classList.contains('active'); }
function openFocusMode() {
  if (!currentDictation || activeSentenceIndices.length === 0) return;
  if (isGradingMode) isGradingMode = false;
  if (isPronounceEditMode) isPronounceEditMode = false;
  if (isTrapEditMode) isTrapEditMode = false;
  if (isPlayingAuto) { isPlayingAuto = false; stopAudio(); updatePlayBtnUI(false); }
  unlockAudioEngine();
  requestWakeLock();
  document.getElementById('focusModeOverlay').classList.add('active');
  updateFocusUI();
  playCurrentSentence(false);
}
function closeFocusMode(goToGrading = false) {
  stopAudio();
  releaseWakeLock();
  document.getElementById('focusModeOverlay').classList.remove('active');
  updateDetailUI(true);
  if (goToGrading) toggleGradingMode();
}
function updateFocusUI() {
  if (!currentDictation) return;
  const total = activeSentenceIndices.length;
  const cur = currentPlayingIndex + 1;
  const isLast = (currentPlayingIndex >= total - 1);

  document.getElementById('focusTitle').innerText = currentDictation.title;
  document.getElementById('focusProgressSub').innerText = `第 ${cur} / ${total} 項`;
  document.getElementById('focusNumberBig').innerText = `${cur}`;
  document.getElementById('focusProgressFill').style.width = `${Math.round((cur / total) * 100)}%`;
  document.getElementById('focusShuffleBadge').style.display = isShuffleMode ? 'inline-flex' : 'none';

  const nextBtn = document.getElementById('focusNextBtn');
  nextBtn.classList.toggle('finish', isLast);
  document.getElementById('focusNextIcon').innerText = isLast ? '🎉' : '⏭';
  document.getElementById('focusNextText').innerText = isLast ? '完成打卡' : '下一句';
  document.getElementById('focusNextHint').innerText = isLast ? '最後一句 · 完成慶祝' : 'Enter / → 鍵';
}
function focusReplay(isSlow = false) { unlockAudioEngine(); playCurrentSentence(isSlow); }
function focusPrev() {
  unlockAudioEngine();
  if (currentPlayingIndex > 0) { currentPlayingIndex--; updateFocusUI(); playCurrentSentence(false); }
  else showToast('已經係第一句');
}
function focusNext() {
  unlockAudioEngine();
  if (currentPlayingIndex < activeSentenceIndices.length - 1) {
    currentPlayingIndex++;
    updateFocusUI();
    playCurrentSentence(false);
  } else {
    const count = activeSentenceIndices.length;
    closeFocusMode(false);
    triggerDictationCelebration({ wordCount: count, source: 'focus' });
  }
}

document.addEventListener('keydown', (e) => {
  if (!isFocusModeActive() || document.querySelector('.modal.active')) return;
  if (e.code === 'Space' || e.key === 'r' || e.key === 'R') { e.preventDefault(); focusReplay(false); }
  else if (e.code === 'Enter' || e.code === 'ArrowRight') { e.preventDefault(); focusNext(); }
  else if (e.code === 'ArrowLeft') { e.preventDefault(); focusPrev(); }
  else if (e.code === 'Escape') { e.preventDefault(); closeFocusMode(false); }
});

// ===== 權限保護動作 =====
async function checkAndOpenSentenceSelection() {
  if (textDisplayMode === 'hide' && !(await verifyParentPin('更改溫習範圍'))) return;
  openSentenceSelection();
}
async function editCurrentDictation() {
  if (!currentDictation) return;
  document.getElementById('headerDropdown').classList.remove('active');
  if (textDisplayMode === 'hide' && !(await verifyParentPin('編輯默書'))) return;
  openEditScreen(currentDictation.id);
}
async function deleteCurrentDictation() {
  if (!currentDictation) return;
  document.getElementById('headerDropdown').classList.remove('active');
  const ok = await showConfirm('刪除默書', `確定要刪除「${currentDictation.title}」嗎？此操作無法復原。`, '刪除', true);
  if (ok) {
    dictations = dictations.filter(d => String(d.id) !== String(currentDictation.id));
    persistDictations();
    renderList();
    showPage('home-screen');
    showToast('已刪除默書');
  }
}

// ===== 句子勾選頁 =====
function openSentenceSelection() {
  tempSelectedIndices = [...activeSentenceIndices].sort((a, b) => a - b);
  renderSelectionList();
  showPage('select-screen');
}
function renderSelectionList() {
  const sentences = getSentences(currentDictation.content);
  document.getElementById('selectionSubTitle').innerText = `已選 ${tempSelectedIndices.length}/${sentences.length} 項`;
  document.getElementById('startPracticeBtn').innerText = `開始練習 (${tempSelectedIndices.length} 項)`;
  const container = document.getElementById('selectListContainer');
  container.innerHTML = '';
  sentences.forEach((sText, idx) => {
    const checked = tempSelectedIndices.includes(idx);
    const clean = (typeof stripStarMarkup === 'function') ? stripStarMarkup(sText) : sText;
    container.innerHTML += `
      <div class="select-item-card" onclick="toggleSelectSentence(${idx})">
        <div class="select-num-badge">${idx + 1}</div>
        <div style="flex:1; font-size:16px; white-space:pre-wrap; word-break:break-word; line-height:1.5; color:var(--text);">${escapeXml(clean)}</div>
        <input type="checkbox" ${checked ? 'checked' : ''} onclick="event.stopPropagation(); toggleSelectSentence(${idx});">
      </div>`;
  });
}
function toggleSelectSentence(idx) {
  if (tempSelectedIndices.includes(idx)) tempSelectedIndices = tempSelectedIndices.filter(i => i !== idx);
  else { tempSelectedIndices.push(idx); tempSelectedIndices.sort((a, b) => a - b); }
  renderSelectionList();
}
function selectAllSentences(select) {
  const sentences = getSentences(currentDictation.content);
  tempSelectedIndices = select ? sentences.map((_, i) => i) : [];
  renderSelectionList();
}
function selectRandomSentences(count) {
  const sentences = getSentences(currentDictation.content);
  const indices = sentences.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  tempSelectedIndices = indices.slice(0, Math.min(count, indices.length)).sort((a, b) => a - b);
  renderSelectionList();
}
function confirmSentenceSelection() {
  if (tempSelectedIndices.length === 0) { showToast('請至少勾選一個項目'); return; }
  activeSentenceIndices = [...tempSelectedIndices];
  isShuffleMode = false;
  currentPlayingIndex = 0;
  updateDetailUI();
  showPage('detail-screen');
}
function cancelSentenceSelection() { showPage('detail-screen'); }

// ===== 新增 / 編輯默書 =====
function openEditScreen(id) {
  if (id) {
    const dic = dictations.find(d => String(d.id) === String(id));
    if (!dic) return;
    document.getElementById('editScreenTitle').innerText = '編輯默書';
    document.getElementById('editId').value = dic.id;
    document.getElementById('editTitle').value = dic.title;
    document.getElementById('editLang').value = dic.lang || 'zh';
    document.getElementById('editContent').value = dic.content;
  } else {
    document.getElementById('editScreenTitle').innerText = '新增默書';
    document.getElementById('editId').value = '';
    document.getElementById('editTitle').value = '默書 ' + getLocalDateStr();
    document.getElementById('editLang').value = 'zh';
    document.getElementById('editContent').value = '';
  }
  document.getElementById('ocrStatus').innerText = '';
  showPage('edit-screen');
}

function saveDictation() {
  const id = document.getElementById('editId').value;
  const title = document.getElementById('editTitle').value.trim();
  const lang = document.getElementById('editLang').value;
  const content = document.getElementById('editContent').value.trim();
  if (!title || !content) { showToast('⚠️ 請輸入標題與默書內容'); return; }

  if (id) {
    const index = dictations.findIndex(d => String(d.id) === String(id));
    if (index !== -1) {
      dictations[index] = { ...dictations[index], id: parseInt(id), title, lang, content };
    }
  } else {
    dictations.unshift({ id: Date.now(), title, lang, content, mistakes: [], archived: false, pronunciationMap: {}, meaningMap: {}, trapMap: {}, guideMap: {}, guideMastered: [] });
  }

  persistDictations();
  renderList();
  showToast('✅ 已儲存默書');
  openDetailScreen(id ? parseInt(id) : dictations[0].id);
}
