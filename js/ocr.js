// ==========================================
// 📷 OCR、相片裁切、QR Code 與多點分段模組
// ==========================================
const GEMINI_API_KEY_DEFAULT = "";

let cropper = null;
let currentCropOriginalSrc = '';
let currentCropSrc = '';
let ocrLayoutMode = 'paragraph';

let currentPdfDoc = null;
let currentPdfPage = 1;
let isRenderingPdf = false;
let isOcrRunning = false;

let shareUrl = "";
let html5QrCode = null;
let scannerVideoRotation = 0;

let tempSegments = [];
let segmentUndoStack = [];
let currentSplitIndex = -1;
let splitTokens = [];
let selectedCutIndices = new Set();
let splitCharMode = false;

if (typeof pdfjsLib !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

function getActiveGeminiKey() {
  const stored = (localStorage.getItem('gemini_api_key') || '').trim();
  return stored || (GEMINI_API_KEY_DEFAULT || '').trim();
}

// ===== 快捷清理與合併 =====
function filterNumbers() {
  let text = document.getElementById('editContent').value;
  if (!text.trim()) return;
  text = text.replace(/([a-zA-Z\u4e00-\u9fa5])\s*(\d+[\.\)])/g, '$1\n$2');
  text = text.replace(/\s+(\d+[\.\)])/g, '\n$1');
  text = text.replace(/^[\s]*([0-9一二三四五六七八九十]+[\.\)、、\s]+|\([0-9]+\)[\s]*)/gm, '');
  text = text.split('\n').map(s => s.trim()).filter(Boolean).join('\n');
  document.getElementById('editContent').value = text;
  showToast('🧹 已過濾數字題號');
}

