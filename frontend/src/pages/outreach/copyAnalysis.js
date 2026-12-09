/*
  Copy analysis for A/B email variants.

  Pure and deterministic: the same copy always gives the same result. It scores
  each variant on five dimensions (out of 10), lists strengths and weaknesses,
  writes concrete rewrite suggestions and predicts a winner. When observed
  metrics are supplied they are weighed against the copy heuristics, and the
  result says which evidence the prediction relies on.

  Input to compareVariants(test):
    {
      variants: { A: { subject, body, sender? }, B: { … } },
      metrics?: { A: { rate, sent }, B: { rate, sent }, confidence, label },
      context?: { audience: "founders" | "investors", city, date },
    }
*/

/* ---------------------------------------------------------------- */
/* Word lists                                                        */
/* ---------------------------------------------------------------- */

/** Words that push a cold email towards the promotions tab or the spam folder. */
const SPAM_TRIGGERS = [
  "free", "guaranteed", "act now", "limited time", "100%", "risk-free", "click here",
  "exclusive", "once in a lifetime", "unique opportunity", "don't miss", "urgent", "winner",
];

/** Words that make a subject line read like a marketing send instead of a person. */
const PROMO_SUBJECT_WORDS = ["invite", "invitation", "event", "exclusive", "opportunity", "webinar", "offer", "announcing", "private"];

const GENERIC_OPENERS = [
  { pattern: /hope (this|you|all)[^.?!]*(well|finds|great|good)/i, label: "a “hope you’re well” line" },
  { pattern: /\bmy name is\b/i, label: "“My name is …”" },
  { pattern: /\b(i'?m|i am|we'?re|we are) reaching out\b/i, label: "“I'm reaching out …”" },
  { pattern: /\bjust wanted to\b/i, label: "“Just wanted to …”" },
  { pattern: /\b(allow me|let me) (to )?introduce\b/i, label: "a self-introduction" },
  { pattern: /\b(i|we) wanted to (follow up|touch base|check in)\b/i, label: "a check-in opener" },
];

const CTA_PATTERNS = {
  link: /(\{\{\s*\w*(link|url)\w*\s*\}\}|https?:\/\/|lu\.ma|\bapply here\b|\bregister here\b|\blearn more\b|\bsign up\b|\bclick\b)/i,
  call: /\b(book a (quick )?call|book time|grab (a )?time|my calendar|calendly|hop on a call|15 minutes|20 minutes|quick call|a call with)\b/i,
  reply: /\b(reply|let me know|just say|respond|write back|hit reply|worth a (look|chat|conversation))\b/i,
};

const FRICTION_LABEL = { reply: "low (reply)", link: "medium (link click)", call: "high (book a call)" };
const ASK_NAME = { reply: "reply", link: "click a link", call: "book a call" };

const MERGE_TAG = /\{\{\s*(\w+)\s*\}\}/g;

const listJoin = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/* ---------------------------------------------------------------- */
/* Text helpers                                                      */
/* ---------------------------------------------------------------- */

const clamp = (value, min = 1, max = 10) => Math.max(min, Math.min(max, value));
const roundHalf = (value) => Math.round(value * 2) / 2;
const score = (value) => roundHalf(clamp(value));

/** Merge tags used in a piece of text, e.g. ["firstName", "companyName"]. */
export function mergeTags(text) {
  return [...String(text ?? "").matchAll(MERGE_TAG)].map((match) => match[1]);
}

/** Replace merge tags with a plain word so they count as one word in readability maths. */
const flattenTags = (text) => String(text ?? "").replace(MERGE_TAG, (_, name) => name.replace(/[A-Z].*/, "") || "name");

