/**
 * @features/service-requests/lib/serviceMatching
 *
 * Pencocokan teks & perintah suara untuk halaman publik Lab-FST.
 *
 * Aturan main:
 * - Frasa utuh harus benar-benar ada di judul (bukan sekadar potongan kata),
 *   supaya hasil pencarian dan jawaban suara tidak ambigu.
 * - Pencocokan kata memakai kesamaan utuh atau substring untuk kata
 *   minimal 5 huruf ("pinjam" ↔ "peminjaman"), tanpa stemming-agresif.
 */

/** Kata umum yang tidak membawa makna layanan. */
const STOPWORDS = new Set([
  "abis",
  "ada",
  "adalah",
  "aja",
  "aku",
  "akan",
  "anda",
  "antara",
  "apa",
  "apakah",
  "atas",
  "atau",
  "ayo",
  "bagai",
  "bagaiapa",
  "bagi",
  "bagaimana",
  "baru",
  "belum",
  "bisa",
  "boleh",
  "bolehkah",
  "buat",
  "bukan",
  "cari",
  "carikan",
  "cara",
  "cuma",
  "dalam",
  "dan",
  "dapat",
  "dari",
  "dekat",
  "dengan",
  "di",
  "dia",
  "doang",
  "dua",
  "enggak",
  "gak",
  "gimana",
  "gini",
  "gitu",
  "hanya",
  "ingin",
  "ini",
  "itu",
  "jadi",
  "juga",
  "kalau",
  "kak",
  "kamu",
  "kapan",
  "kenapa",
  "kita",
  "ke",
  "kembali",
  "kok",
  "lagi",
  "lain",
  "lalu",
  "maka",
  "mampu",
  "mau",
  "min",
  "minta",
  "mohon",
  "mulai",
  "namun",
  "oleh",
  "pada",
  "pake",
  "pakai",
  "para",
  "perlu",
  "please",
  "pengen",
  "pun",
  "saat",
  "saja",
  "sama",
  "sambil",
  "saya",
  "sebagai",
  "sebuah",
  "secara",
  "sehingga",
  "sejak",
  "sekarang",
  "selain",
  "semua",
  "serta",
  "sesuatu",
  "setelah",
  "sih",
  "sudah",
  "supaya",
  "tadi",
  "tahu",
  "tanpa",
  "tapi",
  "telah",
  "tentang",
  "tersebut",
  "tetap",
  "tidak",
  "tolong",
  "tuh",
  "untuk",
  "yaitu",
  "yang",
])

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** Kata dari teks, tanpa kata umum. */
export function meaningfulTokens(text: string): string[] {
  return normalizeText(text)
    .split(" ")
    .filter((token) => token.length > 0 && !STOPWORDS.has(token))
}

/**
 * Dua kata dianggap sama bila identik, atau salah satunya memuat yang lain
 * (minimal 5 huruf) —mis. "pinjam" dengan "peminjaman" — atau kemiripan
 * karakter-nya tinggi ("mengajukan" dengan "pengajuan").
 */
function tokenMatches(queryToken: string, targetToken: string): boolean {
  if (queryToken === targetToken) return true
  const shortest = Math.min(queryToken.length, targetToken.length)
  if (shortest < 5) return false
  if (queryToken.includes(targetToken) || targetToken.includes(queryToken)) return true
  return similarity(queryToken, targetToken) >= 0.55
}

function bigrams(value: string): string[] {
  const result: string[] = []
  for (let i = 0; i < value.length - 1; i += 1) result.push(value.slice(i, i + 2))
  return result
}

/** Kemiripan dua kalimat (0–1) berbasis bigram. */
export function similarity(a: string, b: string): number {
  const left = normalizeText(a)
  const right = normalizeText(b)
  if (!left || !right) return 0
  if (left === right) return 1

  const leftBigrams = bigrams(left)
  const rightBigrams = bigrams(right)
  if (leftBigrams.length === 0 || rightBigrams.length === 0) return 0

  const counts = new Map<string, number>()
  for (const gram of leftBigrams) counts.set(gram, (counts.get(gram) ?? 0) + 1)

  let hits = 0
  for (const gram of rightBigrams) {
    const available = counts.get(gram) ?? 0
    if (available > 0) {
      hits += 1
      counts.set(gram, available - 1)
    }
  }

  return (2 * hits) / (leftBigrams.length + rightBigrams.length)
}

