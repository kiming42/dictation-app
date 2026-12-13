// ==========================================
// 🔤 英文 Phonics 讀音拆字、拼讀與砌字練習模組 (V29 - 音節 IPA 精準發音版)
// ==========================================
const PHONICS_CACHE_KEY = 'dictation_phonics_cache_v29';

const PHONICS_PATTERNS = [
  // 常見字尾 / 多字母固定音組
  { p: 'tion', type: 'affix', ipa: 'ʃən', tip: '字尾讀 shun 音' },
  { p: 'sion', type: 'affix', ipa: 'ʒən', tip: '字尾讀 zhun/shun 音' },
  { p: 'cian', type: 'affix', ipa: 'ʃən', tip: '字尾讀 shun 音' },
  { p: 'ture', type: 'affix', ipa: 'tʃər', tip: '字尾讀 cher 音' },
  { p: 'ment', type: 'affix', ipa: 'mənt', tip: '名詞字尾 -ment' },
  { p: 'ness', type: 'affix', ipa: 'nəs', tip: '名詞字尾 -ness' },
  { p: 'ious', type: 'affix', ipa: 'iəs', tip: '形容詞字尾 -ious' },
  { p: 'eous', type: 'affix', ipa: 'iəs', tip: '形容詞字尾 -eous' },
  { p: 'able', type: 'affix', ipa: 'əbəl', tip: '字尾 -able' },
  { p: 'ible', type: 'affix', ipa: 'əbəl', tip: '字尾 -ible' },
  { p: 'less', type: 'affix', ipa: 'ləs', tip: '字尾 -less（無）' },
  { p: 'eigh', type: 'vowel', ipa: 'eɪ', tip: '組合讀長音 a' },
  { p: 'augh', type: 'vowel', ipa: 'ɔː', tip: '組合讀長音 or' },
  { p: 'ough', type: 'vowel', ipa: 'oʊ', tip: '特殊組合 ough' },
  { p: 'igh', type: 'vowel', ipa: 'aɪ', tip: 'gh 不發音，讀長音 i' },
  { p: 'tch', type: 'digraph', ipa: 'tʃ', tip: '讀 ch 音（t 不發音）' },
  { p: 'dge', type: 'digraph', ipa: 'dʒ', tip: '讀 j 音' },
  { p: 'all', type: 'vowel', ipa: 'ɔːl', tip: '組合讀 all（像 ball）' },
  { p: 'ing', type: 'affix', ipa: 'ɪŋ', tip: '字尾 -ing' },
  { p: 'ful', type: 'affix', ipa: 'fʊl', tip: '字尾 -ful' },
  { p: 'ous', type: 'affix', ipa: 'əs', tip: '字尾 -ous' },
  { p: 'ear', type: 'vowel', ipa: 'ɪr', tip: 'r 控元音 ear' },
  { p: 'air', type: 'vowel', ipa: 'ɛr', tip: 'r 控元音 air' },
  { p: 'str', type: 'digraph', ipa: 'str', tip: '三子音連讀 str' },
  { p: 'spr', type: 'digraph', ipa: 'spr', tip: '三子音連讀 spr' },
  { p: 'scr', type: 'digraph', ipa: 'skr', tip: '三子音連讀 scr' },
  { p: 'spl', type: 'digraph', ipa: 'spl', tip: '三子音連讀 spl' },
  { p: 'thr', type: 'digraph', ipa: 'θr', tip: '連讀 th + r' },
  { p: 'shr', type: 'digraph', ipa: 'ʃr', tip: '連讀 sh + r' },
  // 雙字母子音組合 (Digraphs)
  { p: 'sh', type: 'digraph', ipa: 'ʃ', tip: '雙子音 sh（噓聲）' },
  { p: 'ch', type: 'digraph', ipa: 'tʃ', tip: '雙子音 ch（火車聲）' },
  { p: 'th', type: 'digraph', ipa: 'θ', tip: '咬舌音 th' },
  { p: 'ph', type: 'digraph', ipa: 'f', tip: 'ph 讀 f 音' },
  { p: 'wh', type: 'digraph', ipa: 'w', tip: 'wh 讀 w 音' },
  { p: 'ck', type: 'digraph', ipa: 'k', tip: '短元音後 ck 讀 k 音' },
  { p: 'ng', type: 'digraph', ipa: 'ŋ', tip: '鼻音 ng' },
  { p: 'qu', type: 'digraph', ipa: 'kw', tip: 'qu 讀 kw 音' },
  { p: 'kn', type: 'digraph', ipa: 'n', tip: 'k 不發音，讀 n' },
  { p: 'wr', type: 'digraph', ipa: 'r', tip: 'w 不發音，讀 r' },
  // 元音組合 (Vowel Teams) 與 R 控元音
  { p: 'ee', type: 'vowel', ipa: 'iː', tip: '長音 e（像 bee）' },
  { p: 'ea', type: 'vowel', ipa: 'iː', tip: '常讀長音 e（像 tea）' },
  { p: 'ai', type: 'vowel', ipa: 'eɪ', tip: '長音 a（像 rain）' },
  { p: 'ay', type: 'vowel', ipa: 'eɪ', tip: '字尾長音 a（像 day）' },
  { p: 'oa', type: 'vowel', ipa: 'oʊ', tip: '長音 o（像 boat）' },
  { p: 'ow', type: 'vowel', ipa: 'oʊ', tip: '常讀 oʊ / aʊ（像 snow/cow）' },
  { p: 'oo', type: 'vowel', ipa: 'uː', tip: '長短 oo（像 moon/book）' },
  { p: 'ou', type: 'vowel', ipa: 'aʊ', tip: '雙元音 ou（像 house）' },
  { p: 'oi', type: 'vowel', ipa: 'ɔɪ', tip: '雙元音 oi（像 coin）' },
  { p: 'oy', type: 'vowel', ipa: 'ɔɪ', tip: '字尾雙元音 oy（像 boy）' },
  { p: 'au', type: 'vowel', ipa: 'ɔː', tip: '長音 or（像 autumn）' },
  { p: 'aw', type: 'vowel', ipa: 'ɔː', tip: '長音 or（像 draw）' },
  { p: 'ie', type: 'vowel', ipa: 'aɪ', tip: '元音組合 ie' },
  { p: 'ue', type: 'vowel', ipa: 'uː', tip: '長音 u（像 blue）' },
  { p: 'ew', type: 'vowel', ipa: 'uː', tip: '長音 u（像 new）' },
  { p: 'ar', type: 'vowel', ipa: 'ɑːr', tip: 'r 控元音 ar（像 car）' },
  { p: 'er', type: 'vowel', ipa: 'ɜːr', tip: 'r 控元音 er（像 teacher）' },
  { p: 'ir', type: 'vowel', ipa: 'ɜːr', tip: 'r 控元音 ir（像 bird）' },
  { p: 'or', type: 'vowel', ipa: 'ɔːr', tip: 'r 控元音 or（像 fork）' },
  { p: 'ur', type: 'vowel', ipa: 'ɜːr', tip: 'r 控元音 ur（像 nurse）' },
  // 常見開頭子音連讀 (Blends)
  { p: 'bl', type: 'digraph', ipa: 'bl', tip: '連讀 b+l' },
  { p: 'br', type: 'digraph', ipa: 'br', tip: '連讀 b+r' },
  { p: 'cl', type: 'digraph', ipa: 'kl', tip: '連讀 c+l' },
  { p: 'cr', type: 'digraph', ipa: 'kr', tip: '連讀 c+r' },
  { p: 'dr', type: 'digraph', ipa: 'dr', tip: '連讀 d+r' },
  { p: 'fl', type: 'digraph', ipa: 'fl', tip: '連讀 f+l' },
  { p: 'fr', type: 'digraph', ipa: 'fr', tip: '連讀 f+r' },
  { p: 'gl', type: 'digraph', ipa: 'ɡl', tip: '連讀 g+l' },
  { p: 'gr', type: 'digraph', ipa: 'ɡr', tip: '連讀 g+r' },
  { p: 'pl', type: 'digraph', ipa: 'pl', tip: '連讀 p+l' },
  { p: 'pr', type: 'digraph', ipa: 'pr', tip: '連讀 p+r' },
  { p: 'sk', type: 'digraph', ipa: 'sk', tip: '連讀 s+k' },
  { p: 'sl', type: 'digraph', ipa: 'sl', tip: '連讀 s+l' },
  { p: 'sm', type: 'digraph', ipa: 'sm', tip: '連讀 s+m' },
  { p: 'sn', type: 'digraph', ipa: 'sn', tip: '連讀 s+n' },
  { p: 'sp', type: 'digraph', ipa: 'sp', tip: '連讀 s+p' },
  { p: 'st', type: 'digraph', ipa: 'st', tip: '連讀 s+t' },
  { p: 'sw', type: 'digraph', ipa: 'sw', tip: '連讀 s+w' },
  { p: 'tr', type: 'digraph', ipa: 'tr', tip: '連讀 t+r' },
  { p: 'tw', type: 'digraph', ipa: 'tw', tip: '連讀 t+w' }
];

