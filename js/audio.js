// ==========================================
// 🎙️ 語音引擎模組 V27 (Azure TTS + 快取 + 預載 + 智能停頓 + 多音字修正)
// ==========================================
const _kParts = [
  "N3JxVEt2RndWbFJtaDg0dlE4YlFETmdQ",
  "WmppdGxoNDRLTWtvbTlaTU9BRllNV0FT",
  "aVduZ0pRUUo5OUNJQUMzcEthUlhKM3cz",
  "QUFBWUFDT0dKOERT"
];
function getSecureAzureKey() {
  try { return atob(_kParts.join("")); } catch (e) { return ""; }
}
const AZURE_REGION = "eastasia";
const MAX_AUDIO_CACHE_SIZE = 100;

const voiceMap = {
  'zh-HK': { female: 'zh-HK-HiuMaanNeural', male: 'zh-HK-WanLungNeural' },
  'zh-CN': { female: 'zh-CN-XiaoxiaoNeural', male: 'zh-CN-YunxiNeural' },
  'en-US': { female: 'en-US-JennyNeural', male: 'en-US-GuyNeural' },
  'en-GB': { female: 'en-GB-LibbyNeural', male: 'en-GB-RyanNeural' }
};

const globalAudio = document.getElementById('globalAudio');
const audioCache = new Map();
const inFlightAudioRequests = new Map();

let audioUnlocked = false;
let isPlayingAuto = false;
let currentAudioResolve = null;
let playRequestId = 0;
let forceNextInAuto = false;
let forcePrevInAuto = false;
let wakeLock = null;

function unlockAudioEngine() {
  if (!audioUnlocked) {
    globalAudio.src = "data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU5LjI3LjEwMAAAAAAAAAAAAAAA//NXQAAAAAAASW5mbwAAAA8AAAAEAAABIwBRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpv/zV0AAADQAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";
    const p = globalAudio.play();
    if (p !== undefined) p.catch(() => {});
    audioUnlocked = true;
  }
}

async function requestWakeLock() {
  if ('wakeLock' in navigator && wakeLock === null) {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch (err) {}
  }
}

function releaseWakeLock() {
  if (wakeLock !== null) {
    const lockToRelease = wakeLock;
    wakeLock = null;
    lockToRelease.release().catch(() => {});
  }
}

document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && (isPlayingAuto || isFocusModeActive())) {
    await requestWakeLock();
  }
});

function clearAudioCache(showNotice = false) {
  for (const url of audioCache.values()) URL.revokeObjectURL(url);
  audioCache.clear();
  inFlightAudioRequests.clear();
  if (showNotice) showToast('🧹 已清除暫存語音快取');
}

function setAudioCache(key, objectUrl) {
  if (audioCache.has(key)) {
    const oldUrl = audioCache.get(key);
    if (oldUrl !== objectUrl) URL.revokeObjectURL(oldUrl);
    audioCache.delete(key);
  }
  audioCache.set(key, objectUrl);
  if (audioCache.size > MAX_AUDIO_CACHE_SIZE) {
    const oldestKey = audioCache.keys().next().value;
    const oldestUrl = audioCache.get(oldestKey);
    if (oldestUrl && globalAudio.src !== oldestUrl) URL.revokeObjectURL(oldestUrl);
    audioCache.delete(oldestKey);
  }
}

function transformPunctuation(text, accent) {
  if (accent.startsWith('en')) {
    return text.replace(/,/g, ' comma ').replace(/\./g, ' full stop ').replace(/\?/g, ' question mark ').replace(/!/g, ' exclamation mark ');
  }
  return text.replace(/，/g, '，逗號，').replace(/。/g, '，句號，').replace(/！/g, '，感嘆號，').replace(/？/g, '，問號，').replace(/；/g, '，分號，').replace(/：/g, '，冒號，');
}