function cleanPinyinText(text, lang) {
  if (!text.trim()) return '';
  text = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
  text = text.replace(/[\(\（\[\【][^\)\）\]\】]*?[a-zA-Z\u00C0-\u024F\u1E00-\u1EFFㄅ-ㄩ1-9][^\)\）\]\】]*?[\)\）\]\】]/g, '');
  text = text.replace(/[ㄅ-ㄩ˙ˊˇˋˆˉ]/g, '');

  if (lang === 'zh') {
    text = text.replace(/[a-zA-Z\u00C0-\u024F\u1E00-\u1EFF]+[1-9]?/g, '');
    text = text.replace(/[\u02B0-\u02FF\u0300-\u036F]/g, '');
    text = text.replace(/[\(\（\[\【]\s*[\)\）\]\】]/g, '');
    text = text.replace(/^[\s"'`~^_*|\\\/·•\-—]+$/gm, '');
    text = text.replace(/([\u4e00-\u9fa5，。！？、；：「」『』（）])\s+(?=[\u4e00-\u9fa5，。！？、；：「」『』（）])/g, '$1');
  } else {
    text = text.replace(/\/[^\/]+\//g, '');
  }
  return text.split(/\r?\n/).map(s => s.trim()).filter(Boolean).join('\n');
}

function filterPinyin() {
  const ta = document.getElementById('editContent');
  if (!ta.value.trim()) return;
  ta.value = cleanPinyinText(ta.value, document.getElementById('editLang').value);
  showToast('🧹 已清除拼音與雜訊');
}

function smartJoinTwoStrings(a, b) {
  if (!a) return b;
  if (!b) return a;
  const isCjkOrCjkPunc = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;
  if (isCjkOrCjkPunc.test(a.slice(-1)) && isCjkOrCjkPunc.test(b.slice(0, 1))) return a + b;
  return a + ' ' + b;
}

function mergeWrappedParagraphLines(text, lang) {
  const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (lines.length <= 1) return lines.join('\n');
  const result = [];
  let buffer = '';
  for (const line of lines) {
    buffer = !buffer ? line : (lang === 'zh' ? smartJoinTwoStrings(buffer, line) : `${buffer} ${line}`);
    if (/[。！？!?]$/.test(buffer)) { result.push(buffer); buffer = ''; }
  }
  if (buffer) result.push(buffer);
  return result.join('\n');
}

function mergeBrokenLinesInEditor() {
  const ta = document.getElementById('editContent');
  if (!ta.value.trim()) return;
  ta.value = mergeWrappedParagraphLines(ta.value, document.getElementById('editLang').value);
  showToast('🔗 已接駁斷行');
}

// ===== 分段與多點連續拆分 =====
function pushSegmentUndo() {
  segmentUndoStack.push([...tempSegments]);
  if (segmentUndoStack.length > 30) segmentUndoStack.shift();
  updateUndoBtn();
}

function updateUndoBtn() {
  const btn = document.getElementById('btnUndoSegment');
  if (btn) btn.disabled = (segmentUndoStack.length === 0);
}

function undoSegmentAction() {
  if (segmentUndoStack.length === 0) return;
  tempSegments = segmentUndoStack.pop();
  updateUndoBtn();
  renderSegmentList();
}

function openSegmentEditor() {
  const text = document.getElementById('editContent').value.trim();
  if (!text) { showToast('請先輸入默書內容'); return; }
  tempSegments = getSentences(text);
  segmentUndoStack = [];
  updateUndoBtn();
  document.getElementById('segmentModal').classList.add('active');
  renderSegmentList();
}

function closeSegmentModal() { document.getElementById('segmentModal').classList.remove('active'); }

function autoSmartSegment(mode = 'sentence') {
  pushSegmentUndo();
  let text = tempSegments.join('\n');
  text = (mode === 'all') ? text.replace(/([.。！？!?，、；,;]+)\s*/g, "$1\n") : text.replace(/([.。！？!?]+)\s*/g, "$1\n");
  tempSegments = text.split('\n').map(s => s.trim()).filter(Boolean);
  renderSegmentList();
}

function renderSegmentList() {
  const container = document.getElementById('segmentListContainer');
  document.getElementById('segmentCountLabel').innerText = `分段結果 (${tempSegments.length} 項)`;
  container.innerHTML = '';

  if (tempSegments.length === 0) {
    container.innerHTML = '<p style="text-align:center; color:var(--text-muted); padding:30px 0;">目前沒有分段內容，可按「復原」。</p>';
    return;
  }
  tempSegments.forEach((seg, idx) => {
    container.innerHTML += `
      <div class="segment-item">
        <div class="segment-idx">${idx + 1}</div>
        <div class="segment-text">${escapeXml(seg)}</div>
        <div class="segment-actions">
          <button class="btn-action btn-action-split" onclick="openSplitModal(${idx})">✂ 拆分</button>
          <button class="btn-action" onclick="editSegmentInline(${idx})">編輯</button>
          ${idx < tempSegments.length - 1 ? `<button class="btn-action" onclick="mergeSegmentDown(${idx})">合併</button>` : `<span></span>`}
          <button class="btn-action btn-action-danger" onclick="deleteSegment(${idx})">刪除</button>
        </div>
      </div>`;
  });
}

function mergeSegmentDown(idx) {
  if (idx < tempSegments.length - 1) {
    pushSegmentUndo();
    tempSegments[idx] = smartJoinTwoStrings(tempSegments[idx], tempSegments[idx + 1]);
    tempSegments.splice(idx + 1, 1);
    renderSegmentList();
  }
}

async function editSegmentInline(idx) {
  const edited = await showPromptModal('修改此段內容', tempSegments[idx]);
  if (edited === null) return;
  const trimmed = edited.trim();
  if (!trimmed) { deleteSegment(idx); return; }
  if (trimmed !== tempSegments[idx]) {
    pushSegmentUndo();
    tempSegments[idx] = trimmed;
    renderSegmentList();
  }
}

function deleteSegment(idx) {
  pushSegmentUndo();
  tempSegments.splice(idx, 1);
  renderSegmentList();
}

function tokenizeForSplit(text, charMode = false) {
  const tokens = [];
  const regex = charMode ? /([^\s])(\s*)/g : /([a-zA-Z0-9]+(?:['’-][a-zA-Z0-9]+)*|[^\s])(\s*)/g;
  let m;
  while ((m = regex.exec(text)) !== null) tokens.push({ text: m[1], spaceAfter: m[2].length > 0 });
  return tokens;
}

function joinTokenSlice(slice) {
  let out = '';
  for (let i = 0; i < slice.length; i++) {
    out += slice[i].text;
    if (i < slice.length - 1 && slice[i].spaceAfter) out += ' ';
  }
  return out.trim();
}

function getSplitPreviewParts() {
  if (selectedCutIndices.size === 0) return [tempSegments[currentSplitIndex]];
  const sortedCuts = Array.from(selectedCutIndices).sort((a, b) => a - b);
  const parts = [];
  let start = 0;
  for (const cutIdx of sortedCuts) {
    const part = joinTokenSlice(splitTokens.slice(start, cutIdx + 1));
    if (part) parts.push(part);
    start = cutIdx + 1;
  }
  const lastPart = joinTokenSlice(splitTokens.slice(start));
  if (lastPart) parts.push(lastPart);
  return parts;
}

function openSplitModal(idx) {
  currentSplitIndex = idx;
  splitCharMode = false;
  selectedCutIndices = new Set();
  document.getElementById('btnCharSplitMode').classList.remove('active');
  rebuildSplitTokensAndRender();
  document.getElementById('splitModal').classList.add('active');
}

function rebuildSplitTokensAndRender() {
  splitTokens = tokenizeForSplit(tempSegments[currentSplitIndex] || '', splitCharMode);
  selectedCutIndices = new Set();
  renderSplitCanvas();
}

function toggleSplitCharMode() {
  splitCharMode = !splitCharMode;
  document.getElementById('btnCharSplitMode').classList.toggle('active', splitCharMode);
  rebuildSplitTokensAndRender();
}

function renderSplitCanvas() {
  const splitContainer = document.getElementById('splitContent');
  splitContainer.innerHTML = '';

  if (splitTokens.length <= 1) {
    splitContainer.innerHTML = '<div style="width:100%; text-align:center; color:var(--text-muted); font-size:14px; padding:10px;">此段只有 1 個單位，可試試點選「逐字母拆」</div>';
  } else {
    splitTokens.forEach((tok, tIdx) => {
      const span = document.createElement('span');
      span.className = 'split-token';
      span.innerText = tok.text;
      splitContainer.appendChild(span);

      if (tIdx < splitTokens.length - 1) {
        const isCut = selectedCutIndices.has(tIdx);
        const divider = document.createElement('span');
        divider.className = 'split-divider' + (tok.spaceAfter ? ' has-space' : '') + (isCut ? ' cut-active' : '');
        divider.innerText = isCut ? '✂' : (tok.spaceAfter ? '␣' : '|');
        divider.onclick = () => toggleCutPoint(tIdx);
        splitContainer.appendChild(divider);
      }
    });
  }
  updateSplitPreviewUI();
}

function toggleCutPoint(tIdx) {
  if (selectedCutIndices.has(tIdx)) selectedCutIndices.delete(tIdx);
  else selectedCutIndices.add(tIdx);
  renderSplitCanvas();
}
function clearSplitCuts() { selectedCutIndices.clear(); renderSplitCanvas(); }
function quickSplitBySpace() {
  selectedCutIndices.clear();
  for (let i = 0; i < splitTokens.length - 1; i++) if (splitTokens[i].spaceAfter) selectedCutIndices.add(i);
  if (selectedCutIndices.size === 0) showToast('這一段沒有空格可拆');
  renderSplitCanvas();
}
function quickSplitByPunctuation() {
  selectedCutIndices.clear();
  const puncRegex = /^[，、。；！？,.;!?]$/;
  for (let i = 0; i < splitTokens.length - 1; i++) if (puncRegex.test(splitTokens[i].text)) selectedCutIndices.add(i);
  if (selectedCutIndices.size === 0) showToast('這一段沒有標點可拆');
  renderSplitCanvas();
}
function quickSplitEveryN(n) {
  selectedCutIndices.clear();
  for (let i = n - 1; i < splitTokens.length - 1; i += n) selectedCutIndices.add(i);
  renderSplitCanvas();
}

function updateSplitPreviewUI() {
  const previewBox = document.getElementById('splitPreviewBox');
  const confirmBtn = document.getElementById('btnConfirmSplit');
  if (selectedCutIndices.size === 0) {
    previewBox.style.display = 'none';
    confirmBtn.disabled = true;
    confirmBtn.innerText = '請先點選拆分點';
    return;
  }
  const parts = getSplitPreviewParts();
  previewBox.style.display = 'block';
  document.getElementById('splitPreviewTitle').innerText = `預覽：將拆分為 ${parts.length} 段`;
  const previewList = document.getElementById('splitPreviewList');
  previewList.innerHTML = '';
  parts.forEach((p, i) => {
    const chip = document.createElement('span');
    chip.className = 'split-preview-chip';
    chip.innerText = `${i + 1}. ${p}`;
    previewList.appendChild(chip);
  });
  confirmBtn.disabled = false;
  confirmBtn.innerText = `確認拆分為 ${parts.length} 段`;
}

function confirmMultiSplit() {
  if (selectedCutIndices.size === 0) return;
  const parts = getSplitPreviewParts();
  if (parts.length <= 1) return;
  pushSegmentUndo();
  tempSegments.splice(currentSplitIndex, 1, ...parts);
  closeSplitModal();
  renderSegmentList();
}
function closeSplitModal() { document.getElementById('splitModal').classList.remove('active'); }
function saveSegmentsToTextarea() {
  document.getElementById('editContent').value = tempSegments.join('\n');
  closeSegmentModal();
  showToast('✅ 已套用分段結果');
}

// ===== 物理旋轉置中裁切 + 去螢光筆濾鏡 + Gemini / OCR =====
function setOcrLayoutMode(mode) {
  ocrLayoutMode = mode;
  document.getElementById('layoutBtnParagraph').classList.toggle('active', mode === 'paragraph');
  document.getElementById('layoutBtnList').classList.toggle('active', mode === 'list');
}

function updateOcrEngineBanner() {
  const banner = document.getElementById('ocrEngineBanner');
  if (getActiveGeminiKey()) {
    banner.className = 'ocr-engine-banner ai';
    banner.innerText = '✨ Gemini AI 視覺引擎已啟用（自動去拼音、螢光筆與手寫筆記）';
  } else {
    banner.className = 'ocr-engine-banner free';
    banner.innerText = '🌐 免費去螢光筆 OCR（到設定填入免費 Gemini Key 可達 99% 課本辨識率）';
  }
}

async function handleFileUpload(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;

  if (file.type === 'application/pdf') {
    document.getElementById('ocrStatus').innerText = "⏳ 正在載入 PDF...";
    if (typeof pdfjsLib === 'undefined' || !pdfjsLib.getDocument) { showToast('PDF 引擎載入中，請稍候'); return; }
    try {
      const buffer = await file.arrayBuffer();
      currentPdfDoc = await pdfjsLib.getDocument({ data: buffer }).promise;
      currentPdfPage = 1;
      document.getElementById('ocrStatus').innerText = "";
      await renderPdfPageToCropper(currentPdfPage);
    } catch (err) {
      document.getElementById('ocrStatus').innerText = "❌ PDF 讀取失敗，請確認檔案格式。";
    }
  } else {
    currentPdfDoc = null;
    currentPdfPage = 1;
    const reader = new FileReader();
    reader.onload = (evt) => openCropModal(evt.target.result, false);
    reader.readAsDataURL(file);
  }
}

async function renderPdfPageToCropper(pageNum) {
  if (!currentPdfDoc || isRenderingPdf) return;
  isRenderingPdf = true;
  try {
    const page = await currentPdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 2.5 });
    const canvas = document.createElement('canvas');
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    updatePdfPageControlsUI();
    openCropModal(canvas.toDataURL('image/png'), currentPdfDoc.numPages > 1);
  } finally {
    isRenderingPdf = false;
  }
}

function updatePdfPageControlsUI() {
  const bar = document.getElementById('pdfPageControls');
  if (!currentPdfDoc || currentPdfDoc.numPages <= 1) { bar.style.display = 'none'; return; }
  bar.style.display = 'flex';
  document.getElementById('pdfPageIndicator').innerText = `第 ${currentPdfPage} / ${currentPdfDoc.numPages} 頁`;
  document.getElementById('pdfPrevBtn').disabled = (currentPdfPage <= 1);
  document.getElementById('pdfNextBtn').disabled = (currentPdfPage >= currentPdfDoc.numPages);
}

async function changePdfPage(delta) {
  if (!currentPdfDoc || isRenderingPdf || isOcrRunning) return;
  const targetPage = currentPdfPage + delta;
  if (targetPage < 1 || targetPage > currentPdfDoc.numPages) return;
  currentPdfPage = targetPage;
  await renderPdfPageToCropper(currentPdfPage);
}

function initCropperWithSrc(src) {
  const img = document.getElementById('cropImage');
  if (cropper) { cropper.destroy(); cropper = null; }
  img.onload = () => {
    img.onload = null;
    cropper = new Cropper(img, {
      viewMode: 1, dragMode: 'move', autoCropArea: 0.9, responsive: true,
      restore: false, center: true, guides: true, highlight: false,
      cropBoxMovable: true, cropBoxResizable: true, toggleDragModeOnDblclick: false
    });
  };
  img.src = '';
  img.src = src;
}

function openCropModal(imageSrc, showPdfBar = false) {
  document.getElementById('pdfPageControls').style.display = showPdfBar ? 'flex' : 'none';
  document.getElementById('ocrAppendMode').checked = document.getElementById('editContent').value.trim().length > 0;
  document.getElementById('ocrModalStatus').innerText = '';
  updateOcrEngineBanner();

  currentCropOriginalSrc = imageSrc;
  currentCropSrc = imageSrc;
  document.getElementById('cropModal').classList.add('active');
  initCropperWithSrc(currentCropSrc);
}

function rotateCropSource90(angleDeg) {
  if (!currentCropSrc || isOcrRunning) return;
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = img.naturalHeight;
    canvas.height = img.naturalWidth;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((angleDeg * Math.PI) / 180);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    currentCropSrc = canvas.toDataURL('image/jpeg', 0.95);
    initCropperWithSrc(currentCropSrc);
  };
  img.src = currentCropSrc;
}

function resetCropImage() {
  if (!currentCropOriginalSrc || isOcrRunning) return;
  currentCropSrc = currentCropOriginalSrc;
  initCropperWithSrc(currentCropSrc);
}

function closeCropModal() {
  if (isOcrRunning) return;
  document.getElementById('cropModal').classList.remove('active');
  document.getElementById('pdfPageControls').style.display = 'none';
  document.getElementById('ocrModalStatus').innerText = '';
  if (cropper) { cropper.destroy(); cropper = null; }
  currentPdfDoc = null; currentPdfPage = 1; currentCropOriginalSrc = ''; currentCropSrc = '';
}

function setCropActionsDisabled(disabled) {
  ['btnOcrDone', 'btnOcrContinue', 'btnOcrCancel'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = disabled;
  });
}

function applyHighlighterAndPencilCleanup(canvas) {
  const ctx = canvas.getContext('2d');
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  const totalPixels = canvas.width * canvas.height;
  const vals = new Uint8Array(totalPixels);
  const hist = new Int32Array(256);

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const v = Math.max(data[i], data[i + 1], data[i + 2]);
    vals[p] = v; hist[v]++;
  }
  let acc = 0, pBlack = 35, pWhite = 220;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= totalPixels * 0.02 && pBlack === 35) pBlack = v;
    if (acc >= totalPixels * 0.68) { pWhite = v; break; }
  }
  const whiteCut = pBlack + Math.max(40, pWhite - pBlack) * 0.66;
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const v = vals[p];
    const out = v >= whiteCut ? 255 : (v <= pBlack ? 0 : Math.round(Math.pow((v - pBlack) / (whiteCut - pBlack), 1.25) * 255));
    data[i] = data[i + 1] = data[i + 2] = out;
  }
  ctx.putImageData(imgData, 0, 0);
}