const SINGLE_LETTER_PHONICS = {
  a: { type: 'vowel', ipa: 'æ', tip: '短元音 a（像 apple）' },
  e: { type: 'vowel', ipa: 'ɛ', tip: '短元音 e（像 egg）' },
  i: { type: 'vowel', ipa: 'ɪ', tip: '短元音 i（像 igloo）' },
  o: { type: 'vowel', ipa: 'ɑ', tip: '短元音 o（像 octopus）' },
  u: { type: 'vowel', ipa: 'ʌ', tip: '短元音 u（像 umbrella）' },
  y: { type: 'consonant', ipa: 'j', tip: '字首讀 y，字尾常讀長音 i/e' },
  b: { type: 'consonant', ipa: 'b', tip: '子音 /b/' },
  c: { type: 'consonant', ipa: 'k', tip: '常讀 /k/（e/i/y 前讀 /s/）' },
  d: { type: 'consonant', ipa: 'd', tip: '子音 /d/' },
  f: { type: 'consonant', ipa: 'f', tip: '子音 /f/' },
  g: { type: 'consonant', ipa: 'ɡ', tip: '常讀 /g/（e/i/y 前有時讀 /dʒ/）' },
  h: { type: 'consonant', ipa: 'h', tip: '子音 /h/' },
  j: { type: 'consonant', ipa: 'dʒ', tip: '子音 /dʒ/' },
  k: { type: 'consonant', ipa: 'k', tip: '子音 /k/' },
  l: { type: 'consonant', ipa: 'l', tip: '子音 /l/' },
  m: { type: 'consonant', ipa: 'm', tip: '子音 /m/' },
  n: { type: 'consonant', ipa: 'n', tip: '子音 /n/' },
  p: { type: 'consonant', ipa: 'p', tip: '子音 /p/' },
  q: { type: 'consonant', ipa: 'k', tip: '子音 /k/' },
  r: { type: 'consonant', ipa: 'r', tip: '捲舌音 /r/' },
  s: { type: 'consonant', ipa: 's', tip: '子音 /s/' },
  t: { type: 'consonant', ipa: 't', tip: '子音 /t/' },
  v: { type: 'consonant', ipa: 'v', tip: '咬唇震動 /v/' },
  w: { type: 'consonant', ipa: 'w', tip: '子音 /w/' },
  x: { type: 'consonant', ipa: 'ks', tip: '子音 /ks/' },
  z: { type: 'consonant', ipa: 'z', tip: '震動音 /z/' }
};

