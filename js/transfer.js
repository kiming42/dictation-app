// ==========================================
// 📡 PeerJS 6 位數字碼點對點即時直傳模組 (V34 穩定握手＋診斷版)
// ==========================================
const PEER_ID_PREFIX = 'hk-dic-p2p-v31-';
const PEER_ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ]
};

let activeTransferPeer = null;
let activeTransferConn = null;
let transferRecvTimeout = null;
let transferReadyInterval = null;
let transferMode = 'send';       // 'send' | 'receive'
let transferScope = 'batch';     // 'single' | 'batch'
let transferItemsToSend = [];
let transferCompleted = false;
let peerIdRetryCount = 0;

function cleanupTransferPeer() {
  if (transferRecvTimeout) {
    clearTimeout(transferRecvTimeout);
    transferRecvTimeout = null;
  }
  if (transferReadyInterval) {
    clearInterval(transferReadyInterval);
    transferReadyInterval = null;
  }
  if (activeTransferConn) {
    try { activeTransferConn.close(); } catch (e) {}
    activeTransferConn = null;
  }
  if (activeTransferPeer) {
    try { activeTransferPeer.destroy(); } catch (e) {}
    activeTransferPeer = null;
  }
}

window.addEventListener('beforeunload', cleanupTransferPeer);

function sanitizeDictationForTransfer(d) {
  return {
    title: String(d.title || '').trim(),
    lang: d.lang || 'zh',
    content: String(d.content || '').trim(),
    meaningMap: d.meaningMap || {},
    trapMap: d.trapMap || {},
    pronunciationMap: d.pronunciationMap || {},
    guideMap: d.guideMap || {}
  };
}

function buildTransferPayloadItems() {
  if (transferScope === 'single' && currentDictation) {
    return [sanitizeDictationForTransfer(currentDictation)];
  }
  const includeArchived = Boolean(document.getElementById('transferIncludeArchived')?.checked);
  return dictations
    .filter(d => includeArchived || !d.archived)
    .map(sanitizeDictationForTransfer);
}

function formatSixDigitCode(code) {
  const clean = String(code || '').replace(/\D/g, '');
  return clean.length === 6 ? `${clean.slice(0, 3)} ${clean.slice(3)}` : clean;
}

function generateSixDigitCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function openTransferModal(mode = 'send', scope = 'batch') {
  document.getElementById('headerDropdown')?.classList.remove('active');

  if (mode === 'send' && scope === 'single') {
    if (!currentDictation) {
      showToast('⚠️ 請先打開一份默書');
      return;
    }
    if (textDisplayMode === 'hide' && !(await verifyParentPin('傳送默書'))) return;
  }

  transferScope = scope;
  document.getElementById('transferModal').classList.add('active');
  switchTransferTab(mode);
}

function closeTransferModal() {
  cleanupTransferPeer();
  document.getElementById('transferModal').classList.remove('active');
}

function switchTransferTab(mode) {
  cleanupTransferPeer();
  transferMode = mode;
  transferCompleted = false;

  document.getElementById('transferTabSend').classList.toggle('active', mode === 'send');
  document.getElementById('transferTabRecv').classList.toggle('active', mode === 'receive');
  document.getElementById('transferSendPanel').style.display = (mode === 'send') ? 'block' : 'none';
  document.getElementById('transferReceivePanel').style.display = (mode === 'receive') ? 'block' : 'none';

  if (mode === 'send') {
    updateTransferSendMetaUI();
    startPeerSender();
  } else {
    const inp = document.getElementById('transferCodeInput');
    inp.value = '';
    inp.disabled = false;
    document.getElementById('btnTransferConnect').disabled = false;
    document.getElementById('transferRecvStatus').className = 'transfer-status-box';
    document.getElementById('transferRecvStatus').innerText = '請在傳送裝置打開「6位碼傳送」，然後在此輸入 6 位數字。';
    setTimeout(() => inp.focus(), 120);
  }
}

function updateTransferSendMetaUI() {
  transferItemsToSend = buildTransferPayloadItems();
  const scopeBox = document.getElementById('transferScopeSummary');
  const archiveRow = document.getElementById('transferArchiveOptionRow');

  if (transferScope === 'single' && currentDictation) {
    archiveRow.style.display = 'none';
    const sentenceCount = getSentences(currentDictation.content).length;
    scopeBox.innerHTML = `正在傳送單份默書：<strong>「${escapeXml(currentDictation.title)}」</strong>（共 ${sentenceCount} 項，含記字攻略）`;
  } else {
    archiveRow.style.display = 'flex';
    scopeBox.innerHTML = `準備打包傳送：<strong>共 ${transferItemsToSend.length} 份默書</strong>（含中文解釋、陷阱字、發音修正與記字攻略）`;
  }
}

