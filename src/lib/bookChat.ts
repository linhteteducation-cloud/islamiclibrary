import {BookItem} from '../types/library';

export interface BookChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  recommendedBookIds?: string[];
  followUpSuggestions?: string[];
  isError?: boolean;
}

export interface BookChatTurnPayload {
  role: 'user' | 'model';
  text: string;
}

export interface BookChatResponse {
  reply: string;
  recommendedBookIds: string[];
  followUpSuggestions: string[];
}

export async function sendBookChatMessage(params: {
  message: string;
  history: BookChatTurnPayload[];
  books: BookItem[];
}): Promise<BookChatResponse> {
  const compactBooks = params.books.slice(0, 250).map((b) => ({
    id: b.id,
    title: b.title,
    author: b.author || '',
    categoryLabel: b.categoryLabel || '',
    type: b.type || 'Book',
    hijriYear: b.hijriYear || '',
    pages: b.pages || 0,
    summary: (b.summary || '').slice(0, 160),
  }));

  const response = await fetch('/api/chat/books', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      message: params.message,
      history: params.history.slice(-20),
      books: compactBooks,
    }),
  });

  const rawBody = await response.text().catch(() => '');
  let data: Partial<BookChatResponse & {error?: string}> = {};
  try {
    data = rawBody ? (JSON.parse(rawBody) as typeof data) : {};
  } catch {
    data = {};
  }

  if (!response.ok) {
    if (data.error) {
      throw new Error(data.error);
    }
    if (response.status === 403) {
      throw new Error(
        'Gemini AI ဝန်ဆောင်မှု ခွင့်ပြုချက် မရရှိပါ (HTTP 403)။ Settings > Secrets တွင် GEMINI_API_KEY ထည့်သွင်းထားခြင်း သို့မဟုတ် စာမျက်နှာ Refresh ပြုလုပ်ခြင်းကို စစ်ဆေးပေးပါ။',
      );
    }
    throw new Error(
      `စာအုပ်ရှာ AI နှင့် ချိတ်ဆက်မှု မအောင်မြင်ပါ (HTTP ${response.status})။`,
    );
  }

  return {
    reply:
      typeof data.reply === 'string' && data.reply.trim()
        ? data.reply.trim()
        : 'ရှာဖွေမှု ပြီးဆုံးပါပြီ။',
    recommendedBookIds: Array.isArray(data.recommendedBookIds)
      ? data.recommendedBookIds.filter((id): id is string => typeof id === 'string')
      : [],
    followUpSuggestions: Array.isArray(data.followUpSuggestions)
      ? data.followUpSuggestions.filter((s): s is string => typeof s === 'string')
      : [],
  };
}