function prepareOcrCanvas(sourceCanvas, applyCleanup = false, maxDim = 1800) {
  let w = sourceCanvas.width, h = sourceCanvas.height;
  if (w > maxDim || h > maxDim) {
    const ratio = Math.min(maxDim / w, maxDim / h);
    w = Math.max(1, Math.round(w * ratio));
    h = Math.max(1, Math.round(h * ratio));
  }
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  if (applyCleanup) applyHighlighterAndPencilCleanup(out);
  return out;
}

function canvasToBoundedJpeg(canvas, maxBase64Len = 1150000) {
  let quality = 0.88;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > maxBase64Len && quality > 0.4) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}

function cleanOcrOutput(rawText) {
  return rawText.replace(/\r\n/g, '\n').replace(/\t+/g, ' ').split('\n').map(l => l.replace(/\s{2,}/g, ' ').trim()).filter(Boolean).join('\n');
}

async function recognizeWithGeminiAI(sourceCanvas, langMode, layoutMode, apiKey) {
  const aiCanvas = prepareOcrCanvas(sourceCanvas, false, 1800);
  const pureBase64 = canvasToBoundedJpeg(aiCanvas, 2800000).split(',')[1];
  const isZh = (langMode !== 'en');
  const promptText = isZh
    ? (layoutMode === 'paragraph'
        ? `你是香港小學中文課本 OCR 專家。請精準擷取圖片中的【印刷繁體中文正文】：\n1. 完全忽略漢語拼音、粵拼、注音、頁碼、螢光筆痕跡、鉛筆圈畫及學生手寫筆記。\n2. 嚴格保留原本繁體中文用字及標點符號（留意「的」「約」「威」「過」等楷體字），不要自行改寫。\n3. 自動接駁行尾斷行並按完整句子分行輸出，不加任何說明或編號。`
        : `你是香港小學中文詞語默書 OCR 專家。請精準擷取圖片中的【印刷繁體中文詞語】：\n1. 完全忽略拼音、粵拼、題號、螢光筆及手寫筆記。\n2. 嚴格保留原本繁體用字，每個詞語獨立一行，不加說明或編號。`)
    : (layoutMode === 'paragraph'
        ? `Extract ONLY the printed English text accurately. Ignore phonetic symbols, highlighter marks, pencil notes, and page numbers. Join broken line wraps into complete natural sentences (one sentence per line). Plain text only.`
        : `Extract ONLY the printed English vocabulary words/phrases. Ignore numbering, phonetics, translations, highlighter marks, and handwritten notes. One word/phrase per line. Plain text only.`);

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }, { inline_data: { mime_type: 'image/jpeg', data: pureBase64 } }] }],
      generationConfig: { temperature: 0.1 }
    })
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const json = await res.json();
  const outText = json?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('\n') || '';
  const cleaned = cleanOcrOutput(outText.replace(/^```[\w]*\n?|\n?```$/g, ''));
  if (!cleaned) throw new Error('Gemini returned empty');
  return cleaned;
}