function onTransferIncludeArchivedChange() {
  const prevLen = transferItemsToSend.length;
  updateTransferSendMetaUI();
  if (prevLen === 0 && transferItemsToSend.length > 0 && !activeTransferPeer) {
    startPeerSender();
  }
}

function setSendStatus(msg, state = '') {
  const el = document.getElementById('transferSendStatus');
  if (!el) return;
  el.className = 'transfer-status-box' + (state ? ` ${state}` : '');
  el.innerText = msg;
}

function setRecvStatus(msg, state = '') {
  const el = document.getElementById('transferRecvStatus');
  if (!el) return;
  el.className = 'transfer-status-box' + (state ? ` ${state}` : '');
  el.innerText = msg;
}

function attachIceMonitor(conn, onFailed) {
  const bind = () => {
    const pc = conn?.peerConnection;
    if (!pc) return;
    pc.oniceconnectionstatechange = () => {
      const st = pc.iceConnectionState;
      if ((st === 'failed' || st === 'disconnected') && !transferCompleted) {
        onFailed(st);
      }
    };
  };
  bind();
  setTimeout(bind, 300);
}

// ===== 📤 傳送端邏輯 =====
function startPeerSender(isRetry = false) {
  cleanupTransferPeer();
  transferCompleted = false;
  if (!isRetry) peerIdRetryCount = 0;

  updateTransferSendMetaUI();
  const codeDisplay = document.getElementById('transferCodeDisplay');

  if (transferItemsToSend.length === 0) {
    codeDisplay.innerText = '--- ---';
    setSendStatus('目前沒有可傳送的默書，請先新增或剔選「包含已封存」。', 'warn');
    return;
  }

  if (typeof Peer === 'undefined') {
    codeDisplay.innerText = '離線';
    setSendStatus('❌ 無法載入即時直傳引擎，請確認網路連線後重新整理網頁。', 'error');
    return;
  }

  const code = generateSixDigitCode();
  const fullPeerId = PEER_ID_PREFIX + code;

  codeDisplay.innerText = '··· ···';
  setSendStatus('⏳ 正在建立一次性 6 位數字碼連線...');

  try {
    const peer = new Peer(fullPeerId, { debug: 0, config: PEER_ICE_CONFIG });
    activeTransferPeer = peer;

    peer.on('open', () => {
      if (activeTransferPeer !== peer) return;
      codeDisplay.innerText = formatSixDigitCode(code);
      setSendStatus('🟢 等待接收中 · 請在另一部手機／iPad 輸入上方 6 位數字（保持此視窗開啟）', 'ready');
    });

    peer.on('connection', (conn) => {
      if (activeTransferPeer !== peer || transferCompleted) {
        try { conn.close(); } catch (e) {}
        return;
      }

      // 若之前有卡住未完成的舊連線，清掉並接受新重試
      if (activeTransferConn && activeTransferConn !== conn) {
        try { activeTransferConn.close(); } catch (e) {}
      }
      activeTransferConn = conn;
      let bundleSent = false;

      setSendStatus('🤝 已搵到接收裝置，正在打通點對點通道...', 'ready');

      const sendBundleNow = () => {
        if (transferCompleted || activeTransferConn !== conn) return;
        const items = buildTransferPayloadItems();
        setSendStatus(`📦 通道已打通，正在傳送 ${items.length} 份默書...`, 'ready');
        try {
          conn.send({
            type: 'dictation-bundle',
            version: 34,
            scope: transferScope,
            items
          });
          bundleSent = true;
        } catch (err) {
          setSendStatus('❌ 傳送資料失敗，請按「重抽數字碼」再試。', 'error');
        }
      };

      attachIceMonitor(conn, () => {
        if (activeTransferConn === conn && !transferCompleted) {
          setSendStatus('⚠️ 點對點通道被網路阻擋（常見於公司防火牆或 4G/5G），請改連同一 Wi-Fi 再試。', 'warn');
        }
      });

      if (conn.open) {
        setTimeout(() => { if (!bundleSent) sendBundleNow(); }, 250);
      } else {
        conn.on('open', () => {
          setTimeout(() => { if (!bundleSent) sendBundleNow(); }, 250);
        });
      }

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ready') {
          sendBundleNow();
        } else if (msg.type === 'ack') {
          transferCompleted = true;
          const count = msg.receivedCount || transferItemsToSend.length;
          codeDisplay.innerText = '已完成';
          setSendStatus(`✅ 對方已成功接收 ${count} 份默書！此一次性數字碼已自動失效。`, 'success');
          showToast(`✅ 成功直傳 ${count} 份默書`);
          setTimeout(() => cleanupTransferPeer(), 500);
        }
      });

      conn.on('close', () => {
        if (!transferCompleted && activeTransferConn === conn) {
          activeTransferConn = null;
          setSendStatus('⚠️ 對方已中斷連線，可維持此畫面讓對方重試，或按「重抽數字碼」。', 'warn');
        }
      });

      conn.on('error', () => {
        if (!transferCompleted && activeTransferConn === conn) {
          activeTransferConn = null;
          setSendStatus('❌ 傳送中途發生錯誤，請按「重抽數字碼」再試。', 'error');
        }
      });
    });

    peer.on('error', (err) => {
      if (activeTransferPeer !== peer || transferCompleted) return;
      if (err && err.type === 'unavailable-id' && peerIdRetryCount < 5) {
        peerIdRetryCount++;
        startPeerSender(true);
        return;
      }
      codeDisplay.innerText = '連線失敗';
      setSendStatus('❌ 無法連線至配對伺服器（可能是網路中斷或防火牆限制），請按下方重試。', 'error');
    });
  } catch (err) {
    codeDisplay.innerText = '連線失敗';
    setSendStatus('❌ 建立直傳連線失敗，請稍後再試。', 'error');
  }
}

