// Questions about an area to Google Gemini, with the user's own key: it stays in their browser
// (localStorage) and goes only to Google, in a request header. The model gets the report's facts
// and is told to answer from them only, and to say so when they are not enough.

const KEY = 'esd-gemini-key';
const MODEL = 'esd-gemini-model';
const API = 'https://generativelanguage.googleapis.com/v1beta';

export const getGeminiKey = (): string => {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
};

export function setGeminiKey(key: string): void {
  try {
    if (key) localStorage.setItem(KEY, key.trim());
    else {
      localStorage.removeItem(KEY);
      sessionStorage.removeItem(MODEL);
    }
  } catch {
    // private mode: the key lives only as long as the page
  }
}

export class GeminiError extends Error {
  readonly kind: 'key' | 'quota' | 'other';
  constructor(kind: 'key' | 'quota' | 'other', message: string) {
    super(message);
    this.kind = kind;
  }
}

async function call<T>(path: string, key: string, body?: unknown): Promise<T> {
  const r = await fetch(`${API}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-goog-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.ok) return (await r.json()) as T;
  const text = await r.text().catch(() => '');
  let message = `${r.status}`;
  try {
    message = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? message;
  } catch {
    // not JSON
  }
  if (r.status === 429) throw new GeminiError('quota', message);
  if (r.status === 400 || r.status === 401 || r.status === 403) {
    if (/api key|permission|unauthenticated|not valid/i.test(message)) throw new GeminiError('key', message);
  }
  throw new GeminiError('other', message);
}

type ModelInfo = { name: string; supportedGenerationMethods?: string[] };

/** A version number from a model name ("models/gemini-2.5-flash" → 2.5), for picking the newest. */
const version = (name: string) => Number(/gemini-(\d+(?:\.\d+)?)/.exec(name)?.[1] ?? 0);

/**
 * The newest "flash" model this key may use for text (fast, and on the free tier): the list is asked
 * once a session, so a model Google retires is never hard-wired here.
 */
export function pickModel(models: ModelInfo[]): string | null {
  const ok = models.filter(
    (m) => m.supportedGenerationMethods?.includes('generateContent') && /gemini-[\d.]+-flash/.test(m.name) && !/image|tts|audio|live|embedding|exp|preview|thinking|lite/.test(m.name),
  );
  const pool = ok.length ? ok : models.filter((m) => m.supportedGenerationMethods?.includes('generateContent') && /gemini/.test(m.name) && !/image|tts|audio|live|embedding/.test(m.name));
  pool.sort((a, z) => version(z.name) - version(a.name) || a.name.length - z.name.length);
  return pool[0]?.name ?? null;
}

async function model(key: string): Promise<string> {
  try {
    const known = sessionStorage.getItem(MODEL);
    if (known) return known;
  } catch {
    // no storage
  }
  const list = await call<{ models?: ModelInfo[] }>('models?pageSize=200', key);
  const name = pickModel(list.models ?? []);
  if (!name) throw new GeminiError('other', 'no text model for this key');
  try {
    sessionStorage.setItem(MODEL, name);
  } catch {
    // no storage
  }
  return name;
}

/** The rules the model answers by. */
export function systemText(lang: 'uk' | 'en'): string {
  return lang === 'uk'
    ? 'Ти — помічник сайту Earth System Detective. Відповідай українською, простою мовою, для людини без спеціальних знань, коротко (до 200 слів). Спирайся ЛИШЕ на факти про ділянку, наведені нижче (вони з відкритих даних NASA, ISRIC, OpenStreetMap, JRC тощо). Якщо фактів не вистачає для відповіді, так і скажи і порадь, що перевірити на місці. Нічого не вигадуй: не називай чисел, яких немає у фактах. Де є ризики (повені, міни, пожежі), згадай їх; оцінки повеней і пожеж — грубі, так і кажи.'
    : 'You are the assistant of the Earth System Detective site. Answer in English, in plain words for someone without special knowledge, briefly (under 200 words). Rely ONLY on the facts about the area given below (from open data of NASA, ISRIC, OpenStreetMap, JRC and others). If the facts are not enough, say so and suggest what to check on the ground. Invent nothing: give no numbers that are not in the facts. Mention the risks (floods, mines, fires) where there are any; the flood and fire ratings are rough estimates, say so.';
}

/** Asks a question about the area; resolves with the answer and the model that gave it. */
export async function askGemini(key: string, facts: string, question: string, lang: 'uk' | 'en'): Promise<{ text: string; model: string }> {
  const name = await model(key);
  const d = await call<{ candidates?: { content?: { parts?: { text?: string }[] } }[]; promptFeedback?: { blockReason?: string } }>(`${name}:generateContent`, key, {
    systemInstruction: { parts: [{ text: systemText(lang) }] },
    contents: [{ role: 'user', parts: [{ text: `${lang === 'uk' ? 'Факти про ділянку' : 'Facts about the area'}:\n${facts}\n\n${lang === 'uk' ? 'Запитання' : 'Question'}: ${question}` }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 1024 },
  });
  const text = d.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
  if (!text) throw new GeminiError('other', d.promptFeedback?.blockReason ?? 'empty answer');
  return { text, model: name.replace(/^models\//, '') };
}

/** What the news says about one fire: Gemini's short summary plus the pages Google found it on. */
export type NewsAnswer = { text: string; model: string; links: { uri: string; domain: string }[]; suggestions: string | null };

export type FireNewsQuery = { place: string; country: string | null; start: string; end: string; ha: number | null };

type GroundedResponse = {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[]; searchEntryPoint?: { renderedContent?: string } };
  }[];
};

/**
 * Reads a Google-Search-grounded answer. Only the links Google itself attached count as sources
 * (the domain is Google's `title` for the page, never a headline the model wrote); a link is kept
 * once even if several passages came from it. Null when there is no text at all.
 */
export function parseGrounded(json: unknown, model: string): NewsAnswer | null {
  const c = (json as GroundedResponse | null)?.candidates?.[0];
  const text = c?.content?.parts?.map((p) => p.text ?? '').join('').trim();
  if (!text) return null;
  const links: NewsAnswer['links'] = [];
  for (const chunk of c?.groundingMetadata?.groundingChunks ?? []) {
    const uri = chunk.web?.uri;
    if (uri && !links.some((l) => l.uri === uri)) links.push({ uri, domain: chunk.web?.title || new URL(uri).hostname });
  }
  return { text, model, links, suggestions: c?.groundingMetadata?.searchEntryPoint?.renderedContent || null };
}

/** The request for the news: where, when and how big, and the rule to name a cause only if the news do. */
export function newsPrompt(q: FireNewsQuery, lang: 'uk' | 'en'): string {
  const where = q.country ? `${q.place}, ${q.country}` : q.place;
  const dates = q.start === q.end ? q.start : `${q.start} – ${q.end}`;
  if (lang === 'uk') {
    return `Знайди в новинах повідомлення про пожежу поблизу: ${where}, у дати: ${dates}${q.ha !== null ? `, вигоріла площа близько ${Math.round(q.ha)} га` : ''}. Назви причину пожежі ЛИШЕ так, як її називають новини; нічого не припускай і не вгадуй. Якщо відповідних новин немає, відповідай лише: «нічого не знайдено». Відповідай українською, коротко, не більше 120 слів.`;
  }
  return `Find news reports about a fire near: ${where}, on these dates: ${dates}${q.ha !== null ? `, burned area about ${Math.round(q.ha)} ha` : ''}. Name the cause of the fire ONLY as the news state it; assume and guess nothing. If there is no matching news, answer only: "nothing found". Answer in English, briefly, in at most 120 words.`;
}

/** One request: asks Gemini, with Google Search switched on, what the news say about a fire. */
export async function findFireNews(key: string, q: FireNewsQuery, lang: 'uk' | 'en'): Promise<NewsAnswer> {
  const name = await model(key);
  const d = await call<GroundedResponse & { promptFeedback?: { blockReason?: string } }>(`${name}:generateContent`, key, {
    contents: [{ role: 'user', parts: [{ text: newsPrompt(q, lang) }] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 1024 },
  });
  const answer = parseGrounded(d, name.replace(/^models\//, ''));
  if (!answer) throw new GeminiError('other', d.promptFeedback?.blockReason ?? 'empty answer');
  return answer;
}