async function startOcrRecognition(keepOpen = false) {
  if (!cropper || isOcrRunning) return;
  isOcrRunning = true;
  setCropActionsDisabled(true);

  const rawCanvas = cropper.getCroppedCanvas({ fillColor: '#ffffff' });
  const isAppend = document.getElementById('ocrAppendMode').checked;
  const applyCleanup = document.getElementById('ocrEnhanceClean').checked;
  const langMode = document.getElementById('editLang').value;
  const geminiKey = getActiveGeminiKey();

  const updateStatus = (msg) => {
    document.getElementById('ocrModalStatus').innerText = msg;
    document.getElementById('ocrStatus').innerText = msg;
  };

  if (!keepOpen) {
    isOcrRunning = false; setCropActionsDisabled(false); closeCropModal(); isOcrRunning = true;
  }

  let finalParsedText = '', engineLabel = '';
  if (geminiKey) {
    try {
      updateStatus("✨ 正在使用 Gemini AI 精準辨識...");
      finalParsedText = await recognizeWithGeminiAI(rawCanvas, langMode, ocrLayoutMode, geminiKey);
      engineLabel = '✨ Gemini AI';
    } catch (err) { console.warn('Gemini fallback:', err); }
  }

  if (!finalParsedText) {
    const ocrCanvas = prepareOcrCanvas(rawCanvas, applyCleanup, 1600);
    const base64Image = canvasToBoundedJpeg(ocrCanvas, 1150000);
    try {
      updateStatus("⏳ 正在去螢光筆並辨識文字...");
      const formData = new FormData();
      formData.append('base64Image', base64Image);
      formData.append('language', langMode === 'en' ? 'eng' : 'cht');
      formData.append('isTable', ocrLayoutMode === 'list' ? 'true' : 'false');
      formData.append('scale', 'true');
      formData.append('OCREngine', langMode === 'en' ? '2' : '1');
      formData.append('apikey', 'helloworld');
      const data = await (await fetch('https://api.ocr.space/parse/image', { method: 'POST', body: formData })).json();
      if (!data.IsErroredOnProcessing && data.ParsedResults?.[0]?.ParsedText) {
        finalParsedText = cleanOcrOutput(data.ParsedResults[0].ParsedText);
        engineLabel = '🌐 雲端 OCR';
      } else throw new Error("OCR.space empty");
    } catch (err) {
      updateStatus("⏳ 雲端繁忙，啟動本機備援引擎...");
      finalParsedText = await fallbackTesseract(ocrCanvas, applyCleanup);
      engineLabel = '✅ 本機 OCR';
    }

    if (finalParsedText) {
      if (langMode === 'zh') finalParsedText = cleanPinyinText(finalParsedText, 'zh');
      if (ocrLayoutMode === 'paragraph') finalParsedText = mergeWrappedParagraphLines(finalParsedText, langMode);
    }
  }

  isOcrRunning = false;
  setCropActionsDisabled(false);

  if (finalParsedText) {
    const ta = document.getElementById('editContent');
    const existing = ta.value.trim();
    ta.value = (isAppend && existing) ? `${existing}\n${finalParsedText}` : finalParsedText;
    const count = getSentences(finalParsedText).length;
    const msg = `${engineLabel} 成功${isAppend ? '追加' : '辨識'} ${count} 行` + (keepOpen ? '，可繼續掃描' : '');
    updateStatus(msg);
    if (!keepOpen) showToast(msg);
    if (keepOpen) document.getElementById('ocrAppendMode').checked = true;
  } else {
    updateStatus("❌ 無法辨識文字，建議轉正相片或重新框選。");
  }
}