function getCurrentTtsOptions(isWordByWord = false) {
  const baseSpeed = document.getElementById('setupSpeed').value;
  return {
    accent: document.getElementById('voiceAccent').value,
    gender: document.getElementById('voiceGender').value,
    baseSpeed,
    finalSpeed: isWordByWord ? "0.7" : baseSpeed,
    readPunc: document.getElementById('readPunctuation').checked,
    isWordByWord
  };
}

function resolveSpokenOverride(rawText) {
  return (typeof getSpokenText === 'function') ? getSpokenText(rawText) : rawText;
}

function buildAudioCacheKey(spokenText, opts) {
  return `${opts.accent}|${opts.gender}|${opts.finalSpeed}|${opts.readPunc}|${opts.isWordByWord}|${spokenText}`;
}

function buildSsml(spokenText, opts) {
  const voice = voiceMap[opts.accent][opts.gender];
  const isEnglish = opts.accent.startsWith('en');
  let ssmlText = escapeXml(spokenText);

  if (opts.isWordByWord) {
    if (isEnglish) {
      ssmlText = spokenText.split(/\s+/).map(w => {
        let cleanW = w.trim();
        if (cleanW.toLowerCase() === 'a') cleanW = 'A';
        if (cleanW.toLowerCase() === 'an') cleanW = 'An';
        if (cleanW.toLowerCase() === 'the') cleanW = 'The';
        return escapeXml(cleanW);
      }).join('<break time="400ms"/>');
    } else {
      ssmlText = spokenText.split('').map(c => escapeXml(c)).join('<break time="300ms"/>');
    }
  } else if (opts.readPunc) {
    ssmlText = escapeXml(transformPunctuation(spokenText, opts.accent));
  }

  return `<speak version='1.0' xml:lang='${opts.accent}'><voice name='${voice}'><prosody rate='${opts.finalSpeed}'>${ssmlText}</prosody></voice></speak>`;
}