// 多音節字常見字尾／音節 IPA 對照表（防止 TTS 把短音節逐個字母串讀）
const MULTI_SYLLABLE_ENDINGS_IPA = {
  ing: 'ɪŋ', tion: 'ʃən', sion: 'ʒən', cian: 'ʃən', ture: 'tʃər', sure: 'ʒər',
  ment: 'mənt', ness: 'nəs', less: 'ləs', ful: 'fʊl', ous: 'əs', ious: 'iəs', eous: 'iəs',
  able: 'əbəl', ible: 'əbəl',
  ble: 'bəl', ple: 'pəl', tle: 'təl', dle: 'dəl', gle: 'ɡəl', kle: 'kəl', fle: 'fəl', cle: 'kəl', zle: 'zəl',
  by: 'bi', cy: 'si', dy: 'di', fy: 'fi', gy: 'dʒi', ky: 'ki', ly: 'li', my: 'mi',
  ny: 'ni', py: 'pi', ry: 'ri', sy: 'si', ty: 'ti', vy: 'vi', zy: 'zi',
  chy: 'tʃi', shy: 'ʃi', thy: 'θi', phy: 'fi',
  er: 'ər', or: 'ər', ar: 'ər', ter: 'tər', der: 'dər', ber: 'bər', ver: 'vər',
  mer: 'mər', ner: 'nər', per: 'pər', ser: 'sər', ger: 'dʒər', cer: 'sər',
  cher: 'tʃər', sher: 'ʃər', ther: 'ðər', ker: 'kər', ler: 'lər',
  ed: 'ɪd', es: 'ɪz', en: 'ən', el: 'əl', al: 'əl', ic: 'ɪk', id: 'ɪd',
  ive: 'ɪv', age: 'ɪdʒ', ist: 'ɪst', est: 'ɪst', ism: 'ɪzəm'
};

const MULTI_SYLLABLE_PREFIXES_IPA = {
  un: 'ʌn', re: 'riː', pre: 'priː', dis: 'dɪs', mis: 'mɪs', non: 'nɑn',
  sub: 'sʌb', super: 'suːpər', inter: 'ɪntər', over: 'oʊvər', under: 'ʌndər',
  ex: 'ɛks', de: 'diː', be: 'biː', co: 'koʊ', con: 'kən', com: 'kəm',
  pro: 'proʊ', per: 'pər', in: 'ɪn', im: 'ɪm', en: 'ɛn', em: 'ɛm', bi: 'baɪ', tri: 'traɪ'
};

const OPEN_VOWEL_LONG_IPA = { a: 'eɪ', e: 'iː', i: 'aɪ', o: 'oʊ', u: 'juː' };
const MAGIC_E_LONG_IPA = { a: 'eɪ', e: 'iː', i: 'aɪ', o: 'oʊ', u: 'juː' };
const MAGIC_E_EXCEPTIONS = new Set(['have', 'come', 'some', 'love', 'give', 'live', 'done', 'none', 'one', 'gone', 'were', 'here', 'there', 'where', 'above', 'glove', 'move', 'prove']);

let phonicsWordList = [];
let activePhonicsWord = '';
let phonicsViewMode = 'syllables'; // 'syllables' | 'chunks' | 'quiz'
let currentPhonicsData = null;

// 砌字小練習狀態
let quizAnswerParts = [];
let quizPoolItems = [];
let quizPickedIds = [];

// ===== 本地快取管理 =====
function getPhonicsCache() {
  try { return JSON.parse(localStorage.getItem(PHONICS_CACHE_KEY)) || {}; }
  catch (e) { return {}; }
}

function savePhonicsCacheEntry(wordKey, patch) {
  const cache = getPhonicsCache();
  cache[wordKey] = { ...(cache[wordKey] || {}), ...patch };
  const keys = Object.keys(cache);
  if (keys.length > 200) delete cache[keys[0]];
  localStorage.setItem(PHONICS_CACHE_KEY, JSON.stringify(cache));
}

function getPreferredEnglishAccent() {
  const cur = document.getElementById('voiceAccent')?.value || 'en-US';
  if (cur.startsWith('en')) return cur;
  const saved = (typeof getStoredPlaySettings === 'function') ? getStoredPlaySettings() : null;
  return saved?.enAccent || 'en-US';
}