/**
 * Kata kerja yang sering muncul dalam perintah lisan tetapi tidak pernah
 * menjadi bagian dari judul — diabaikan saat pencocokan.
 */
const NOISE_WORDS = new Set([
  "ajukan",
  "bikin",
  "buka",
  "chat",
  "gunakan",
  "halaman",
  "hubungkan",
  "hubungi",
  "kirim",
  "kirimkan",
  "lewat",
  "link",
  "melalui",
  "lihat",
  "minta",
  "mintakan",
  "pakai",
  "form",
  "page",
  "telepon",
  "telpon",
  "via",
  "tampilkan",
])

/** Kata generik pada judul layanan — tidak dipakai untuk menilai keyakinan. */
const GENERIC_TITLE_WORDS = new Set([
  "pengajuan",
  "permintaan",
  "surat",
  "keterangan",
  "layanan",
  "pelayanan",
])

/**
 * Apakah salah satu kata kunci pada perintah cocok dengan salah satu kata
 * pada teks target. Dipakai untuk pencocokan berbasis label (mis. "WhatsApp").
 */
export function keywordMatches(query: string, target: string): boolean {
  const keywords = meaningfulTokens(query)
  const targets = meaningfulTokens(target)
  if (keywords.length === 0 || targets.length === 0) return false
  return keywords.some((keyword) => targets.some((token) => tokenMatches(keyword, token)))
}

export interface TitleMatch {
  /** 0–1: bagian dari kata khas judul yang diucapkan pengguna. */
  score: number
  /** Semua kata kunci ada di judul. */
  matched: boolean
  /** Kata kunci yang tidak ditemukan di judul. */
  missing: string[]
  /** Jumlah kata kunci yang ditemukan. */
  matchedTokens: number
}

/**
 * Mencocokkan perintah dengan judul layanan.
 *
 * - Syarat "matched": seluruh kata kunci (tanpa kata umum) ada di judul.
 *   Inilah yang membuat hasil pencarian tidak lagi asal muncul.
 * - "score": bagian dari kata khas judul yang ikut diucapkan, dipakai sebagai
 *   tingkat keyakinan untuk membuka halaman secara otomatis.
 */
export function matchTitle(
  query: string,
  title: string,
  options: { ignoreNoise?: boolean } = {},
): TitleMatch {
  const keywords = meaningfulTokens(query)
  const titleKeywords = meaningfulTokens(title)

  if (keywords.length === 0) {
    return { score: 0, matched: false, missing: [], matchedTokens: 0 }
  }

  const matchedKeywords: string[] = []
  const unmatchedKeywords: string[] = []

  for (const keyword of keywords) {
    if (titleKeywords.some((token) => tokenMatches(keyword, token))) {
      matchedKeywords.push(keyword)
    } else {
      unmatchedKeywords.push(keyword)
    }
  }

  const blocking = options.ignoreNoise
    ? unmatchedKeywords.filter((word) => !NOISE_WORDS.has(word))
    : unmatchedKeywords

  if (blocking.length > 0 || matchedKeywords.length === 0) {
    return { score: 0, matched: false, missing: blocking, matchedTokens: matchedKeywords.length }
  }

  const distinctive = titleKeywords.filter((token) => !GENERIC_TITLE_WORDS.has(token))
  const denominator = distinctive.length > 0 ? distinctive.length : titleKeywords.length
  const covered = distinctive.filter((token) =>
    matchedKeywords.some((keyword) => tokenMatches(keyword, token)),
  ).length
  const score = denominator > 0 ? covered / denominator : 0

  return { score, matched: true, missing: [], matchedTokens: matchedKeywords.length }
}

/**
 * Cocok pada keterangan: seluruh kata kunci harus benar-benar ada di
 * deskripsi, dan kueri harus cukup spesifik (≥2 kata atau 1 kata ≥5 huruf).
 */
export function matchDescription(query: string, description: string): boolean {
  const keywords = meaningfulTokens(query).filter((word) => !NOISE_WORDS.has(word))
  if (keywords.length === 0) return false
  if (keywords.length === 1 && keywords[0].length < 5) return false

  const descriptionTokens = normalizeText(description).split(" ").filter(Boolean)
  return keywords.every((keyword) =>
    descriptionTokens.some((token) => tokenMatches(keyword, token)),
  )
}