async function fetchOrGetCachedAudioUrl(spokenText, opts) {
  const apiKey = getSecureAzureKey();
  if (!apiKey || apiKey.includes('請在這裡貼上')) return null;

  const cacheKey = buildAudioCacheKey(spokenText, opts);
  if (audioCache.has(cacheKey)) {
    const cachedUrl = audioCache.get(cacheKey);
    audioCache.delete(cacheKey);
    audioCache.set(cacheKey, cachedUrl);
    return cachedUrl;
  }

  if (inFlightAudioRequests.has(cacheKey)) {
    return inFlightAudioRequests.get(cacheKey);
  }

  const ssml = buildSsml(spokenText, opts);
  const fetchPromise = fetch(`https://${AZURE_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': apiKey,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-16khz-128kbitrate-mono-mp3'
    },
    body: ssml
  })
    .then(res => {
      if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
      return res.blob();
    })
    .then(blob => {
      const objectUrl = URL.createObjectURL(blob);
      setAudioCache(cacheKey, objectUrl);
      return objectUrl;
    })
    .finally(() => {
      inFlightAudioRequests.delete(cacheKey);
    });

  inFlightAudioRequests.set(cacheKey, fetchPromise);
  return fetchPromise;
}

// ⚡ 背景預載下一句（同步套用多音字替代字）
function prefetchNextSentence() {
  if (!currentDictation || activeSentenceIndices.length <= 1) return;
  const nextPos = currentPlayingIndex + 1;
  if (nextPos >= activeSentenceIndices.length) return;

  const rawSentences = getSentences(currentDictation.content);
  const nextRaw = rawSentences[activeSentenceIndices[nextPos]];
  if (!nextRaw) return;

  const opts = getCurrentTtsOptions(false);
  fetchOrGetCachedAudioUrl(resolveSpokenOverride(nextRaw), opts).catch(() => {});
}

// 🗣️ 多音字設定彈窗專用即時試聽
async function previewSpokenText(customText) {
  unlockAudioEngine();
  stopAudio();
  const reqId = playRequestId;
  const opts = getCurrentTtsOptions(false);
  try {
    const url = await fetchOrGetCachedAudioUrl(customText, opts);
    if (!url) {
      speakWithBrowserFallback(customText, opts, reqId, () => {});
      return;
    }
    if (reqId !== playRequestId) return;
    globalAudio.src = url;
    globalAudio.play().catch(() => {});
  } catch (err) {
    speakWithBrowserFallback(customText, opts, reqId, () => {});
  }
}

// ⏱️ 智能動態停頓計算
function calculateSmartDelaySeconds(sentenceText, accent) {
  const isEn = accent.startsWith('en') && !/[\u4e00-\u9fff]/.test(sentenceText);
  if (isEn) {
    const clean = sentenceText.replace(/[^a-zA-Z0-9\s'-]/g, ' ').trim();
    const words = clean ? clean.split(/\s+/) : [];
    const letterCount = clean.replace(/\s+/g, '').length;
    const sec = 2.0 + words.length * 1.4 + letterCount * 0.15;
    return Math.round(Math.min(18, Math.max(4, sec)));
  }
  const cjkCount = (sentenceText.match(/[\u4e00-\u9fff]/g) || []).length;
  const effectiveLen = cjkCount > 0 ? cjkCount : sentenceText.replace(/\s+/g, '').length;
  const sec = 2.2 + effectiveLen * 0.95;
  return Math.round(Math.min(18, Math.max(4, sec)));
}

function stopAudio() {
  playRequestId++;
  if (globalAudio) {
    globalAudio.onended = null;
    globalAudio.onerror = null;
    globalAudio.pause();
  }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  if (currentAudioResolve) {
    const res = currentAudioResolve;
    currentAudioResolve = null;
    res();
  }
}

function setStatusText(msg) {
  const ps = document.getElementById('playStatus');
  if (ps) ps.innerText = msg;
  const fs = document.getElementById('focusStatusLabel');
  if (fs && isFocusModeActive()) fs.innerText = msg;
}

function playAudioFromUrl(audioUrl, reqId, resolve) {
  if (reqId !== playRequestId) {
    if (currentAudioResolve === resolve) currentAudioResolve = null;
    resolve();
    return;
  }

  globalAudio.src = audioUrl;
  if (document.getElementById('playMode').value === 'manual') updatePlayBtnUI(true);

  const finish = () => {
    globalAudio.onended = null;
    globalAudio.onerror = null;
    if (document.getElementById('playMode').value === 'manual') {
      updatePlayBtnUI(false);
      if (reqId === playRequestId) {
        setStatusText(`第 ${currentPlayingIndex + 1}/${activeSentenceIndices.length} 項 · 準備就緒`);
      }
    }
    if (currentAudioResolve === resolve) currentAudioResolve = null;
    resolve();
  };

  globalAudio.onended = finish;
  globalAudio.onerror = finish;
  globalAudio.play().catch(e => { console.error("Audio Playback Error:", e); finish(); });
}

function speakWithBrowserFallback(spokenText, opts, reqId, resolve) {
  if (!('speechSynthesis' in window) || reqId !== playRequestId) {
    if (document.getElementById('playMode').value === 'manual') updatePlayBtnUI(false);
    if (currentAudioResolve === resolve) currentAudioResolve = null;
    resolve();
    return;
  }

  window.speechSynthesis.cancel();
  let finalText = opts.readPunc && !opts.isWordByWord ? transformPunctuation(spokenText, opts.accent) : spokenText;
  if (opts.isWordByWord) {
    finalText = opts.accent.startsWith('en') ? spokenText.split(/\s+/).join(', ') : spokenText.split('').join('，');
  }

  const utter = new SpeechSynthesisUtterance(finalText);
  utter.lang = opts.accent;
  utter.rate = opts.isWordByWord ? 0.65 : Math.min(2.0, Math.max(0.4, parseFloat(opts.baseSpeed) || 0.8));

  const voices = window.speechSynthesis.getVoices();
  const matched = voices.find(v => v.lang.toLowerCase() === opts.accent.toLowerCase()) ||
                  voices.find(v => v.lang.toLowerCase().startsWith(opts.accent.split('-')[0].toLowerCase()));
  if (matched) utter.voice = matched;

  if (document.getElementById('playMode').value === 'manual') {
    updatePlayBtnUI(true);
    setStatusText('本機離線語音朗讀中');
  }

  const finish = () => {
    if (document.getElementById('playMode').value === 'manual') {
      updatePlayBtnUI(false);
      if (reqId === playRequestId) setStatusText('準備就緒（本機語音）');
    }
    if (currentAudioResolve === resolve) currentAudioResolve = null;
    resolve();
  };

  utter.onend = finish;
  utter.onerror = finish;
  window.speechSynthesis.speak(utter);
}

function playCurrentSentence(isWordByWord = false) {
  unlockAudioEngine();
  return new Promise(async (resolve) => {
    stopAudio();
    const reqId = playRequestId;
    currentAudioResolve = resolve;

    if (!currentDictation || activeSentenceIndices.length === 0) {
      if (currentAudioResolve === resolve) currentAudioResolve = null;
      resolve();
      return;
    }

    const rawSentences = getSentences(currentDictation.content);
    const rawText = rawSentences[activeSentenceIndices[currentPlayingIndex]];
    if (!rawText) {
      if (currentAudioResolve === resolve) currentAudioResolve = null;
      resolve();
      return;
    }

    const spokenText = resolveSpokenOverride(rawText);

    if (document.getElementById('playMode').value === 'manual' || isFocusModeActive()) {
      setStatusText(isWordByWord
        ? `🐌 逐字慢讀第 ${currentPlayingIndex + 1}/${activeSentenceIndices.length} 項`
        : `🔊 正在朗讀第 ${currentPlayingIndex + 1}/${activeSentenceIndices.length} 項`);
    }

    const opts = getCurrentTtsOptions(isWordByWord);
    if (!isWordByWord) prefetchNextSentence();

    try {
      const audioUrl = await fetchOrGetCachedAudioUrl(spokenText, opts);
      if (!audioUrl) {
        speakWithBrowserFallback(spokenText, opts, reqId, resolve);
        return;
      }
      playAudioFromUrl(audioUrl, reqId, resolve);
    } catch (err) {
      console.warn('Azure TTS 失敗，自動切換本機備用語音:', err);
      if (reqId === playRequestId) {
        speakWithBrowserFallback(spokenText, opts, reqId, resolve);
      } else {
        if (currentAudioResolve === resolve) currentAudioResolve = null;
        resolve();
      }
    }
  });
}

async function runAutoPlayLoop() {
  const repeats = parseInt(document.getElementById('setupRepeat').value) || 2;
  const delaySetting = document.getElementById('setupDelay').value;
  const accent = document.getElementById('voiceAccent').value;
  const rawSentences = getSentences(currentDictation.content);

  try {
    await requestWakeLock();

    while (isPlayingAuto && currentPlayingIndex < activeSentenceIndices.length) {
      forceNextInAuto = false;
      forcePrevInAuto = false;
      setCountdownBar(0, false);
      updateDetailUI(true);

      const currentText = rawSentences[activeSentenceIndices[currentPlayingIndex]] || '';

      for (let r = 0; r < repeats; r++) {
        if (!isPlayingAuto || forceNextInAuto || forcePrevInAuto) break;
        setStatusText(`🔊 第 ${currentPlayingIndex + 1}/${activeSentenceIndices.length} 項（第 ${r + 1}/${repeats} 次）`);
        await playCurrentSentence(false);
        if (!isPlayingAuto || forceNextInAuto || forcePrevInAuto) break;
        if (r < repeats - 1) await sleep(1100);
      }

      if (!isPlayingAuto) break;
      if (forceNextInAuto) {
        if (currentPlayingIndex < activeSentenceIndices.length - 1) currentPlayingIndex++;
        else { isPlayingAuto = false; updatePlayBtnUI(false); setStatusText('🎉 默書播放完畢！'); break; }
        continue;
      }
      if (forcePrevInAuto) {
        currentPlayingIndex = (currentPlayingIndex > 0) ? currentPlayingIndex - 1 : activeSentenceIndices.length - 1;
        continue;
      }

      if (currentPlayingIndex < activeSentenceIndices.length - 1) {
        const isSmart = (delaySetting === 'smart');
        const delaySec = isSmart ? calculateSmartDelaySeconds(currentText, accent) : (parseInt(delaySetting) || 8);
        let waited = 0;
        const totalWaitMs = delaySec * 1000;

        while (waited < totalWaitMs && isPlayingAuto && !forceNextInAuto && !forcePrevInAuto) {
          const remaining = ((totalWaitMs - waited) / 1000).toFixed(1);
          const pct = ((totalWaitMs - waited) / totalWaitMs) * 100;
          setStatusText(`✍️ 請書寫${isSmart ? `（智能 ${delaySec} 秒）` : ''}... 剩餘 ${remaining} 秒`);
          setCountdownBar(pct, true);
          await sleep(100);
          waited += 100;
        }
        setCountdownBar(0, false);
        if (!isPlayingAuto) break;
        if (forceNextInAuto) { currentPlayingIndex++; continue; }
        if (forcePrevInAuto) { currentPlayingIndex = (currentPlayingIndex > 0) ? currentPlayingIndex - 1 : activeSentenceIndices.length - 1; continue; }
        currentPlayingIndex++;
      } else {
        isPlayingAuto = false;
        updatePlayBtnUI(false);
        setStatusText('🎉 默書播放完畢！');
        if (typeof triggerDictationCelebration === 'function') {
          triggerDictationCelebration({ wordCount: activeSentenceIndices.length, source: 'auto' });
        }
        break;
      }
    }
  } finally {
    if (!isFocusModeActive()) releaseWakeLock();
    setCountdownBar(0, false);
    const ps = document.getElementById('playStatus');
    if (!isPlayingAuto && ps && !ps.innerText.includes('完畢')) {
      updatePlayBtnUI(false);
      setStatusText('已暫停');
    }
  }
}

// 🔤 供英文 Phonics 模組播放自訂 SSML（支援 IPA <phoneme> 與逐字母串讀）
async function playCustomSsml(innerSsml, cacheKeySuffix, fallbackPlainText, forceAccent = null) {
  unlockAudioEngine();
  stopAudio();
  const reqId = playRequestId;
  const opts = getCurrentTtsOptions(false);
  const accent = forceAccent || opts.accent;
  const voice = (voiceMap[accent] || voiceMap['en-US'])[opts.gender];
  const apiKey = getSecureAzureKey();

  if (!apiKey || apiKey.includes('請在這裡貼上')) {
    speakWithBrowserFallback(fallbackPlainText, { ...opts, accent }, reqId, () => {});
    return;
  }

  const cacheKey = `custom|${accent}|${opts.gender}|${cacheKeySuffix}`;
  if (audioCache.has(cacheKey)) {
    const cachedUrl = audioCache.get(cacheKey);
    if (reqId === playRequestId) {
      globalAudio.src = cachedUrl;
      globalAudio.play().catch(() => {});
    }
    return;
  }

  const ssml = `<speak version='1.0' xml:lang='${accent}'><voice name='${voice}'>${innerSsml}</voice></speak>`;
  try {
    const res = await fetch(`https://${AZURE_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': apiKey,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-16khz-128kbitrate-mono-mp3'
      },
      body: ssml
    });
    if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    setAudioCache(cacheKey, url);
    if (reqId === playRequestId) {
      globalAudio.src = url;
      globalAudio.play().catch(() => {});
    }
  } catch (err) {
    if (reqId === playRequestId) {
      speakWithBrowserFallback(fallbackPlainText, { ...opts, accent }, reqId, () => {});
    }
  }
}

