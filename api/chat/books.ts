import {GoogleGenAI, Type} from '@google/genai';
import type {IncomingMessage, ServerResponse} from 'node:http';

let cachedGeminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw Object.assign(
      new Error(
        'Gemini API key မထည့်သွင်းရသေးပါ။ Settings > Secrets (သို့မဟုတ် Environment Variables) တွင် GEMINI_API_KEY ကို ထည့်သွင်းပေးပါ။',
      ),
      {statusCode: 503},
    );
  }
  if (!cachedGeminiClient) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedGeminiClient;
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > 256 * 1024) {
      throw Object.assign(new Error('Request payload too large.'), {statusCode: 413});
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    throw Object.assign(new Error('Invalid JSON body.'), {statusCode: 400});
  }
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  try {
    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({error: 'Method not allowed.'}));
      return;
    }

    const body = await readJsonBody(req);
    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (!rawMessage) {
      throw Object.assign(new Error('Search message cannot be empty.'), {
        statusCode: 400,
      });
    }
    const cleanMessage = rawMessage.slice(0, 1000);

    const rawBooks = Array.isArray(body.books) ? body.books : [];
    const cleanBooks: Array<{
      id: string;
      title: string;
      author: string;
      categoryLabel: string;
      type: string;
      hijriYear: string;
      pages: number;
      summary: string;
    }> = [];
    const validBookIdSet = new Set<string>();

    for (const item of rawBooks.slice(0, 250)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 128) : '';
      const title =
        typeof obj.title === 'string' ? obj.title.trim().slice(0, 240) : '';
      if (!id || !title || validBookIdSet.has(id)) continue;
      validBookIdSet.add(id);
      cleanBooks.push({
        id,
        title,
        author:
          typeof obj.author === 'string' ? obj.author.trim().slice(0, 140) : '',
        categoryLabel:
          typeof obj.categoryLabel === 'string'
            ? obj.categoryLabel.trim().slice(0, 100)
            : '',
        type:
          typeof obj.type === 'string' ? obj.type.trim().slice(0, 40) : 'Book',
        hijriYear:
          typeof obj.hijriYear === 'string'
            ? obj.hijriYear.trim().slice(0, 32)
            : '',
        pages:
          typeof obj.pages === 'number' && Number.isFinite(obj.pages)
            ? Math.max(0, Math.round(obj.pages))
            : 0,
        summary:
          typeof obj.summary === 'string'
            ? obj.summary.replace(/\s+/g, ' ').trim().slice(0, 160)
            : '',
      });
    }

    const rawHistory = Array.isArray(body.history) ? body.history : [];
    const normalizedHistory: Array<{
      role: 'user' | 'model';
      parts: Array<{text: string}>;
    }> = [];

    for (const turn of rawHistory.slice(-20)) {
      if (!turn || typeof turn !== 'object') continue;
      const obj = turn as Record<string, unknown>;
      const role = obj.role === 'user' || obj.role === 'model' ? obj.role : null;
      const text =
        typeof obj.text === 'string' ? obj.text.trim().slice(0, 3000) : '';
      if (!role || !text) continue;
      if (normalizedHistory.length === 0 && role !== 'user') continue;
      const prev = normalizedHistory[normalizedHistory.length - 1];
      if (prev && prev.role === role) {
        prev.parts[0].text = `${prev.parts[0].text}\n${text}`.slice(0, 3500);
      } else {
        normalizedHistory.push({role, parts: [{text}]});
      }
    }
    while (
      normalizedHistory.length > 0 &&
      normalizedHistory[normalizedHistory.length - 1].role === 'user'
    ) {
      normalizedHistory.pop();
    }

    const catalogText =
      cleanBooks.length > 0
        ? cleanBooks
            .map((b, idx) => {
              const meta = [
                `id=${b.id}`,
                `title="${b.title}"`,
                b.author ? `author="${b.author}"` : null,
                b.categoryLabel ? `category="${b.categoryLabel}"` : null,
                b.type ? `type="${b.type}"` : null,
                b.pages > 0 ? `pages=${b.pages}` : null,
                b.hijriYear ? `year="${b.hijriYear}"` : null,
                b.summary ? `summary="${b.summary}"` : null,
              ]
                .filter(Boolean)
                .join(' | ');
              return `${idx + 1}. ${meta}`;
            })
            .join('\n')
        : '(Catalog currently has 0 published books.)';

    const systemInstruction = [
      'You are the dedicated AI Librarian and Book Search Assistant for Myanmar Muslim Library (မြန်မာ မွတ်စလင်မ် စာကြည့်တိုက်).',
      'Your specific role is to help readers discover and search books in the library catalog, compare options by topic, author, category, length, or reading purpose, and answer multi-turn follow-up questions.',
      '',
      'Strict rules:',
      '1. ONLY recommend books whose exact `id` appears in the LIBRARY CATALOG below. NEVER invent book IDs, titles, or authors.',
      '2. Understand queries in Burmese, English, Arabic/Urdu transliterations, and Islamic terminology.',
      '3. Reply in the same language as the user.',
      '4. Select up to 6 most relevant book IDs in `recommendedBookIds`.',
      '5. Provide 2 to 3 short, helpful `followUpSuggestions`.',
      '',
      `LIBRARY CATALOG (${cleanBooks.length} published books):`,
      catalogText,
    ].join('\n');

    const ai = getGeminiClient();
    const chat = ai.chats.create({
      model: 'gemini-4-hydrogen',
      history: normalizedHistory,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {type: Type.STRING},
            recommendedBookIds: {type: Type.ARRAY, items: {type: Type.STRING}},
            followUpSuggestions: {type: Type.ARRAY, items: {type: Type.STRING}},
          },
          required: ['reply', 'recommendedBookIds', 'followUpSuggestions'],
        },
      },
    });

    const geminiResponse = await chat.sendMessage({message: cleanMessage});
    const rawJsonText = (geminiResponse.text ?? '{}').trim();
    let parsed: {
      reply?: unknown;
      recommendedBookIds?: unknown;
      followUpSuggestions?: unknown;
    } = {};
    try {
      parsed = JSON.parse(rawJsonText) as typeof parsed;
    } catch {
      parsed = {reply: rawJsonText, recommendedBookIds: [], followUpSuggestions: []};
    }

    const reply =
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : 'ရှာဖွေမှု ပြီးဆုံးပါပြီ။';
    const recommendedBookIds = Array.isArray(parsed.recommendedBookIds)
      ? Array.from(
          new Set(
            parsed.recommendedBookIds
              .filter((id): id is string => typeof id === 'string')
              .map((id) => id.trim())
              .filter((id) => validBookIdSet.has(id)),
          ),
        ).slice(0, 6)
      : [];
    const followUpSuggestions = Array.isArray(parsed.followUpSuggestions)
      ? parsed.followUpSuggestions
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 3)
      : [];

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({reply, recommendedBookIds, followUpSuggestions}),
    );
  } catch (err) {
    const existingStatus =
      typeof err === 'object' &&
      err !== null &&
      'statusCode' in err &&
      typeof (err as {statusCode: unknown}).statusCode === 'number'
        ? (err as {statusCode: number}).statusCode
        : 0;
    const msg = err instanceof Error ? err.message : 'Server processing error.';
    const lower = msg.toLowerCase();
    const status =
      existingStatus >= 400
        ? existingStatus
        : lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('api key')
          ? 403
          : lower.includes('resource_exhausted') || lower.includes('429')
            ? 429
            : 500;
    const message =
      existingStatus >= 400
        ? msg
        : status === 403
          ? 'Gemini API key စစ်ဆေးမှု မအောင်မြင်ပါ။ Settings > Secrets တွင် GEMINI_API_KEY ကို စစ်ဆေးပေးပါ။'
          : status === 429
            ? 'Gemini AI အသုံးပြုမှု Limit ယာယီပြည့်သွားပါသည်။ ခဏအကြာ ထပ်မံစမ်းသပ်ပါ။'
            : msg;
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({error: message}));
  }
}