const paragraphsOf = (body) => String(body ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

const isGreeting = (paragraph) => /^(hi|hey|hello|dear|good (morning|afternoon))\b[^.?!\n]{0,40},?$/i.test(paragraph.trim());

/** Sign-off and signature lines at the end ("Best,\nJeff"), which should not count as copy. */
const isSignOff = (paragraph) => {
  const lines = paragraph.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.length <= 4 && lines.every((l) => l.split(/\s+/).length <= 6 && !/[?]/.test(l)) &&
    /^(best|thanks|cheers|regards|talk soon|warmly|hope to see you|see you|-|–|—)|^[A-Z][a-z]+$/i.test(lines[0]);
};

/** The paragraphs that carry the message: no greeting, no sign-off. */
function messageParagraphs(body) {
  const all = paragraphsOf(body);
  let start = 0;
  let end = all.length;
  if (all.length && isGreeting(all[0])) start = 1;
  if (end - start > 1 && isSignOff(all[end - 1])) end -= 1;
  return all.slice(start, end);
}

/** Split into sentences. Merge tags are flattened unless keepTags is set (CTA detection needs them). */
const sentencesOf = (text, keepTags = false) => (keepTags ? String(text ?? "") : flattenTags(text))
  .replace(/\n+/g, " ")
  .split(/(?<=[.!?:])\s+(?=["“A-Z0-9{])/)
  .map((s) => s.trim())
  .filter((s) => /[a-z]/i.test(s));

const wordsOf = (text) => flattenTags(text).split(/\s+/).map((w) => w.replace(/[^a-z0-9'’-]/gi, "")).filter(Boolean);

/** Rough English syllable count, good enough for a reading-ease estimate. */
function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const trimmed = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

const findTerms = (text, terms) => {
  const lower = String(text ?? "").toLowerCase();
  return terms.filter((term) => new RegExp(`(^|[^a-z])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(lower));
};

const quote = (text, max = 70) => {
  const t = String(text).replace(/\s+/g, " ").trim();
  return `“${t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t}”`;
};

const plural = (count, word, pluralWord = `${word}s`) => `${count} ${count === 1 ? word : pluralWord}`;

/* ---------------------------------------------------------------- */
/* Dimensions                                                        */
/* ---------------------------------------------------------------- */

function analyzeSubject(subject) {
  const text = String(subject ?? "").trim();
  const words = text.split(/\s+/).filter(Boolean);
  const tags = mergeTags(text);
  const isQuestion = /\?\s*$/.test(text);
  const hasNumber = /\d/.test(text);
  const promo = findTerms(text, PROMO_SUBJECT_WORDS);
  const spam = findTerms(text, SPAM_TRIGGERS);
  const shouting = /[A-Z]{4,}/.test(text.replace(MERGE_TAG, "")) || /!/.test(text);
  const length = text.replace(MERGE_TAG, "Alexandra").length; // count a typical first name, not the tag

  let value = 6;
  if (words.length >= 2 && words.length <= 6) value += 1;
  if (words.length > 8) value -= 1.5;
  if (length > 50) value -= 1;
  if (isQuestion) value += 2;
  if (tags.length) value += 0.5;
  if (hasNumber) value += 0.5;
  value -= Math.min(2.5, promo.length * 1.25);
  value -= spam.length * 1.5;
  if (shouting) value -= 1;

  const strengths = [];
  const weaknesses = [];
  if (isQuestion) strengths.push(`Subject is a direct question (${quote(text)}), which invites a one-word reply.`);
  if (words.length <= 6 && length <= 45) strengths.push(`Short subject (${plural(words.length, "word")}, ~${length} characters) fits a phone preview without truncating.`);
  if (promo.length) weaknesses.push(`Subject uses promotional wording (${promo.map((p) => `“${p}”`).join(", ")}), so it reads like an event blast rather than a note from a person.`);
  if (spam.length) weaknesses.push(`Subject contains spam-trigger wording: ${spam.join(", ")}.`);
  if (shouting) weaknesses.push("Subject uses capitals or an exclamation mark, which hurts inbox placement.");
  if (!isQuestion && !tags.length && !hasNumber) weaknesses.push("Subject gives no reason to open: no question, no name, no date.");

  const note = [
    `${plural(words.length, "word")}, ~${length} chars`,
    isQuestion ? "question" : "statement",
    tags.length ? `uses ${tags.map((t) => `{{${t}}}`).join(" ")}` : null,
    promo.length ? `promo words: ${promo.join(", ")}` : null,
  ].filter(Boolean).join(" · ");

  return { score: score(value), note, isQuestion, words: words.length, length, tags, promo, spam, strengths, weaknesses };
}

function analyzeOpening(body, audience) {
  const paragraphs = messageParagraphs(body);
  const firstParagraph = paragraphs[0] ?? "";
  const firstSentence = sentencesOf(firstParagraph)[0] ?? "";
  const generic = GENERIC_OPENERS.filter((o) => o.pattern.test(firstParagraph));
  const startsWithSelf = /^(i|we|my|our)\b/i.test(firstSentence.trim()) && !/^(i ask|we're hosting|we are hosting)/i.test(firstSentence.trim());
  const opensWithQuestion = /\?/.test(firstSentence);
  const firstSentenceWords = wordsOf(firstSentence).length;
  const allWords = wordsOf(paragraphs.join(" ")).map((w) => w.toLowerCase());
  const youCount = allWords.filter((w) => /^(you|your|you're|you’re|yours)$/.test(w)).length;
  const selfCount = allWords.filter((w) => /^(i|we|our|my|me|us|i'm|we're|i’m|we’re)$/.test(w)).length;
  const text = paragraphs.join(" ");
  const specifics = [
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}\b/i.test(text) && "date",
    /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tonight)\b/i.test(text) && "day",
    /\b\d+\s*(to|-|–)\s*\d+\b|\b\d+\s+(vcs|investors|founders|funds|seats)\b/i.test(text) && "numbers",
    /\b(new york|nyc|boston|salt lake|san francisco|sf|los angeles|la)\b/i.test(text) && "city",
    (audience === "investors" ? /\b(thesis|check size|stage|seed|series a|deal ?flow)\b/i : /\b(raising|round|seed|series a|investors?|vcs?)\b/i).test(text) && "audience need",
  ].filter(Boolean);
  const spam = findTerms(text, SPAM_TRIGGERS);

  let value = 6;
  if (generic.length) value -= 3;
  if (startsWithSelf) value -= 1;
  if (opensWithQuestion) value += 1.5;
  if (firstSentenceWords > 25) value -= 1;
  value += Math.min(2, specifics.length * 0.5);
  if (youCount >= selfCount) value += 1; else if (selfCount > youCount * 2) value -= 1;
  value -= Math.min(2, spam.length * 0.75);

  const strengths = [];
  const weaknesses = [];
  if (opensWithQuestion && !generic.length) strengths.push(`Opens on the reader's situation: ${quote(firstSentence)}.`);
  if (specifics.length >= 3) strengths.push(`Concrete details (${specifics.join(", ")}) make the offer easy to judge in one read.`);
  if (generic.length) weaknesses.push(`Opens with filler (${quote(firstSentence)}), which spends the inbox preview on nothing.`);
  if (startsWithSelf && !generic.length) weaknesses.push(`First sentence is about us, not them: ${quote(firstSentence)}.`);
  if (selfCount > youCount * 2) weaknesses.push(`Self-focused copy: ${selfCount} “I/we/our” against ${youCount} “you/your”.`);
  if (spam.length) weaknesses.push(`Body uses spam-trigger wording: ${spam.map((s) => `“${s}”`).join(", ")}.`);
  if (specifics.length < 2) weaknesses.push("Few specifics: no date, numbers or city to make the offer concrete.");

  const note = [
    generic.length ? `filler opener (${generic[0].label})` : opensWithQuestion ? "opens with a question" : startsWithSelf ? "opens about us" : "opens on the offer",
    `${youCount} you / ${selfCount} I-we`,
    specifics.length ? `specifics: ${specifics.join(", ")}` : "no specifics",
  ].join(" · ");

  return { score: score(value), note, firstSentence, generic, startsWithSelf, opensWithQuestion, youCount, selfCount, specifics, spam, strengths, weaknesses };
}

function analyzePersonalization(subject, body) {
  const subjectTags = mergeTags(subject);
  const bodyTags = mergeTags(body);
  const unique = [...new Set([...subjectTags, ...bodyTags])];
  // Link tags ({{lumaLink}}) are plumbing, not personalization.
  const personalTags = unique.filter((t) => !/(link|url)$/i.test(t));
  const beyondName = personalTags.filter((t) => !/^(firstname|first_name|name|sendingaccountfirstname)$/i.test(t));
  const messageText = messageParagraphs(body).join(" ");
  const nameOnlyInGreeting = personalTags.length === 1 && /firstname/i.test(personalTags[0]) && !mergeTags(messageText).some((t) => /firstname/i.test(t)) && !subjectTags.length;
  const relevanceLine = /\b(could be a (good )?fit|thought of you|given (your|that)|noticed|saw that|saw your|stood out)\b/i.test(messageText);

  let value = 3;
  if (unique.some((t) => /firstname/i.test(t))) value += 1.5;
  if (subjectTags.length) value += 1;
  value += Math.min(3, beyondName.length * 2);
  if (relevanceLine) value += 1.5;
  if (nameOnlyInGreeting) value -= 1;

  const strengths = [];
  const weaknesses = [];
  if (beyondName.length) strengths.push(`Uses ${beyondName.map((t) => `{{${t}}}`).join(", ")} in the copy, so it reads as written for this person.`);
  if (relevanceLine) strengths.push("Gives a reason this person was picked, not just that an event exists.");
  if (nameOnlyInGreeting) weaknesses.push("Only personal touch is {{firstName}} in the greeting; every other line could go to anyone.");
  if (!beyondName.length && !nameOnlyInGreeting) weaknesses.push("No company or context merge tag; it relies on {{firstName}} alone.");
  if (!relevanceLine) weaknesses.push("Never says why this person, so the reader assumes a mass send.");

  const note = [
    personalTags.length ? `${plural(personalTags.length, "merge tag")}` : "no merge tags",
    beyondName.length ? `beyond name: ${beyondName.join(", ")}` : "name only",
    relevanceLine ? "says why them" : "no reason given",
  ].join(" · ");

  return { score: score(value), note, tags: unique, beyondName, relevanceLine, strengths, weaknesses };
}

function analyzeCta(body) {
  const paragraphs = messageParagraphs(body);
  const sentences = paragraphs.flatMap((p) => sentencesOf(p, true));
  const asks = [];
  // Walk backwards: the ask that matters is usually the last one of its kind.
  for (let index = sentences.length - 1; index >= 0; index -= 1) {
    Object.entries(CTA_PATTERNS).forEach(([kind, pattern]) => {
      if (pattern.test(sentences[index]) && !asks.some((a) => a.kind === kind)) asks.unshift({ kind, sentence: sentences[index], index });
    });
  }
  // "Are you raising right now?" as the closing line also works as a reply ask.
  const lastSentence = sentences[sentences.length - 1] ?? "";
  if (!asks.some((a) => a.kind === "reply") && /\?\s*$/.test(lastSentence)) asks.push({ kind: "reply", sentence: lastSentence, index: sentences.length - 1 });

  const kinds = asks.map((a) => a.kind);
  const friction = kinds.includes("call") ? "call" : kinds.includes("link") ? "link" : kinds.includes("reply") ? "reply" : null;
  const primary = asks.find((a) => a.kind === friction);
  const inClosing = asks.some((a) => a.index >= sentences.length - 2);
  const conditional = asks.some((a) => /\bif (you'?re|you are)\b/i.test(a.sentence));

  let value = 4;
  if (asks.length === 1) value += 2.5;
  if (asks.length > 1) value -= (asks.length - 1) * 1.5;
  if (friction === "reply") value += 2.5;
  if (friction === "link") value += 0.5;
  if (friction === "call") value -= 1;
  if (inClosing) value += 0.5;
  if (conditional) value += 0.5;
  if (!asks.length) value = 2;

  const strengths = [];
  const weaknesses = [];
  if (asks.length === 1 && friction === "reply") strengths.push(`One low-friction ask: ${quote(primary.sentence)}. A reply also warms the sending domain.`);
  if (conditional) strengths.push("The ask is qualified (“if you're …”), so the replies that come back are better fits.");
  if (asks.length > 1) weaknesses.push(`${asks.length} different asks (${listJoin(kinds.map((k) => ASK_NAME[k]))}); the reader has to choose, so many do nothing.`);
  if (kinds.includes("link")) weaknesses.push("Puts a link in a first-touch cold email, which lowers inbox placement and asks for more effort than a reply.");
  if (kinds.includes("call")) weaknesses.push("Asks for a call before the reader has shown any interest, the highest-friction ask possible.");
  if (!asks.length) weaknesses.push("No clear ask; the email ends without telling the reader what to do.");

  const note = asks.length
    ? `${plural(asks.length, "ask")} · friction ${FRICTION_LABEL[friction]}${asks.length > 1 ? ` · also ${kinds.filter((k) => k !== friction).join(", ")}` : ""}`
    : "no ask found";

  return { score: score(value), note, asks, friction, conditional, strengths, weaknesses };
}

function analyzeReadability(body) {
  const paragraphs = messageParagraphs(body);
  const text = paragraphs.join("\n\n");
  const sentences = paragraphs.flatMap((p) => sentencesOf(p));
  const words = wordsOf(text);
  const wordCount = words.length;
  const sentenceCount = Math.max(1, sentences.length);
  const avgSentence = wordCount / sentenceCount;
  const syllableCount = words.reduce((sum, w) => sum + syllables(w), 0);
  const readingEase = Math.round(clamp(206.835 - 1.015 * avgSentence - 84.6 * (syllableCount / Math.max(1, wordCount)), 0, 100));
  const readSeconds = Math.max(5, Math.round((wordCount / 230) * 60 / 5) * 5);
  const longestParagraph = Math.max(0, ...paragraphs.map((p) => sentencesOf(p).length));
  const longestSentence = sentences.reduce((longest, s) => (wordsOf(s).length > wordsOf(longest).length ? s : longest), "");

  let value = 7;
  if (wordCount <= 110) value += 1.5;
  else if (wordCount > 200) value -= 3;
  else if (wordCount > 150) value -= 2;
  else if (wordCount > 125) value -= 1;
  if (avgSentence <= 15) value += 1; else if (avgSentence > 22) value -= 1.5;
  if (readingEase >= 65) value += 0.5; else if (readingEase < 45) value -= 1;
  if (longestParagraph > 3) value -= 1;

  const strengths = [];
  const weaknesses = [];
  if (wordCount <= 110) strengths.push(`Short enough to read in one glance (${wordCount} words, about ${readSeconds}s).`);
  if (avgSentence <= 15) strengths.push(`Short sentences (${avgSentence.toFixed(1)} words on average) and ${paragraphs.length} small paragraphs scan well on a phone.`);
  if (wordCount > 125) weaknesses.push(`Long for a cold first touch: ${wordCount} words where 50–110 tends to get more replies.`);
  if (avgSentence > 20) weaknesses.push(`Long sentences (${avgSentence.toFixed(1)} words on average); the longest is ${plural(wordsOf(longestSentence).length, "word")}.`);
  if (longestParagraph > 3) weaknesses.push(`One paragraph runs ${longestParagraph} sentences; break it up so it does not look like a wall of text.`);
  if (readingEase < 50) weaknesses.push(`Reading ease ${readingEase}/100 is on the hard side; swap long words for short ones.`);

  const stats = { words: wordCount, sentences: sentences.length, avgSentence: Number(avgSentence.toFixed(1)), readingEase, readSeconds, paragraphs: paragraphs.length };
  const note = `${wordCount} words · ${avgSentence.toFixed(1)} words per sentence · ease ${readingEase}`;
  return { score: score(value), note, stats, longestSentence, strengths, weaknesses };
}

/* ---------------------------------------------------------------- */
/* Variant and comparison                                            */
/* ---------------------------------------------------------------- */

export const DIMENSIONS = [
  { key: "subject", label: "Subject line", short: "subject line", weight: 0.25 },
  { key: "opening", label: "Opening & messaging", short: "opening", weight: 0.2 },
  { key: "personalization", label: "Personalization", short: "personalization", weight: 0.15 },
  { key: "cta", label: "CTA", short: "CTA", weight: 0.25 },
  { key: "readability", label: "Structure & readability", short: "readability", weight: 0.15 },
];

/** Analyse one variant: { subject, body } → per-dimension scores, strengths, weaknesses. */
export function analyzeVariant(variant, context = {}) {
  const result = {
    subject: analyzeSubject(variant.subject),
    opening: analyzeOpening(variant.body, context.audience),
    personalization: analyzePersonalization(variant.subject, variant.body),
    cta: analyzeCta(variant.body),
    readability: analyzeReadability(variant.body),
  };
  const overall = DIMENSIONS.reduce((sum, d) => sum + result[d.key].score * d.weight, 0);
  return {
    ...result,
    overall: Math.round(overall * 10) / 10,
    strengths: DIMENSIONS.flatMap((d) => result[d.key].strengths),
    weaknesses: DIMENSIONS.flatMap((d) => result[d.key].weaknesses),
    stats: result.readability.stats,
  };
}

/** Inverse of the standard normal CDF (Acklam's approximation). */
function inverseNormal(p) {
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const low = 0.02425;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - low) return -inverseNormal(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Sends per arm needed to reach 95% confidence, assuming the observed lift holds. */
function sendsNeededFor95(confidence, sentPerArm) {
  if (!confidence || confidence >= 95 || !sentPerArm) return null;
  const z = inverseNormal(0.5 + confidence / 200);
  if (!(z > 0.05)) return null;
  return Math.ceil((sentPerArm * (1.96 / z) ** 2) / 100) * 100;
}


const lowerFirst =(s) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

function suggestSubject(winnerVariant, winnerAnalysis, context) {
  const subject = String(winnerVariant.subject).trim();
  const { isQuestion, tags, promo, words } = winnerAnalysis.subject;
  if (isQuestion && !tags.length && !promo.length && words <= 6) {
    return { text: `{{firstName}}, ${lowerFirst(subject)}`, why: `Keeps the winning question and adds the first name, which usually lifts opens a little without making it look templated.` };
  }
  if (isQuestion && !promo.length) {
    return { text: subject.replace(/\s*\?$/, "?").replace(/\s{2,}/g, " "), why: "The subject already works; keep it and test the body instead, one variable at a time." };
  }
  if (context.audience === "investors") {
    return { text: `Founders raising Seed in ${context.city ?? "{{city}}"}?`, why: "A question about deal flow they care about, with no promotional words." };
  }
  return {
    text: "{{firstName}}, are you raising right now?",
    why: tags.length
      ? "Keeps the first name and turns the subject into the question the body opens with, so subject and first line match."
      : "Swaps the event framing for a question about their round, which gives the reader a reason to open and reply.",
  };
}

function suggestCta(analysis, context) {
  if (context.audience === "investors") {
    return {
      text: `Worth a look? Reply “yes” and I'll send the founder list and run of show for ${context.date ?? "the night"}.`,
      why: "One reply ask, and the reward for replying (the founder list) is something an investor actually wants.",
    };
  }
  if (analysis.cta.friction === "reply" && analysis.cta.asks.length === 1) {
    return {
      text: "If you're raising in the next 6 months, reply “yes” and I'll send the application link.",
      why: "Keep the reply ask and send the Luma link only in the follow-up, so the first email stays link-free.",
    };
  }
  return {
    text: "If you're raising in the next 6 months, reply “yes” and I'll send the application link.",
    why: "Replaces the link and call asks with one qualified reply ask; the Luma link goes in the follow-up.",
  };
}

function buildRecommendations({ analyses, winner, loser, test, context, metricsWinner, needed }) {
  const winnerVariant = test.variants[winner];
  const winnerAnalysis = analyses[winner];
  const loserAnalysis = analyses[loser];
  const items = [];

  const subject = suggestSubject(winnerVariant, winnerAnalysis, context);
  items.push({ title: "Use this subject line next", detail: subject.why, suggestion: subject.text });

  const cta = suggestCta(winnerAnalysis, context);
  items.push({ title: "Close with one low-friction ask", detail: cta.why, suggestion: cta.text });

  const weakOpening = [loser, winner].find((v) => analyses[v].opening.generic.length || analyses[v].opening.startsWithSelf);
  if (weakOpening) {
    const opener = context.audience === "investors"
      ? `Are you writing Seed checks in ${context.city ?? "{{city}}"} this quarter? I ask because about 40 raising founders will be in one room on ${context.date ?? "{{date}}"}.`
      : `Are you raising right now? I ask because we're hosting a private VC Reverse Pitch in ${context.city ?? "{{city}}"} on ${context.date ?? "{{date}}"}.`;
    items.push({
      title: `Replace the opener in ${weakOpening}`,
      detail: analyses[weakOpening].opening.generic.length
        ? `${quote(analyses[weakOpening].opening.firstSentence)} spends the preview line on filler. Lead with the reader's situation instead.`
        : `${quote(analyses[weakOpening].opening.firstSentence)} is about us. Open on what the reader gets, then mention the event.`,
      suggestion: opener,
    });
  }

  [winner, loser].forEach((v) => {
    const spam = [...new Set([...analyses[v].opening.spam, ...analyses[v].subject.spam, ...analyses[v].subject.promo])];
    if (!spam.length) return;
    const reason = [
      spam.some((w) => SPAM_TRIGGERS.includes(w)) && "words like these push cold email into promotions or spam",
      spam.some((w) => PROMO_SUBJECT_WORDS.includes(w)) && "event words in the subject make it read like a mass mailing",
    ].filter(Boolean).join("; ");
    items.push({ title: `Remove trigger words from ${v}`, detail: `Cut or replace ${spam.map((w) => `“${w}”`).join(", ")}: ${reason}.` });
  });

  [winner, loser].forEach((v) => {
    const stats = analyses[v].readability.stats;
    if (stats.words > 125) {
      items.push({
        title: `Cut ${v} to under 110 words`,
        detail: `It is ${stats.words} words now. Start with the longest sentence: ${quote(analyses[v].readability.longestSentence, 90)}.`,
      });
    }
  });

  if (!winnerAnalysis.personalization.beyondName.length && context.audience !== "investors") {
    items.push({
      title: "Add one line that is about their company",
      detail: "Both variants lean on {{firstName}} alone. A company merge tag plus a reason is the cheapest personalization lift.",
      suggestion: "I think {{companyName}} could be a good fit for the investors in the room.",
    });
  } else if (!winnerAnalysis.personalization.beyondName.length) {
    items.push({
      title: "Reference their fund or thesis",
      detail: "Investors ignore generic invites. Name the fund and one thing about its focus.",
      suggestion: "Given {{fundName}}'s focus on {{thesis}}, a few of these founders should be squarely in range.",
    });
  }

  const sameSubject = test.variants.A.subject.trim() === test.variants.B.subject.trim();
  if (sameSubject) {
    const gap = analyses[loser].stats.words - analyses[winner].stats.words;
    items.push({
      title: "Isolate the variable you are testing",
      detail: `Both variants use the same subject, so the gap comes from the sender and the body.${gap > 5 ? ` ${loser} is ${gap} words longer; trim it to match ${winner} so the result reflects the sender alone.` : ""}`,
    });
  }

  if (loserAnalysis.cta.asks.length > 1) {
    items.push({ title: `Give ${loser} a single ask`, detail: `It currently asks the reader to ${listJoin(loserAnalysis.cta.asks.map((a) => ASK_NAME[a.kind]))}. Keep only the reply.` });
  }

  if (needed && metricsWinner) {
    items.push({
      title: "Keep the test running before promoting",
      detail: `At ${test.metrics.confidence}% confidence the result is not settled. About ${needed.toLocaleString()} sends per variant are needed to reach 95% if the current gap holds.`,
    });
  } else if (!test.metrics?.A?.rate && !test.metrics?.B?.rate) {
    items.push({ title: "Run it with one variable changed", detail: "Send at least 1,500 per variant from the same senders and days so the result reflects the copy, not deliverability." });
  }

  return items;
}

/**
 * Compare variants A and B. Returns per-variant analyses, the dimension rows,
 * the predicted winner with confidence, the evidence used, and recommendations.
 */
export function compareVariants(test) {
  const context = test.context ?? {};
  const analyses = { A: analyzeVariant(test.variants.A, context), B: analyzeVariant(test.variants.B, context) };
  const heuristicGap = Math.round((analyses.B.overall - analyses.A.overall) * 10) / 10;
  const heuristicWinner = heuristicGap >= 0 ? "B" : "A";

  const metrics = test.metrics;
  const hasMetrics = metrics?.A?.rate != null && metrics?.B?.rate != null;
  const metricsWinner = hasMetrics && metrics.A.rate !== metrics.B.rate ? (metrics.B.rate > metrics.A.rate ? "B" : "A") : null;
  const conf = metrics?.confidence ?? null;

  let winner = heuristicWinner;
  let level;
  let evidence;
  if (metricsWinner && conf >= 95) {
    winner = metricsWinner;
    level = "High";
    evidence = `Observed ${metrics.label ?? "reply rate"} at ${conf}% confidence, backed by the copy heuristics.`;
    if (metricsWinner !== heuristicWinner) evidence = `Observed ${metrics.label ?? "reply rate"} at ${conf}% confidence; the copy heuristics disagree, so look for a non-copy cause too.`;
  } else if (metricsWinner && metricsWinner === heuristicWinner) {
    winner = metricsWinner;
    level = conf >= 80 ? "Medium-high" : "Medium";
    evidence = `Copy heuristics and early ${metrics.label ?? "reply rate"} data agree (${conf}% confidence, not yet significant).`;
  } else if (metricsWinner) {
    winner = conf >= 80 ? metricsWinner : heuristicWinner;
    level = "Low";
    evidence = `Copy heuristics favour ${heuristicWinner} but early data favours ${metricsWinner} at only ${conf}% confidence; ${winner === metricsWinner ? "leaning on the data" : "leaning on the copy"} until it settles.`;
  } else {
    level = Math.abs(heuristicGap) >= 1.5 ? "Medium" : Math.abs(heuristicGap) >= 0.6 ? "Low" : "Toss-up";
    evidence = hasMetrics ? "Observed rates are tied, so this rests on the copy heuristics alone." : "No send data yet. This rests on the copy heuristics alone.";
  }
  const loser = winner === "A" ? "B" : "A";

  const rows = DIMENSIONS.map((d) => {
    const a = analyses.A[d.key];
    const b = analyses.B[d.key];
    return { key: d.key, label: d.label, short: d.short, A: { score: a.score, note: a.note }, B: { score: b.score, note: b.note }, better: a.score === b.score ? null : a.score > b.score ? "A" : "B" };
  });

  const winningDims = rows.filter((r) => r.better === winner).sort((x, y) => Math.abs(y.B.score - y.A.score) - Math.abs(x.B.score - x.A.score));
  const losingDims = rows.filter((r) => r.better === loser);
  // For each winning dimension, the first part of the note where A and B actually differ.
  const differingNote = (row) => {
    const mine = row[winner].note.split(" · ");
    const theirs = row[loser].note.split(" · ");
    const differs = (part, i) => part !== theirs[i];
    // Prefer a descriptive part ("question") over a raw count ("5 words").
    const descriptive = mine.findIndex((part, i) => !/^\d/.test(part) && differs(part, i));
    const index = descriptive >= 0 ? descriptive : Math.max(0, mine.findIndex(differs));
    return `${mine[index]} against ${theirs[index] ?? "—"}`;
  };
  const reasons = winningDims.slice(0, 3).map((r) => `${r.label}: ${r[winner].score} vs ${r[loser].score} (${differingNote(r)}).`);

  // Lead with a strength the loser does not also have; otherwise cite the measurable difference.
  const sharedStrength = new Set(analyses[loser].strengths);
  const topStrength = winningDims.map((r) => analyses[winner][r.key].strengths.find((s) => !sharedStrength.has(s))).find(Boolean)
    ?? null; // the deciding-factor list already shows the measurable difference
  // The loser's biggest drag: a weakness the winner does not share, from a dimension it lost on.
  const sharedWeakness = new Set(analyses[winner].weaknesses);
  const distinctWeaknesses = (key) => analyses[loser][key].weaknesses.filter((w) => !sharedWeakness.has(w));
  const loserDrag = winningDims.map((r) => distinctWeaknesses(r.key)[0]).find(Boolean)
    ?? analyses[loser].weaknesses.find((w) => !sharedWeakness.has(w));
  const why = [
    winningDims.length
      ? `${winner} is stronger on ${listJoin(winningDims.slice(0, 3).map((r) => r.short))}. ${topStrength ?? ""}`.trim()
      : `${winner} and ${loser} score about the same on copy.`,
    loserDrag ? `${loser}'s biggest drag: ${lowerFirst(loserDrag)}` : null,
    hasMetrics && metricsWinner
      ? `Observed: ${metrics.A.rate}% vs ${metrics.B.rate}% ${metrics.label ?? "reply rate"} for A vs B${conf != null ? ` at ${conf}% confidence` : ""}.`
      : losingDims.length ? `${loser} still wins on ${listJoin(losingDims.map((r) => r.short))}, worth carrying over.` : null,
  ].filter(Boolean).join(" ");

  const needed = hasMetrics ? sendsNeededFor95(conf, Math.round(((metrics.A.sent ?? 0) + (metrics.B.sent ?? 0)) / 2)) : null;
  const recommendations = buildRecommendations({ analyses, winner, loser, test, context, metricsWinner, needed });

  return {
    analyses,
    rows,
    winner,
    loser,
    heuristicWinner,
    heuristicGap,
    confidence: level,
    evidence,
    reasons,
    why,
    recommendations,
  };
}