// ===== 1. 離線英文音節拆字演算法 =====
function splitIntoSyllables(rawWord) {
  const w = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return [w];

  const suffixes = ['tion', 'sion', 'cian', 'ture', 'ment', 'ness', 'able', 'ible', 'less', 'ious', 'eous', 'ful', 'ing', 'ous', 'ly'];
  const prefixes = ['inter', 'super', 'under', 'over', 'dis', 'pre', 'mis', 'un', 're'];

  let prefix = '';
  let suffix = '';
  let core = w;

  for (const pre of prefixes) {
    if (core.startsWith(pre) && core.length - pre.length >= 3 && /[aeiouy]/.test(core.slice(pre.length))) {
      prefix = pre;
      core = core.slice(pre.length);
      break;
    }
  }

  for (const suf of suffixes) {
    if (core.endsWith(suf) && core.length - suf.length >= 2 && /[aeiouy]/.test(core.slice(0, -suf.length))) {
      suffix = suf;
      core = core.slice(0, -suf.length);
      break;
    }
  }

  const coreParts = syllabifyCore(core);
  const result = [];
  if (prefix) result.push(prefix);
  result.push(...coreParts);
  if (suffix) result.push(suffix);
  return result.filter(Boolean);
}

function syllabifyCore(word) {
  if (word.length <= 3) return [word];

  let cLeEnding = '';
  let stem = word;
  if (/[^aeiou]le$/.test(word) && word.length >= 4 && /[aeiouy]/.test(word.slice(0, -3))) {
    cLeEnding = word.slice(-3);
    stem = word.slice(0, -3);
    if (stem.length <= 3) return [stem, cLeEnding];
  }

  const vowelGroups = [];
  const vRegex = /[aeiouy]+/g;
  let m;
  while ((m = vRegex.exec(stem)) !== null) {
    const isTrailingSilentE = (m[0] === 'e' && m.index === stem.length - 1 && vowelGroups.length > 0);
    if (!isTrailingSilentE) {
      vowelGroups.push({ start: m.index, end: m.index + m[0].length });
    }
  }

  if (vowelGroups.length <= 1) {
    return cLeEnding ? [stem, cLeEnding] : [word];
  }

  const inseparable = new Set(['ch', 'sh', 'th', 'ph', 'wh', 'gh', 'qu', 'bl', 'br', 'cl', 'cr', 'dr', 'fl', 'fr', 'gl', 'gr', 'pl', 'pr', 'tr']);
  const splits = [0];

  for (let i = 0; i < vowelGroups.length - 1; i++) {
    const cStart = vowelGroups[i].end;
    const cEnd = vowelGroups[i + 1].start;
    const cluster = stem.slice(cStart, cEnd);

    if (cluster.length === 0) splits.push(cStart);
    else if (cluster.length === 1) splits.push(cluster === 'x' ? cEnd : cStart);
    else if (cluster.length === 2) {
      if (cluster === 'ck') splits.push(cEnd);
      else if (inseparable.has(cluster)) splits.push(cStart);
      else splits.push(cStart + 1);
    } else {
      const lastTwo = cluster.slice(-2);
      splits.push(inseparable.has(lastTwo) ? cEnd - 2 : cStart + 1);
    }
  }
  splits.push(stem.length);

  const parts = [];
  for (let i = 0; i < splits.length - 1; i++) {
    const seg = stem.slice(splits[i], splits[i + 1]);
    if (seg) parts.push(seg);
  }
  if (cLeEnding) parts.push(cLeEnding);
  return parts;
}

