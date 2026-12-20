// Looks for personal data in the text a captured page shows: emails, phone numbers, card numbers,
// street addresses, ID numbers, tokens, and health terms (medications, substances, diagnoses).
// capture.mjs runs it on every screenshot and every demo step, and ocr.mjs feeds it the text read from
// the images themselves (charts, photos, stills drawn outside a browser). It's a safety net, not proof:
// OCR misreads small or stylized text, and a face or a map pin is personal data no pattern will find.

// Made-up values that are fine to show.
const SAFE_EMAIL = /@(example\.(com|org|net)|test\.com|.*\.test|.*\.example|.*\.invalid|localhost)$/i;
// Card numbers payment providers publish for testing (Stripe, Braintree, Adyen…): they show up in templates and docs.
const TEST_CARDS = new Set([
  "4242424242424242", "4000056655665556", "4000002500003155", "4000000000000002", "4000000000009995", "4000000000000077",
  "4111111111111111", "4012888888881881", "5555555555554444", "5200828282828210", "5105105105105100", "5500000000000004",
  "2223003122003222", "378282246310005", "371449635398431", "6011111111111117", "6011000990139424", "3056930009020004",
  "36227206271667", "3566002020360505", "6200000000000005",
]);
const FAKE_LAST4 = /^(?:(\d)\1{3}|1234|4242|4444|5555|0005)$/; // placeholders and test-card endings
const SAFE_PHONE = /\b555[-.\s]?01\d\d\b|\(?\d{3}\)?[-.\s]?555[-.\s]?\d{4}/; // 555 numbers are fictional

// Health terms worth a second look before a screenshot goes public. Lowercase, whole words.
const HEALTH_TERMS = [
  // ADHD, mood, anxiety, sleep
  "adderall", "vyvanse", "ritalin", "concerta", "focalin", "strattera", "modafinil",
  "xanax", "klonopin", "ativan", "valium", "ambien", "trazodone",
  "zoloft", "sertraline", "lexapro", "escitalopram", "prozac", "fluoxetine", "wellbutrin", "bupropion", "paxil", "celexa", "cymbalta", "effexor",
  "lithium", "lamictal", "seroquel", "abilify",
  // other prescriptions people track
  "accutane", "finasteride", "minoxidil", "testosterone", "trt", "ozempic", "wegovy", "mounjaro", "semaglutide", "tirzepatide",
  "truvada", "valtrex", "metformin", "insulin",
  // substances
  "cannabis", "marijuana", "thc", "nicotine", "vape", "cocaine", "mdma", "psilocybin", "kratom",
  // conditions
  "adhd", "depression", "anxiety disorder", "bipolar", "ptsd", "ocd", "hiv", "herpes", "diagnosis", "diagnosed",
];
const TERM_RE = new RegExp(`\\b(${HEALTH_TERMS.map((t) => t.replace(/ /g, "\\s+")).join("|")})\\b`, "gi");

const CHECKS = [
  { kind: "email", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.(?:[a-z]{2,}|[A-Z]{2,})/g, skip: (m) => SAFE_EMAIL.test(m) },
  { kind: "phone number", re: /(?<![\d$.,])(?:\+1[-.\s]?)?\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b(?![\d%])/g, skip: (m) => SAFE_PHONE.test(m) },
  { kind: "card number", re: /\b(?:\d[ -]?){12,18}\d\b/g, skip: (m) => !luhn(m.replace(/\D/g, "")) || TEST_CARDS.has(m.replace(/\D/g, "")) },
  { kind: "card ending", re: /(?:••|••|\*{2,}|x{3,}|ending in|ends in|last 4:?)\s?\d{4}\b/gi, skip: (m) => FAKE_LAST4.test(m.slice(-4)) },
  { kind: "SSN", re: /\b\d{3}-\d{2}-\d{4}\b/g },
  { kind: "street address", re: /(?<![\d-])\b\d{2,6}[ \t]+(?:[NSEW]\.?[ \t]+)?[A-Z][a-z]+(?:\s[A-Z][a-z]+){0,3}\s(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Ct|Court|Way|Pl|Place|Pkwy|Parkway|Cir|Circle|Ter|Terrace)\b\.?/g },
  { kind: "token", re: /\b(?:sk-[A-Za-z0-9_-]{16,}|sk_live_[A-Za-z0-9]{10,}|ghp_[A-Za-z0-9]{20,}|xox[bp]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,})/g },
  { kind: "health term", re: TERM_RE },
];

function luhn(digits) {
  if (digits.length < 13 || digits.length > 19 || /^(\d)\1+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** Show enough to find it, not enough to leak it. Health terms are shown as is. */
export function mask(kind, s) {
  if (kind === "health term") return s;
  if (kind === "email") return s.replace(/^(.{2}).*(@.*)$/, "$1…$2");
  if (s.length <= 6) return s.replace(/\d(?=\d{2})/g, "•");
  return `${s.slice(0, 3)}…${s.slice(-2)}`;
}

/**
 * Personal-data findings in one page's text. `allow` is a list of strings or /regex/ strings the user
 * said are fine to show (e.g. a public contact email). Returns [{ kind, match }], de-duplicated.
 */
export function scanText(text, allow = []) {
  const allowed = allow.map((a) => (a.startsWith("/") && a.lastIndexOf("/") > 0 ? new RegExp(a.slice(1, a.lastIndexOf("/")), a.slice(a.lastIndexOf("/") + 1) || "i") : a.toLowerCase()));
  const isAllowed = (m) => allowed.some((a) => (typeof a === "string" ? m.toLowerCase().includes(a) : a.test(m)));
  const out = new Map();
  for (const c of CHECKS) {
    for (const m of text.matchAll(c.re)) {
      const s = m[0].trim();
      if (c.skip?.(s) || isAllowed(s)) continue;
      const key = `${c.kind}:${s.toLowerCase()}`;
      if (!out.has(key)) out.set(key, { kind: c.kind, match: mask(c.kind, s) });
    }
  }
  return [...out.values()];
}
