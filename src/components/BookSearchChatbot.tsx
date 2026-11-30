import {useEffect, useMemo, useRef, useState} from 'react';
import {
  BookOpen,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BookChatMessage,
  BookChatTurnPayload,
  sendBookChatMessage,
} from '../lib/bookChat';
import {getScriptFontClass} from '../lib/scriptFonts';
import {BookItem} from '../types/library';

interface BookSearchChatbotProps {
  books: BookItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenBook: (book: BookItem) => void;
}

const STARTER_PROMPTS = [
  'ကုရ်အာန် ဘာသာပြန်နှင့် တဖ်စီရ် စာအုပ်များ ရှာပေးပါ',
  'နမာဇ်၊ ရိုဇာနှင့် ဖိကဟ်ဆိုင်ရာ စာအုပ်များ ဘာတွေရှိလဲ',
  'ဟဒီးစ် ကျမ်းစာအုပ်များ အကြံပြုပေးပါ',
  'Beginner friendly Islamic books in Burmese',
];

function createWelcomeMessage(): BookChatMessage {
  return {
    id: 'welcome',
    role: 'model',
    text: 'အဿလာမုအလိုက်ကွမ်။ စာကြည့်တိုက်ထဲမှ စာအုပ်များကို ခေါင်းစဉ်၊ စာရေးသူ၊ အကြောင်းအရာ သို့မဟုတ် ဖတ်ရှုလိုသည့်အဆင့်အလိုက် မေးမြန်းရှာဖွေနိုင်ပါသည်။',
    followUpSuggestions: STARTER_PROMPTS.slice(0, 3),
  };
}