// ===== 📥 接收端邏輯 =====
function onTransferCodeInput(el) {
  el.value = el.value.replace(/\D/g, '').slice(0, 6);
}

function startPeerReceive() {
  const input = document.getElementById('transferCodeInput');
  const code = (input.value || '').replace(/\D/g, '');
  if (code.length !== 6) {
    showToast('請輸入完整的 6 位數字碼');
    input.focus();
    return;
  }

  if (typeof Peer === 'undefined') {
    setRecvStatus('❌ 無法載入即時直傳引擎，請確認網路連線。', 'error');
    return;
  }

  cleanupTransferPeer();
  transferCompleted = false;

  const connectBtn = document.getElementById('btnTransferConnect');
  input.disabled = true;
  connectBtn.disabled = true;
  setRecvStatus(`⏳ 正在搜尋並打通 ${formatSixDigitCode(code)} 的點對點通道...`);

  const resetReceiverControls = () => {
    input.disabled = false;
    connectBtn.disabled = false;
  };

  try {
    const peer = new Peer({ debug: 0, config: PEER_ICE_CONFIG });
    activeTransferPeer = peer;

    transferRecvTimeout = setTimeout(() => {
      if (!transferCompleted && activeTransferPeer === peer) {
        cleanupTransferPeer();
        resetReceiverControls();
        setRecvStatus('⚠️ 通道建立逾時：請確認兩部機連到同一個 Wi-Fi（公司防火牆或部分 4G/5G 會阻擋點對點直傳）。', 'warn');
      }
    }, 20000);

    peer.on('open', () => {
      if (activeTransferPeer !== peer) return;
      // 使用 JSON 序列化，避免跨裝置 BinaryPack 解析中文字卡死
      const conn = peer.connect(PEER_ID_PREFIX + code, { serialization: 'json' });
      activeTransferConn = conn;

      attachIceMonitor(conn, () => {
        if (!transferCompleted && activeTransferPeer === peer) {
          cleanupTransferPeer();
          resetReceiverControls();
          setRecvStatus('⚠️ 連線被防火牆或流動網路阻擋，請兩部機連到同一個 Wi-Fi 再試。', 'warn');
        }
      });

      const sendReadyHandshake = () => {
        if (transferCompleted || activeTransferConn !== conn) return;
        setRecvStatus('🔗 通道已打通，正在向對方領取默書...', 'ready');
        try { conn.send({ type: 'ready' }); } catch (e) {}

        let tries = 0;
        transferReadyInterval = setInterval(() => {
          tries++;
          if (transferCompleted || activeTransferConn !== conn || tries >= 4) {
            clearInterval(transferReadyInterval);
            transferReadyInterval = null;
            return;
          }
          try { conn.send({ type: 'ready' }); } catch (e) {}
        }, 1500);
      };

      if (conn.open) sendReadyHandshake();
      else conn.on('open', sendReadyHandshake);

      conn.on('data', (payload) => {
        if (!payload || payload.type !== 'dictation-bundle' || !Array.isArray(payload.items)) {
          return;
        }
        transferCompleted = true;
        if (transferRecvTimeout) { clearTimeout(transferRecvTimeout); transferRecvTimeout = null; }
        if (transferReadyInterval) { clearInterval(transferReadyInterval); transferReadyInterval = null; }

        // 回覆對方確認已收齊
        try { conn.send({ type: 'ack', receivedCount: payload.items.length }); } catch (e) {}

        const summary = importTransferredDictations(payload.items);
        setRecvStatus(summary.message, 'success');
        showToast(summary.toast);
        resetReceiverControls();
        input.value = '';

        setTimeout(() => cleanupTransferPeer(), 900);
      });

      conn.on('error', () => {
        if (!transferCompleted && activeTransferPeer === peer) {
          cleanupTransferPeer();
          resetReceiverControls();
          setRecvStatus('❌ 接收連線發生錯誤，請確認兩部機網路暢通後再試。', 'error');
        }
      });

      conn.on('close', () => {
        if (!transferCompleted && activeTransferPeer === peer) {
          cleanupTransferPeer();
          resetReceiverControls();
          setRecvStatus('⚠️ 連線已中斷，未收到資料，請按「連線並接收」重試。', 'warn');
        }
      });
    });

    peer.on('error', (err) => {
      if (activeTransferPeer !== peer || transferCompleted) return;
      cleanupTransferPeer();
      resetReceiverControls();
      if (err && err.type === 'peer-unavailable') {
        setRecvStatus('❌ 找不到此 6 位數字碼（可能已失效，或對方未打開傳送畫面）。', 'error');
      } else {
        setRecvStatus('❌ 連線失敗，請檢查 Wi-Fi 或行動網路後重試。', 'error');
      }
    });
  } catch (err) {
    cleanupTransferPeer();
    resetReceiverControls();
    setRecvStatus('❌ 無法建立接收連線，請稍後再試。', 'error');
  }
}