async function fallbackTesseract(canvas, alreadyCleaned = false) {
  try {
    if (!alreadyCleaned) applyHighlighterAndPencilCleanup(canvas);
    const tesseractLang = document.getElementById('editLang').value === 'en' ? 'eng' : 'chi_tra+eng';
    const result = await Tesseract.recognize(canvas, tesseractLang);
    return cleanOcrOutput(result.data.text.replace(/\|/g, '\n').replace(/bio'ogy/gi, 'biology'));
  } catch (err) { return ''; }
}

function alertLiveText() {
  showConfirm('實況文字 (Live Text)', '1. 輕點下方「默書內容」輸入框。\n2. 點擊鍵盤上方「掃描文字」圖示。\n3. 相機對準課本即可零誤差貼上文字！', '知道了')
    .then(() => document.getElementById('editContent').focus());
}

// ===== QR Code 編碼、分享與掃描 =====
const B32_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUV";
function uint8ToBase32(uint8Arr) {
  let bits = 0, value = 0, output = "";
  for (let i = 0; i < uint8Arr.length; i++) {
    value = (value << 8) | uint8Arr[i]; bits += 8;
    while (bits >= 5) { output += B32_ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) output += B32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}
function base32ToUint8(base32Str) {
  let bits = 0, value = 0, index = 0;
  const output = new Uint8Array(Math.floor(base32Str.length * 5 / 8));
  for (let i = 0; i < base32Str.length; i++) {
    const val = B32_ALPHABET.indexOf(base32Str[i]);
    if (val === -1) continue;
    value = (value << 5) | val; bits += 5;
    if (bits >= 8) { output[index++] = (value >>> (bits - 8)) & 255; bits -= 8; }
  }
  return output;
}
function compressToAlphanumericQR(rawStr) { return "DIC32:" + uint8ToBase32(LZString.compressToUint8Array(rawStr)); }
function decompressFromAlphanumericQR(qrStr) { return LZString.decompressFromUint8Array(base32ToUint8(qrStr.substring(6))); }

function renderCrispSingleQR(dataText) {
  const container = document.getElementById('qrcode');
  container.innerHTML = "";
  try {
    const qr = qrcode(0, 'L');
    if (/^[0-9A-Z $%*+\-.\/:]+$/.test(dataText)) qr.addData(dataText, 'Alphanumeric');
    else qr.addData(dataText);
    qr.make();
    container.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  } catch (e) { container.innerText = "字數超出單一條碼上限，請複製下方連結分享。"; }
}

async function openShareModal() {
  if (!currentDictation) return;
  document.getElementById('headerDropdown').classList.remove('active');
  if (isTextHidden && !(await verifyParentPin('分享默書'))) return;

  const rawData = `${currentDictation.title}|||${currentDictation.lang || 'zh'}|||${currentDictation.content}`;
  shareUrl = `${window.location.href.split('?')[0]}?v3=${LZString.compressToEncodedURIComponent(rawData)}`;

  document.getElementById('shareTitle').innerText = currentDictation.title;
  document.getElementById('shareWordCount').innerText = `${getSentences(currentDictation.content).length} 個詞語 / 段落`;
  document.getElementById('shareUrlDisplayBox').innerText = shareUrl;
  document.getElementById('shareModal').classList.add('active');

  renderCrispSingleQR(compressToAlphanumericQR(rawData));
  const hintDiv = document.getElementById('qrModeHint');
  hintDiv.innerText = "✨ 單一高密度條碼，極速掃描免拆頁";

  if (rawData.length > 80) {
    try {
      const res = await fetch('https://bytebin.lucko.me/post', { method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: rawData });
      if (res.ok) {
        const json = await res.json();
        if (json?.key) {
          renderCrispSingleQR(`DICBB:${json.key.toUpperCase()}:${json.key}`);
          hintDiv.innerText = "🌟 已自動升級為雲端超極簡碼，格仔極大一秒即掃";
        }
      }
    } catch (err) {}
  }
}
function closeShareModal() { document.getElementById('shareModal').classList.remove('active'); }
function copyShareLink() { navigator.clipboard.writeText(shareUrl).then(() => showToast('📋 已複製一鍵匯入連結')); }

function openQrScanner() {
  document.getElementById('qrScanModal').classList.add('active');
  scannerVideoRotation = 0;
  html5QrCode = new Html5Qrcode("qr-reader");
  const config = {
    fps: 15,
    qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.75); return { width: s, height: s }; }
  };
  html5QrCode.start({ facingMode: "environment" }, config, handleQrCodeScanned, () => {}).catch(() => {
    showToast('❌ 無法啟動相機權限');
    closeQrScanner();
  });
}
function rotateScannerVideo() {
  scannerVideoRotation = (scannerVideoRotation + 90) % 360;
  const videoEl = document.querySelector('#qr-reader video');
  if (videoEl) videoEl.style.transform = `rotate(${scannerVideoRotation}deg)`;
}
function closeQrScanner() {
  if (html5QrCode) html5QrCode.stop().then(() => html5QrCode.clear()).catch(() => {});
  document.getElementById('qrScanModal').classList.remove('active');
}

async function handleQrCodeScanned(scannedText) {
  closeQrScanner();
  try {
    const fillImported = (parts) => {
      document.getElementById('editTitle').value = parts[0];
      document.getElementById('editLang').value = parts[1];
      document.getElementById('editContent').value = parts.slice(2).join('|||');
      showToast('✅ 已讀取默書，請按「儲存默書」');
    };
    if (scannedText.startsWith('DIC32:')) {
      const parts = decompressFromAlphanumericQR(scannedText).split('|||');
      if (parts.length >= 3) { fillImported(parts); return; }
    }
    if (scannedText.startsWith('DICBB:')) {
      const segs = scannedText.split(':');
      const res = await fetch(`https://bytebin.lucko.me/${segs[2] || segs[1]}`);
      if (res.ok) {
        const parts = (await res.text()).split('|||');
        if (parts.length >= 3) { fillImported(parts); return; }
      }
    }
    if (scannedText.startsWith('DIC_L:')) {
      const parts = LZString.decompressFromBase64(scannedText.substring(6)).split('|||');
      if (parts.length >= 3) { fillImported(parts); return; }
    }
    const url = new URL(scannedText);
    if (url.searchParams.has('v3')) {
      const parts = LZString.decompressFromEncodedURIComponent(url.searchParams.get('v3')).split('|||');
      if (parts.length >= 3) { fillImported(parts); return; }
    }
    showToast('❌ 無法解析此 QR Code');
  } catch (e) { showToast('❌ 無法解析此 QR Code'); }
}