export function BookSearchChatbot({
  books,
  open,
  onOpenChange,
  onOpenBook,
}: BookSearchChatbotProps) {
  const [messages, setMessages] = useState<BookChatMessage[]>(() => [
    createWelcomeMessage(),
  ]);
  const [draft, setDraft] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const booksById = useMemo(() => {
    const map = new Map<string, BookItem>();
    for (const book of books) {
      map.set(book.id, book);
    }
    return map;
  }, [books]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
    }
  }, [open]);

  useEffect(() => {
    if (open) {
      threadEndRef.current?.scrollIntoView({behavior: 'smooth'});
    }
  }, [messages, isLoading, open]);

  const handleResetChat = () => {
    if (isLoading) return;
    setMessages([createWelcomeMessage()]);
    setDraft('');
    setLastFailedPrompt(null);
  };

  const submitQuery = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isLoading) return;

    const historyForRequest: BookChatTurnPayload[] = messages
      .filter((m) => m.id !== 'welcome' && !m.isError)
      .map((m) => ({
        role: m.role,
        text:
          m.role === 'model' &&
          m.recommendedBookIds &&
          m.recommendedBookIds.length > 0
            ? `${m.text}\n[Recommended Book IDs: ${m.recommendedBookIds.join(', ')}]`
            : m.text,
      }));

    const userMsg: BookChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setDraft('');
    setLastFailedPrompt(null);
    setIsLoading(true);

    try {
      const result = await sendBookChatMessage({
        message: trimmed,
        history: historyForRequest,
        books,
      });

      const assistantMsg: BookChatMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: result.reply,
        recommendedBookIds: result.recommendedBookIds,
        followUpSuggestions: result.followUpSuggestions,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errText =
        err instanceof Error
          ? err.message
          : 'စာအုပ်ရှာ AI နှင့် ချိတ်ဆက်မှု မအောင်မြင်ပါ။ ထပ်မံကြိုးစားပါ။';
      setLastFailedPrompt(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'model',
          text: errText,
          isError: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuery(draft);
  };

  return (
    <>
      {/* Floating Launcher Button */}
      {!open && (
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          aria-label="Open Gemini Book Search Chatbot"
          className="fixed bottom-5 right-5 z-30 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#0D1830] hover:bg-[#17294F] dark:bg-[#1E3A8A] dark:hover:bg-[#2563EB] text-white border border-[#283E6B] dark:border-[#3B82F6]/50 shadow-xl flex items-center gap-2.5 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
        >
          <span className="w-7 h-7 rounded-lg bg-[#146B3A] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#E2C792]" aria-hidden="true" />
          </span>
          <span className="text-xs sm:text-sm font-semibold whitespace-nowrap">
            AI စာအုပ်ရှာ
          </span>
        </button>
      )}

      {/* Multi-turn Chat Panel */}
      {open && (
        <section
          role="dialog"
          aria-label="Gemini AI Book Search Assistant"
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[420px] h-[min(82vh,610px)] z-50 flex flex-col rounded-2xl bg-white dark:bg-[#0D1526] border border-[#D4DBE8] dark:border-[#1E2C4A] shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <header className="px-4 py-3 bg-[#0D1830] dark:bg-[#070E1E] text-white border-b border-[#1D2F57] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#146B3A] border border-[#6EE7B7]/30 flex items-center justify-center shrink-0">
                <MessageSquareText className="w-4 h-4 text-[#E2C792]" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-white truncate">
                  စာအုပ်ရှာ AI လက်ထောက်
                </h2>
                <p className="text-[11px] text-[#CBD5E1] truncate">
                  Gemini Book Librarian · စာအုပ် {books.length} အုပ်
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleResetChat}
                disabled={isLoading}
                title="စကားဝိုင်းအသစ် စတင်ရန်"
                aria-label="Start new chat"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#CBD5E1] hover:text-white hover:bg-white/10 disabled:opacity-50 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                title="ပိတ်ရန်"
                aria-label="Close chat"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#CBD5E1] hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Scrollable Thread */}
          <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-3.5 bg-[#F8FAFC] dark:bg-[#080F1E]">
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isLatestModel =
                !isUser &&
                idx === messages.length - 1 &&
                !msg.isError &&
                !isLoading;

              const matchedBooks = (msg.recommendedBookIds || [])
                .map((id) => booksById.get(id))
                .filter((b): b is BookItem => Boolean(b));

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isUser ? 'items-end' : 'items-start'
                  } space-y-2`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-[13px] leading-[1.75] whitespace-pre-wrap ${
                      isUser
                        ? 'bg-[#1E3A8A] dark:bg-[#2563EB] text-white rounded-br-xs'
                        : msg.isError
                          ? 'bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 rounded-bl-xs'
                          : 'bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] text-[#131B2E] dark:text-[#F1F5F9] rounded-bl-xs shadow-2xs'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {/* Retry button on error */}
                  {msg.isError && lastFailedPrompt && idx === messages.length - 1 && (
                    <button
                      type="button"
                      onClick={() => void submitQuery(lastFailedPrompt)}
                      className="text-xs font-semibold text-[#1E3A8A] dark:text-[#60A5FA] hover:underline px-1"
                    >
                      ထပ်မံကြိုးစားရန် (Retry)
                    </button>
                  )}

                  {/* Interactive Book Result Cards */}
                  {matchedBooks.length > 0 && (
                    <div className="w-full space-y-2 pt-0.5">
                      {matchedBooks.map((book) => (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() => onOpenBook(book)}
                          className="w-full text-left p-3 rounded-xl bg-white dark:bg-[#0D1526] hover:bg-[#EFF3FA] dark:hover:bg-[#131E36] border border-[#D4DBE8] dark:border-[#1E2C4A] transition-colors flex items-start justify-between gap-3 group"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <p
                              className={`text-[13px] font-bold text-[#131B2E] dark:text-[#F1F5F9] group-hover:text-[#1E3A8A] dark:group-hover:text-[#60A5FA] line-clamp-2 ${getScriptFontClass(book.title)}`}
                            >
                              {book.title}
                            </p>
                            <p className="text-[11.5px] text-[#525E75] dark:text-[#94A3B8] line-clamp-1">
                              {book.author ? (
                                <span className={getScriptFontClass(book.author)}>
                                  {book.author} ·{' '}
                                </span>
                              ) : null}
                              <span>{book.categoryLabel}</span>
                              {book.pages > 0 ? ` · ${book.pages} စာမျက်နှာ` : ''}
                            </p>
                          </div>
                          <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EBF4EE] dark:bg-[#0D231B] text-[#146B3A] dark:text-[#6EE7B7] text-[11px] font-semibold">
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>ဖတ်ရန်</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Quick Follow-Up Suggestions */}
                  {isLatestModel &&
                    msg.followUpSuggestions &&
                    msg.followUpSuggestions.length > 0 && (
                      <div className="w-full flex flex-wrap gap-1.5 pt-1">
                        {msg.followUpSuggestions.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => void submitQuery(suggestion)}
                            className="text-left text-[11.5px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#131E36] hover:bg-[#EFF3FA] dark:hover:bg-[#1B2B4B] border border-[#D4DBE8] dark:border-[#263759] text-[#1E3A8A] dark:text-[#93C5FD] transition-colors"
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              );
            })}

            {isLoading && (
              <div className="flex items-start">
                <div className="rounded-xl rounded-bl-xs px-3.5 py-2.5 bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] text-xs text-[#525E75] dark:text-[#94A3B8] inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#146B3A] dark:text-[#6EE7B7]" />
                  <span>စာအုပ်များ ရှာဖွေစဉ်းစားနေပါသည်...</span>
                </div>
              </div>
            )}

            <div ref={threadEndRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={handleFormSubmit}
            className="p-3 bg-white dark:bg-[#0D1526] border-t border-[#E2E6EE] dark:border-[#1E2C4A] flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={isLoading}
              maxLength={1000}
              placeholder="လိုချင်သော စာအုပ်အကြောင်း မေးမြန်းပါ..."
              aria-label="Ask Gemini to search for books"
              className="flex-1 min-h-[42px] px-3 py-2 text-xs sm:text-sm rounded-lg bg-[#F6F7FA] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] text-[#131B2E] dark:text-[#F1F5F9] placeholder:text-[#64748B] dark:placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] dark:focus:ring-[#60A5FA]"
            />
            <button
              type="submit"
              disabled={isLoading || !draft.trim()}
              aria-label="Send message"
              className="min-h-[42px] px-3.5 rounded-lg bg-[#146B3A] hover:bg-[#0F522D] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
