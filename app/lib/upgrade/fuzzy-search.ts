/**
 * Pencarian fuzzy multi-bidang untuk Reservio Insights (v5).
 * Modul murni (tanpa dependensi server/klien) sehingga dipakai bersama oleh
 * endpoint API dan fallback demo di browser.
 */

export type FuzzyField = {
  field: string;
  text: string | null | undefined;
  weight?: number;
};

export type FuzzyMatch = {
  score: number;
  matched: boolean;
  matchedFields: string[];
};

/** Normalisasi: huruf kecil, buang diakritik, tanda baca menjadi spasi. */
export function normalizeText(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function tokenize(input: string): string[] {
  const n = normalizeText(input);
  return n.length === 0 ? [] : n.split(/\s+/).filter(Boolean);
}

/** Jarak edit sederhana (optimal string alignment) dengan batas maksimum. */
export function editDistance(a: string, b: string, max = 2): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  let prev = new Array<number>(cols);
  let curr = new Array<number>(cols);
  for (let j = 0; j < cols; j++) prev[j] = j;
  for (let i = 1; i < rows; i++) {
    curr[0] = i;
    let rowMin = curr[0]!;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev[j - 2]! + 1);
      }
      curr[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const swap = prev;
    prev = curr;
    curr = swap;
  }
  return prev[cols - 1]!;
}

/** Apakah `needle` adalah subsequence dari `haystack` (semua karakter berurutan). */
function isSubsequence(needle: string, haystack: string): boolean {
  if (needle.length === 0) return true;
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j++) {
    if (haystack[j] === needle[i]) i++;
  }
  return i === needle.length;
}

/** Skor satu token terhadap teks yang sudah dinormalisasi. */
function scoreToken(token: string, text: string, words: string[]): number {
  if (!token || !text) return 0;
  if (text === token) return 100;
  const wordIndex = words.indexOf(token);
  if (wordIndex >= 0) return 88;
  if (text.startsWith(token)) return 82;
  for (const w of words) {
    if (w.startsWith(token)) return 76;
  }
  if (text.includes(token)) return 68;
  for (const w of words) {
    if (w.includes(token)) return 58;
  }
  // Toleransi typo: token ≥ 4 karakter, jarak edit maksimal 1 (atau 2 untuk token panjang).
  if (token.length >= 4) {
    const maxDist = token.length >= 8 ? 2 : 1;
    for (const w of words) {
      if (Math.abs(w.length - token.length) > maxDist) continue;
      if (editDistance(token, w, maxDist) <= maxDist) return 46 - maxDist * 4;
      if (w.length > token.length + 2 && editDistance(token, w.slice(0, token.length + maxDist), maxDist) <= maxDist) {
        return 40;
      }
    }
  }
  // Subsequence untuk singkatan / pencarian sebagian (mis. "bkn" → "booking").
  if (token.length >= 3 && text.length <= 60 && isSubsequence(token, text.replace(/\s+/g, ""))) {
    return 30;
  }
  return 0;
}

export type FuzzyScoreResult = {
  score: number;
  matched: boolean;
  matchedTokens: number;
  totalTokens: number;
};

/** Skor seluruh query terhadap satu teks. Query multi-kata harus cocok semua token. */
export function fuzzyScore(query: string, text: string | null | undefined): FuzzyScoreResult {
  const tokens = tokenize(query);
  if (tokens.length === 0) return { score: 0, matched: true, matchedTokens: 0, totalTokens: 0 };
  const norm = normalizeText(text ?? "");
  if (!norm) return { score: 0, matched: false, matchedTokens: 0, totalTokens: tokens.length };
  const words = norm.split(/\s+/).filter(Boolean);
  let total = 0;
  let matchedTokens = 0;
  for (const token of tokens) {
    const s = scoreToken(token, norm, words);
    if (s > 0) {
      matchedTokens++;
      total += s;
    }
  }
  const all = matchedTokens === tokens.length;
  if (!all) {
    // Tetap beri skor parsial rendah agar hasil relevan tidak hilang total pada multi-kata.
    return { score: total / tokens.length, matched: total > 0, matchedTokens, totalTokens: tokens.length };
  }
  const phraseBonus = norm.includes(tokens.join(" ")) ? 18 : 0;
  return { score: total / tokens.length + phraseBonus, matched: true, matchedTokens, totalTokens: tokens.length };
}

/** Cocokkan query dengan beberapa bidang berbobot, kembalikan skor terbaik + bidang yang cocok. */
export function matchFields(query: string, fields: FuzzyField[]): FuzzyMatch {
  const tokens = tokenize(query);
  if (tokens.length === 0) return { score: 0, matched: true, matchedFields: [] };
  let best = 0;
  let anyMatched = false;
  const matchedFields: string[] = [];
  for (const f of fields) {
    if (!f.text) continue;
    const res = fuzzyScore(query, f.text);
    if (!res.matched || res.score <= 0) continue;
    const weighted = res.score * (f.weight ?? 1) * (0.75 + 0.25 * (res.matchedTokens / Math.max(1, res.totalTokens)));
    if (res.matchedTokens === res.totalTokens) anyMatched = true;
    if (weighted > 0) matchedFields.push(f.field);
    if (weighted > best) best = weighted;
  }
  return { score: Math.round(best * 10) / 10, matched: anyMatched || best > 0, matchedFields };
}

export type HighlightSegment = { text: string; match: boolean };

/**
 * Memecah teks menjadi segmen aman untuk disorot di UI (tanpa HTML mentah).
 * Semua segmen dirender sebagai teks React, sehingga aman dari XSS.
 */
export function highlightSegments(text: string, query: string): HighlightSegment[] {
  if (!text) return [];
  const tokens = Array.from(new Set(tokenize(query).filter((t) => t.length > 0))).sort((a, b) => b.length - a.length);
  if (tokens.length === 0) return [{ text, match: false }];

  const lower = text.toLowerCase();
  // Peta indeks huruf kecil → indeks asli agar pencocokan accent/spasi tetap aman.
  const normChars: string[] = [];
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const n = ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    for (const nc of n) {
      if (/[a-z0-9]/.test(nc)) {
        normChars.push(nc);
        map.push(i);
      }
    }
  }
  const normStr = normChars.join("");
  const ranges: Array<{ start: number; end: number }> = [];
  for (const token of tokens) {
    let idx = 0;
    while (idx <= lower.length) {
      const pos = normStr.indexOf(token, idx);
      if (pos < 0) break;
      const startOrig = map[pos]!;
      const endOrig = (pos + token.length - 1 < map.length ? map[pos + token.length - 1]! : startOrig) + 1;
      ranges.push({ start: startOrig, end: endOrig });
      idx = pos + token.length;
      if (ranges.length > 40) break;
    }
  }
  if (ranges.length === 0) return [{ text, match: false }];
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Array<{ start: number; end: number }> = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const r of merged) {
    if (r.start > cursor) segments.push({ text: text.slice(cursor, r.start), match: false });
    segments.push({ text: text.slice(r.start, r.end), match: true });
    cursor = r.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false });
  return segments;
}

/** Ambil saran kata kunci dari daftar item berdasarkan kecocokan fuzzy. */
export function buildSuggestions(query: string, candidates: string[], limit = 6): string[] {
  const cleaned = candidates.map((c) => c.trim()).filter((c) => c.length >= 2);
  if (tokenize(query).length === 0) return Array.from(new Set(cleaned)).slice(0, limit);
  const scored = cleaned
    .map((c) => ({ c, s: fuzzyScore(query, c).score }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.c.localeCompare(b.c));
  return Array.from(new Set(scored.map((x) => x.c))).slice(0, limit);
}