// ===== 2. 音節轉 IPA（解決 Azure 把 ing / dy 讀成逐個字母的問題）=====
function syllableToIpa(rawSyl, sylIdx = 0, totalSyllables = 1) {
  const s = (rawSyl || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return '';

  const isMulti = totalSyllables > 1;
  const isFirst = sylIdx === 0;
  const isLast = sylIdx === totalSyllables - 1;

  // 1) 多音節字尾／固定音組優先查表
  if (isMulti && isLast && MULTI_SYLLABLE_ENDINGS_IPA[s]) {
    return MULTI_SYLLABLE_ENDINGS_IPA[s];
  }
  if (isMulti && isFirst && MULTI_SYLLABLE_PREFIXES_IPA[s]) {
    return MULTI_SYLLABLE_PREFIXES_IPA[s];
  }
  // 任何位置出現 ing / tion / sion / ture / ment 等都直接用標準音標
  if (MULTI_SYLLABLE_ENDINGS_IPA[s] && s.length >= 3 && !/^[a-z]y$/.test(s)) {
    return MULTI_SYLLABLE_ENDINGS_IPA[s];
  }

  // 2) 單一母音獨立音節（例：el-e-phant, fam-i-ly, a-bout）
  if (s.length === 1 && isMulti) {
    const singleV = { a: 'ə', e: 'ə', i: 'ɪ', o: 'oʊ', u: 'juː', y: 'i' };
    if (singleV[s]) return singleV[s];
  }

  // 3) 透過 Phonics 拼讀塊組裝音標
  const { chunks } = tokenizePhonicsChunks(s, { isMultiLast: isMulti && isLast, totalSyllables });

  // 偵測開音節（以單個母音結尾，例如 ta, ma, ba, sta, go, ti）
  const endsWithSingleVowel = (
    s.length >= 2 &&
    /[aeiou]$/.test(s) &&
    !/[aeiou]{2}$/.test(s) &&
    !(s.endsWith('e') && s.length >= 4)
  );

  let ipaParts = chunks.map((c, cIdx) => {
    if (c.type === 'silent') return '';
    // 軟 c / 軟 g 規則（c/g 後接 e, i, y）
    const nextChunk = chunks[cIdx + 1];
    if (c.text === 'c' && nextChunk && /^[eiy]/.test(nextChunk.text)) return 's';
    if (c.text === 'g' && nextChunk && /^[eiy]/.test(nextChunk.text)) return 'dʒ';

    // 開音節字尾單母音讀長音（例如 ta -> teɪ, go -> ɡoʊ, be -> biː）
    if (endsWithSingleVowel && cIdx === chunks.length - 1 && OPEN_VOWEL_LONG_IPA[c.text]) {
      if (c.text === 'u' && cIdx > 0 && /[lrjst]$/.test(chunks[cIdx - 1].text)) return 'uː';
      return OPEN_VOWEL_LONG_IPA[c.text];
    }

    return c.ipa || '';
  });

  // 去除相鄰重複子音（如 hap-py、ball、less）
  let merged = ipaParts.join('');
  merged = merged.replace(/([pbtdkɡfvszmnlr])\1+/g, '$1');
  return merged || s;
}

// ===== 3. 離線 Phonics 拼讀塊分析（含 Magic E 偵測）=====
function tokenizePhonicsChunks(rawWord, opts = {}) {
  const w = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  const hasMagicE = (
    w.length >= 4 &&
    !MAGIC_E_EXCEPTIONS.has(w) &&
    /[aeiou][^aeiouwxy]e$/.test(w) &&
    !/[aeiou]{2}[^aeiou]e$/.test(w)
  );

  const chunks = [];
  let i = 0;
  const limit = hasMagicE ? w.length - 3 : w.length;

  while (i < limit) {
    let matched = null;
    for (const pat of PHONICS_PATTERNS) {
      if (w.startsWith(pat.p, i) && i + pat.p.length <= limit) {
        if (pat.type === 'affix' && i + pat.p.length !== w.length) continue;
        matched = pat;
        break;
      }
    }
    if (matched) {
      chunks.push({ text: matched.p, type: matched.type, ipa: matched.ipa, tip: matched.tip });
      i += matched.p.length;
    } else {
      const ch = w[i];
      const info = SINGLE_LETTER_PHONICS[ch] || { type: 'consonant', ipa: ch, tip: '' };
      let ipa = info.ipa;
      let tip = info.tip;
      let type = info.type;

      // 處理字尾 y（單音節如 fly/sky 讀 aɪ；多音節字尾如 dy/py/ly 讀 i）
      if (ch === 'y' && i === w.length - 1 && w.length >= 2) {
        type = 'vowel';
        if (opts.isMultiLast) {
          ipa = 'i';
          tip = '多音節字尾 y 讀 /i/（像 happy）';
        } else {
          ipa = w.length <= 3 ? 'aɪ' : 'i';
          tip = '字尾 y 讀元音';
        }
      }
      chunks.push({ text: ch, type, ipa, tip });
      i += 1;
    }
  }

  if (hasMagicE) {
    const v = w[w.length - 3];
    const c = w[w.length - 2];
    const cInfo = SINGLE_LETTER_PHONICS[c] || { type: 'consonant', ipa: c, tip: '' };
    chunks.push({
      text: v,
      type: 'vowel',
      ipa: MAGIC_E_LONG_IPA[v] || v,
      tip: `Magic E：元音 ${v} 讀長音（字母本身讀音）`
    });
    chunks.push({ text: c, type: 'consonant', ipa: cInfo.ipa, tip: cInfo.tip });
    chunks.push({ text: 'e', type: 'silent', ipa: '', tip: 'Magic E：字尾 e 唔發音' });
  }

  return { chunks, hasMagicE };
}

function buildLocalPhonicsData(word) {
  const clean = word.toLowerCase().replace(/[^a-z'-]/g, '');
  const syllables = splitIntoSyllables(clean);
  const syllableIpas = syllables.map((s, idx) => syllableToIpa(s, idx, syllables.length));
  const { chunks, hasMagicE } = tokenizePhonicsChunks(clean, { isMultiLast: syllables.length > 1, totalSyllables: syllables.length });

  const tips = [];
  if (hasMagicE) tips.push('✨ Magic E 規則：字尾 e 唔發音，前面元音讀長音');
  chunks.forEach(c => {
    if ((c.type === 'digraph' || c.type === 'affix' || (c.type === 'vowel' && c.text.length >= 2)) && c.tip) {
      tips.push(`「${c.text}」${c.tip}`);
    }
  });

  return {
    word: clean,
    ipa: '',
    syllables,
    syllableIpas,
    chunks,
    hasMagicE,
    summaryTip: tips.slice(0, 3).join(' · ') || '點擊上方每一塊聽發音，再按「慢速拼讀」合起來讀！',
    source: 'local'
  };
}

// ===== 4. 免費字典 API 補上官方 IPA 音標 =====
async function fetchOfficialIpa(word) {
  const key = word.toLowerCase();
  const cached = getPhonicsCache()[key];
  if (cached?.ipa) return cached.ipa;

  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`);
    if (!res.ok) return '';
    const json = await res.json();
    const entry = json?.[0];
    const ipa = entry?.phonetic || entry?.phonetics?.find(p => p.text)?.text || '';
    if (ipa) savePhonicsCacheEntry(key, { ipa });
    return ipa;
  } catch (e) {
    return '';
  }
}

// ===== 5. 選填：Gemini AI 精準拆解（含每個音節 IPA）=====
async function enhancePhonicsWithAI() {
  const apiKey = (typeof getActiveGeminiKey === 'function') ? getActiveGeminiKey() : '';
  if (!apiKey) {
    showToast('請先到「⚙️ 系統設定」填入免費 Gemini Key');
    return;
  }
  if (!activePhonicsWord) return;

  const btn = document.getElementById('btnAiPhonics');
  const origText = btn.innerText;
  btn.disabled = true;
  btn.innerText = '⏳ AI 拆解中...';

  const prompt = `You are a Hong Kong primary school English Phonics teacher. Analyze the English word "${activePhonicsWord}" and return STRICT JSON ONLY (no markdown, no explanation outside JSON):
{
  "ipa": "/.../",
  "syllables": ["syl1", "syl2"],
  "syllableIpas": ["ipa_of_syl1_without_slashes", "ipa_of_syl2_without_slashes"],
  "chunks": [
    {"text": "chunk", "type": "vowel|digraph|consonant|affix|silent", "ipa": "ipa_without_slashes", "tip": "short Traditional Chinese phonics note"}
  ],
  "summaryTip": "1 concise Traditional Chinese (Hong Kong) memory/phonics tip for primary students"
}
Make sure syllableIpas has the exact same length as syllables, and concatenating chunks[].text equals "${activePhonicsWord}".`;

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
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
    const parsed = JSON.parse(raw);

    if (Array.isArray(parsed.syllables) && Array.isArray(parsed.chunks) && parsed.chunks.length > 0) {
      const sylIpas = (Array.isArray(parsed.syllableIpas) && parsed.syllableIpas.length === parsed.syllables.length)
        ? parsed.syllableIpas.map(x => String(x || '').replace(/\//g, '').trim())
        : parsed.syllables.map((s, i) => syllableToIpa(s, i, parsed.syllables.length));

      const merged = {
        word: activePhonicsWord,
        ipa: parsed.ipa || currentPhonicsData?.ipa || '',
        syllables: parsed.syllables,
        syllableIpas: sylIpas,
        chunks: parsed.chunks,
        hasMagicE: currentPhonicsData?.hasMagicE || false,
        summaryTip: parsed.summaryTip || '',
        source: 'ai'
      };
      savePhonicsCacheEntry(activePhonicsWord, merged);
      currentPhonicsData = merged;
      renderPhonicsBody();
      showToast('✨ AI 精準 Phonics 拆解完成');
    } else {
      throw new Error('Invalid AI JSON');
    }
  } catch (err) {
    console.warn('AI Phonics error:', err);
    showToast('❌ AI 拆解失敗，已保留離線拆字結果');
  } finally {
    btn.disabled = false;
    btn.innerText = origText;
  }
}

// ===== 6. 開啟與渲染 Phonics 拆字頁 =====
function extractEnglishWords(text) {
  const matches = (text || '').match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g) || [];
  const seen = new Set();
  const list = [];
  for (const w of matches) {
    const clean = w.replace(/^['-]+|['-]+$/g, '');
    if (clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push(clean);
    }
  }
  return list;
}

function openPhonicsModal(sentenceText) {
  const words = extractEnglishWords(sentenceText);
  if (words.length === 0) {
    showToast('這一句沒有可拆解的英文生字');
    return;
  }

  phonicsWordList = words;
  phonicsViewMode = 'syllables';
  document.getElementById('phonicsModal').classList.add('active');
  selectPhonicsWord(words[0]);
}

function closePhonicsModal() {
  if (typeof stopAudio === 'function') stopAudio();
  document.getElementById('phonicsModal').classList.remove('active');
}

function renderPhonicsWordTabs() {
  const container = document.getElementById('phonicsWordTabs');
  container.innerHTML = '';
  phonicsWordList.forEach(w => {
    const btn = document.createElement('button');
    btn.className = 'phonics-word-tab' + (w.toLowerCase() === activePhonicsWord ? ' active' : '');
    btn.innerText = w;
    btn.onclick = () => selectPhonicsWord(w);
    container.appendChild(btn);
  });
}

async function selectPhonicsWord(word) {
  const key = word.toLowerCase();
  activePhonicsWord = key;
  renderPhonicsWordTabs();

  const cached = getPhonicsCache()[key];
  if (cached && cached.source === 'ai') {
    if (!Array.isArray(cached.syllableIpas)) {
      cached.syllableIpas = cached.syllables.map((s, i) => syllableToIpa(s, i, cached.syllables.length));
    }
    currentPhonicsData = cached;
  } else {
    currentPhonicsData = buildLocalPhonicsData(word);
    if (cached?.ipa) currentPhonicsData.ipa = cached.ipa;
  }

  if (phonicsViewMode === 'quiz') initPhonicsQuizState();
  renderPhonicsBody();

  if (!currentPhonicsData.ipa) {
    const ipa = await fetchOfficialIpa(key);
    if (ipa && activePhonicsWord === key) {
      currentPhonicsData.ipa = ipa;
      const ipaEl = document.getElementById('phonicsIpaText');
      if (ipaEl) ipaEl.innerText = ipa;
    }
  }
}

function setPhonicsViewMode(mode) {
  phonicsViewMode = mode;
  if (mode === 'quiz') initPhonicsQuizState();
  renderPhonicsBody();
}

function renderPhonicsBody() {
  if (!currentPhonicsData) return;

  document.getElementById('phonicsMainWord').innerText = currentPhonicsData.word;
  document.getElementById('phonicsIpaText').innerText = currentPhonicsData.ipa || '點擊音節或拼讀塊聽發音';

  ['syllables', 'chunks', 'quiz'].forEach(m => {
    const el = document.getElementById('phonicsTab_' + m);
    if (el) el.classList.toggle('active', phonicsViewMode === m);
  });

  const aiBtn = document.getElementById('btnAiPhonics');
  if (aiBtn) {
    const hasKey = Boolean(typeof getActiveGeminiKey === 'function' && getActiveGeminiKey());
    aiBtn.style.display = hasKey ? 'inline-flex' : 'none';
    aiBtn.innerText = currentPhonicsData.source === 'ai' ? '✨ 已用 AI 拆解' : '✨ AI 精準拆解';
  }

  const stage = document.getElementById('phonicsStage');
  const tipBox = document.getElementById('phonicsTipBox');
  const legend = document.getElementById('phonicsLegend');

  if (phonicsViewMode === 'syllables') {
    legend.style.display = 'none';
    const syls = currentPhonicsData.syllables;
    const ipas = currentPhonicsData.syllableIpas || syls.map((s, i) => syllableToIpa(s, i, syls.length));
    stage.innerHTML = `<div class="phonics-tiles-wrap">${
      syls.map((s, idx) => `
        <button class="phonics-syl-tile syl-color-${idx % 4}" onclick="playSyllableTile(${idx}, this)">
          <span class="syl-text">${escapeXml(s)}</span>
          <span class="syl-sub">/${escapeXml(ipas[idx] || s)}/</span>
        </button>
      `).join('<span class="phonics-dot-sep">·</span>')
    }</div>`;
    tipBox.innerText = `共 ${syls.length} 個音節：${syls.join(' - ')} · ${currentPhonicsData.summaryTip}`;
  } else if (phonicsViewMode === 'chunks') {
    legend.style.display = 'flex';
    const chunks = currentPhonicsData.chunks;
    stage.innerHTML = `<div class="phonics-tiles-wrap">${
      chunks.map((c, idx) => `
        <button class="phonics-chunk-tile type-${c.type}" onclick="playChunkTile(${idx}, this)">
          <span class="chunk-letters">${escapeXml(c.text)}</span>
          <span class="chunk-ipa">${c.type === 'silent' ? '不發音' : (c.ipa ? '/' + escapeXml(c.ipa) + '/' : '')}</span>
        </button>
      `).join('')
    }</div>`;
    tipBox.innerText = currentPhonicsData.summaryTip;
  } else {
    legend.style.display = 'none';
    renderPhonicsQuizUI(stage, tipBox);
  }
}

// ===== 7. 語音發聲（全面套用 IPA <phoneme>，絕不誤讀成逐個字母）=====
function pulseTile(el) {
  if (!el) return;
  el.classList.add('speaking');
  setTimeout(() => el.classList.remove('speaking'), 480);
}

function playPhonicsFullWord() {
  if (!currentPhonicsData) return;
  const word = currentPhonicsData.word;
  const accent = getPreferredEnglishAccent();
  playCustomSsml(`<prosody rate="0.85">${escapeXml(word)}</prosody>`, `word|${word}`, word, accent);
}

function playSyllableTile(idx, el) {
  pulseTile(el);
  if (!currentPhonicsData) return;
  const syl = currentPhonicsData.syllables[idx];
  if (!syl) return;
  const ipa = (currentPhonicsData.syllableIpas && currentPhonicsData.syllableIpas[idx])
    || syllableToIpa(syl, idx, currentPhonicsData.syllables.length);
  const accent = getPreferredEnglishAccent();
  const ssml = ipa
    ? `<prosody rate="0.82"><phoneme alphabet="ipa" ph="${escapeXml(ipa)}">${escapeXml(syl)}</phoneme></prosody>`
    : `<prosody rate="0.82">${escapeXml(syl)}</prosody>`;
  playCustomSsml(ssml, `syl_ipa|${syl}|${ipa}`, syl, accent);
}

function playChunkTile(idx, el) {
  pulseTile(el);
  const c = currentPhonicsData?.chunks?.[idx];
  if (!c) return;
  if (c.tip) document.getElementById('phonicsTipBox').innerText = `「${c.text}」：${c.tip}`;
  if (c.type === 'silent') {
    showToast(`「${c.text}」在這裏不發音`);
    return;
  }
  const accent = getPreferredEnglishAccent();
  const ssml = c.ipa
    ? `<prosody rate="0.82"><phoneme alphabet="ipa" ph="${escapeXml(c.ipa)}">${escapeXml(c.text)}</phoneme></prosody>`
    : `<prosody rate="0.82">${escapeXml(c.text)}</prosody>`;
  playCustomSsml(ssml, `chunk_ipa|${c.text}|${c.ipa}`, c.text, accent);
}

function playPhonicsBlend() {
  if (!currentPhonicsData) return;
  const accent = getPreferredEnglishAccent();
  const word = currentPhonicsData.word;
  let seqSsml = '';

  if (phonicsViewMode === 'chunks') {
    seqSsml = currentPhonicsData.chunks
      .filter(c => c.type !== 'silent')
      .map(c => c.ipa
        ? `<phoneme alphabet="ipa" ph="${escapeXml(c.ipa)}">${escapeXml(c.text)}</phoneme>`
        : escapeXml(c.text))
      .join('<break time="380ms"/>');
  } else {
    const syls = currentPhonicsData.syllables;
    const ipas = currentPhonicsData.syllableIpas || syls.map((s, i) => syllableToIpa(s, i, syls.length));
    seqSsml = syls
      .map((s, idx) => ipas[idx]
        ? `<phoneme alphabet="ipa" ph="${escapeXml(ipas[idx])}">${escapeXml(s)}</phoneme>`
        : escapeXml(s))
      .join('<break time="420ms"/>');
  }

  const fullSsml = `<prosody rate="0.82">${seqSsml}<break time="600ms"/>${escapeXml(word)}</prosody>`;
  playCustomSsml(fullSsml, `blend_ipa|${phonicsViewMode}|${word}`, `${currentPhonicsData.syllables.join(', ')}, ${word}`, accent);
}

function playPhonicsSpelling() {
  if (!currentPhonicsData) return;
  const accent = getPreferredEnglishAccent();
  const word = currentPhonicsData.word;
  const lettersSsml = word.replace(/[^a-z]/gi, '').toUpperCase().split('')
    .map(ch => `<say-as interpret-as="characters">${ch}</say-as>`)
    .join('<break time="220ms"/>');
  const fullSsml = `<prosody rate="0.9">${lettersSsml}<break time="550ms"/>${escapeXml(word)}</prosody>`;
  playCustomSsml(fullSsml, `spell|${word}`, `${word.split('').join(' ')}, ${word}`, accent);
}

// ===== 8. 🧩 Phonics 砌字小練習 =====
function initPhonicsQuizState() {
  if (!currentPhonicsData) return;
  const useSyllables = (currentPhonicsData.syllables.length >= 2);
  const rawParts = useSyllables
    ? currentPhonicsData.syllables.map((text, idx) => ({
        text,
        ipa: (currentPhonicsData.syllableIpas && currentPhonicsData.syllableIpas[idx])
          || syllableToIpa(text, idx, currentPhonicsData.syllables.length)
      }))
    : currentPhonicsData.chunks.map(c => ({ text: c.text, ipa: c.ipa || '' }));

  quizAnswerParts = rawParts;
  quizPickedIds = [];
  quizPoolItems = rawParts.map((item, idx) => ({ id: idx, text: item.text, ipa: item.ipa }));

  if (quizPoolItems.length > 1) {
    const origOrder = quizPoolItems.map(x => x.text).join('|');
    for (let t = 0; t < 6; t++) {
      for (let i = quizPoolItems.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [quizPoolItems[i], quizPoolItems[j]] = [quizPoolItems[j], quizPoolItems[i]];
      }
      if (quizPoolItems.map(x => x.text).join('|') !== origOrder) break;
    }
  }
}

function renderPhonicsQuizUI(stage, tipBox) {
  const slotsHtml = quizAnswerParts.map((_, idx) => {
    const pickedId = quizPickedIds[idx];
    const item = pickedId !== undefined ? quizPoolItems.find(x => x.id === pickedId) : null;
    return `<div class="quiz-slot ${item ? 'filled' : ''}">${item ? escapeXml(item.text) : ''}</div>`;
  }).join('');

  const poolHtml = quizPoolItems.map(item => {
    const used = quizPickedIds.includes(item.id);
    return `<button class="quiz-pool-chip ${used ? 'used' : ''}" ${used ? 'disabled' : ''} onclick="pickPhonicsQuizTile(${item.id})">${escapeXml(item.text)}</button>`;
  }).join('');

  stage.innerHTML = `
    <div class="quiz-slots-row">${slotsHtml}</div>
    <div class="quiz-pool-row">${poolHtml}</div>
    <div style="margin-top:10px; display:flex; justify-content:center; gap:8px;">
      <button class="btn btn-secondary btn-sm" onclick="resetPhonicsQuiz()">🔄 重新洗牌</button>
    </div>
  `;
  tipBox.innerText = quizPickedIds.length === quizAnswerParts.length
    ? `🎉 拼對了「${currentPhonicsData.word}」！`
    : '聽發音後，按正確順序點選下方拼讀塊砌出生字！';
}

function pickPhonicsQuizTile(itemId) {
  const item = quizPoolItems.find(x => x.id === itemId);
  if (!item) return;
  const expected = quizAnswerParts[quizPickedIds.length];

  if (item.text === expected.text) {
    quizPickedIds.push(itemId);
    renderPhonicsBody();
    if (quizPickedIds.length === quizAnswerParts.length) {
      showToast(`🎉 拼對了「${currentPhonicsData.word}」！`);
      playPhonicsFullWord();
    } else {
      const accent = getPreferredEnglishAccent();
      const ssml = item.ipa
        ? `<prosody rate="0.82"><phoneme alphabet="ipa" ph="${escapeXml(item.ipa)}">${escapeXml(item.text)}</phoneme></prosody>`
        : `<prosody rate="0.82">${escapeXml(item.text)}</prosody>`;
      playCustomSsml(ssml, `quiz_ipa|${item.text}|${item.ipa}`, item.text, accent);
    }
  } else {
    showToast('差少少，再聽一次試試！');
  }
}

function resetPhonicsQuiz() {
  initPhonicsQuizState();
  renderPhonicsBody();
}