function importTransferredDictations(items) {
  const updateSameTitle = Boolean(document.getElementById('transferOverwriteSameTitle')?.checked);
  let added = 0;
  let updated = 0;
  let skipped = 0;

  [...items].reverse().forEach((item, idx) => {
    if (!item || !item.title || !item.content) return;
    const cleanTitle = String(item.title).trim();
    const cleanContent = String(item.content).trim();
    const incomingMeaning = item.meaningMap || {};
    const incomingTrap = item.trapMap || {};
    const incomingPron = item.pronunciationMap || {};
    const incomingGuide = item.guideMap || {};

    const existingIndex = dictations.findIndex(d => (d.title || '').trim() === cleanTitle);

    if (existingIndex !== -1) {
      const existing = dictations[existingIndex];
      const sameContent = (existing.content || '').trim() === cleanContent;

      if (sameContent || updateSameTitle) {
        dictations[existingIndex] = {
          ...existing,
          lang: item.lang || existing.lang || 'zh',
          content: cleanContent,
          archived: false,
          meaningMap: { ...(existing.meaningMap || {}), ...incomingMeaning },
          trapMap: { ...(existing.trapMap || {}), ...incomingTrap },
          pronunciationMap: { ...(existing.pronunciationMap || {}), ...incomingPron },
          guideMap: { ...(existing.guideMap || {}), ...incomingGuide }
        };
        const hasExtraData =
          Object.keys(incomingMeaning).length > 0 ||
          Object.keys(incomingTrap).length > 0 ||
          Object.keys(incomingPron).length > 0 ||
          Object.keys(incomingGuide).length > 0;

        if (sameContent && !hasExtraData) skipped++;
        else updated++;
        return;
      }
    }

    dictations.unshift({
      id: Date.now() + idx,
      title: cleanTitle,
      lang: item.lang || 'zh',
      content: cleanContent,
      mistakes: [],
      archived: false,
      meaningMap: incomingMeaning,
      trapMap: incomingTrap,
      pronunciationMap: incomingPron,
      guideMap: incomingGuide,
      guideMastered: []
    });
    added++;
  });

  persistDictations();
  renderList();

  const parts = [];
  if (added > 0) parts.push(`新增 ${added} 份`);
  if (updated > 0) parts.push(`更新 ${updated} 份`);
  if (skipped > 0) parts.push(`略過重複 ${skipped} 份`);
  const summaryText = parts.length > 0 ? parts.join('、') : '已同步完成';

  return {
    message: `🎉 接收成功！（${summaryText}）已加入你的默書清單。`,
    toast: `🎉 接收成功：${summaryText}`
  };
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && document.activeElement?.id === 'transferCodeInput') {
    e.preventDefault();
    startPeerReceive();
  }
});
