import {useEffect, useState} from 'react';
import {
  ArrowLeft,
  Bookmark,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Info,
  Loader2,
  User,
  X,
} from 'lucide-react';
import {
  downloadBookDirectly,
  formatDownloadBytes,
  loadBookPdfBytesForReader,
  resolveBookPdfSource,
} from '../lib/directDownload';
import {isValidSafeHttpsUrl} from '../lib/googleDrive';
import {getScriptFontClass} from '../lib/scriptFonts';
import {BookCategoryId, BookItem, CategoryItem} from '../types/library';
import {BookCoverFrame} from './BookCoverFrame';
import {BookTitleEditor} from './BookTitleEditor';
import {PdfCanvasViewer} from './PdfCanvasViewer';
import {ThemeToggle} from './ThemeToggle';

interface BookReaderModalProps {
  book: BookItem | null;
  onClose: () => void;
  isBookmarked: boolean;
  onToggleBookmark: (bookId: string) => void;
  isAdmin?: boolean;
  categories?: CategoryItem[];
  onRenameBook?: (bookId: string, newTitle: string) => Promise<void>;
  onChangeBookCategory?: (
    bookId: string,
    categoryId: BookCategoryId,
  ) => Promise<void>;
  onUpdateBookDetails?: (
    bookId: string,
    newTitle: string,
    categoryId: BookCategoryId,
  ) => Promise<void>;
}

type ReaderEngine = 'builtin' | 'drive';

export function BookReaderModal({
  book,
  onClose,
  isBookmarked,
  onToggleBookmark,
  isAdmin = false,
  categories = [],
  onRenameBook,
  onChangeBookCategory,
  onUpdateBookDetails,
}: BookReaderModalProps) {
  const [isUpdatingCategory, setIsUpdatingCategory] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);
  const [isZenMode, setIsZenMode] = useState(false);

  const [readerEngine, setReaderEngine] = useState<ReaderEngine>('builtin');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array<ArrayBuffer> | null>(
    null,
  );
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [loadProgress, setLoadProgress] = useState<{
    loaded: number;
    total: number | null;
  }>({loaded: 0, total: null});
  const [pdfLoadError, setPdfLoadError] = useState('');

  // Lock background page scroll while full-screen reader is open
  useEffect(() => {
    if (!book) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [book]);

  // Reset per-book state and stream verified PDF for Built-in Full-Screen Reader
  useEffect(() => {
    setIsDownloading(false);
    setDownloadError('');
    setShowInfoDrawer(false);
    setIsZenMode(false);
    setPdfBytes(null);
    setPdfLoadError('');
    setLoadProgress({loaded: 0, total: null});

    if (!book) return;

    const {fileId, sourceUrl} = resolveBookPdfSource(book);
    if (!fileId && !sourceUrl) {
      setIsLoadingPdf(false);
      if (isValidSafeHttpsUrl(book.driveViewUrl)) {
        setReaderEngine('drive');
      } else {
        setReaderEngine('builtin');
        setPdfLoadError('PDF ဖိုင်လင့်ခ် မရှိသေးပါ။');
      }
      return;
    }

    setReaderEngine('builtin');
    const controller = new AbortController();
    setIsLoadingPdf(true);

    loadBookPdfBytesForReader(book, {
      signal: controller.signal,
      onProgress: (loaded, total) => {
        if (!controller.signal.aborted) {
          setLoadProgress({loaded, total});
        }
      },
    })
      .then((bytes) => {
        if (controller.signal.aborted) return;
        setPdfBytes(bytes);
        setIsLoadingPdf(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setIsLoadingPdf(false);
        const message =
          err instanceof Error
            ? err.message
            : 'PDF ဖိုင်ကို တိုက်ရိုက်ဖွင့်၍ မရနိုင်ပါ။';

        // If backend stream proxy isn't reachable, auto-fallback cleanly to full-screen Drive Viewer when available
        if (
          message === 'API_UNAVAILABLE' &&
          isValidSafeHttpsUrl(book.driveViewUrl)
        ) {
          setReaderEngine('drive');
          return;
        }
        setPdfLoadError(message);
      });

    return () => {
      controller.abort();
    };
  }, [book]);

  useEffect(() => {
    if (!book) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showInfoDrawer) {
          setShowInfoDrawer(false);
        } else if (isZenMode) {
          setIsZenMode(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [book, onClose, showInfoDrawer, isZenMode]);

  if (!book) return null;

  const safeViewUrl = isValidSafeHttpsUrl(book.driveViewUrl)
    ? book.driveViewUrl
    : '';
  const safeDownloadUrl = isValidSafeHttpsUrl(book.driveDownloadUrl)
    ? book.driveDownloadUrl
    : '';
  const {fileId: driveFileId, sourceUrl: verifiedSourceUrl} =
    resolveBookPdfSource(book);
  const canDownload = Boolean(driveFileId || verifiedSourceUrl || safeDownloadUrl);

  const categoryLabel =
    categories.find((c) => c.id === book.categoryId)?.nameMy ||
    book.categoryLabel;

  const loadPercent =
    loadProgress.total && loadProgress.total > 0
      ? Math.min(
          100,
          Math.round((loadProgress.loaded / loadProgress.total) * 100),
        )
      : null;

  const handleDirectDownload = async () => {
    if (isDownloading) return;
    setDownloadError('');
    setIsDownloading(true);
    try {
      await downloadBookDirectly(book);
    } catch (err) {
      setDownloadError(
        err instanceof Error
          ? err.message
          : 'PDF ဖိုင်ကို တိုက်ရိုက်ဒေါင်းလုဒ်ရယူ၍ မရနိုင်ပါ။',
      );
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-modal-title"
      className="fixed inset-0 z-50 w-screen h-dvh bg-[#F6F7FA] dark:bg-[#050914] flex flex-col overflow-hidden"
    >
      {/* Top Reader Navigation Bar (hidden in Zen reading mode) */}
      {!isZenMode && (
        <header className="min-h-[52px] px-2 sm:px-4 py-1.5 border-b border-[#E2E6EE] dark:border-[#1E2C4A] bg-white dark:bg-[#09101E] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={onClose}
              aria-label="စာကြည့်တိုက်သို့ ပြန်သွားရန်"
              className="min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[38px] rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-[#131B2E] dark:text-[#F1F5F9] hover:bg-[#EFF3FA] dark:hover:bg-[#1B2A4A] flex items-center justify-center shrink-0 transition-colors"
            >
              <ArrowLeft className="w-5 h-5 sm:w-4 sm:h-4" />
            </button>

            <div className="min-w-0 flex-1">
              <h2
                id="book-modal-title"
                className={`text-sm sm:text-[15px] font-bold text-[#131B2E] dark:text-[#F1F5F9] truncate ${getScriptFontClass(book.title)}`}
              >
                {book.title}
              </h2>
              <p className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#525E75] dark:text-[#94A3B8] truncate">
                <span>{categoryLabel}</span>
                {book.author.trim() && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{book.author}</span>
                  </>
                )}
                {book.pages > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{book.pages} စာမျက်နှာ</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {safeViewUrl && (
              <div className="hidden md:flex items-center gap-1 p-0.5 bg-[#F1F4F9] dark:bg-[#131E36] rounded-lg">
                <button
                  type="button"
                  onClick={() => setReaderEngine('builtin')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                    readerEngine === 'builtin'
                      ? 'bg-white dark:bg-[#1E2C4A] text-[#1E3A8A] dark:text-[#93C5FD] shadow-xs'
                      : 'text-[#525E75] dark:text-[#94A3B8]'
                  }`}
                >
                  PDF Reader
                </button>
                <button
                  type="button"
                  onClick={() => setReaderEngine('drive')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                    readerEngine === 'drive'
                      ? 'bg-white dark:bg-[#1E2C4A] text-[#1E3A8A] dark:text-[#93C5FD] shadow-xs'
                      : 'text-[#525E75] dark:text-[#94A3B8]'
                  }`}
                >
                  Drive Viewer
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowInfoDrawer(true)}
              aria-label="စာအုပ်အချက်အလက်"
              title="စာအုပ်အချက်အလက်"
              className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[38px] sm:px-3 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-[#131B2E] dark:text-[#F1F5F9] hover:bg-[#EFF3FA] dark:hover:bg-[#1B2A4A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Info className="w-4 h-4 text-[#1E3A8A] dark:text-[#93C5FD]" />
              <span className="hidden lg:inline">အချက်အလက်</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleBookmark(book.id)}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark'}
              title={isBookmarked ? 'သိမ်းပြီး' : 'သိမ်းဆည်းရန်'}
              className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[38px] sm:px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                isBookmarked
                  ? 'bg-[#B85338] border-[#B85338] text-white'
                  : 'bg-white dark:bg-[#131E36] border-[#D4DBE8] dark:border-[#263759] text-[#334155] dark:text-[#F1F5F9] hover:bg-[#EFF3FA] dark:hover:bg-[#1B2A4A]'
              }`}
            >
              <Bookmark
                className="w-4 h-4"
                fill={isBookmarked ? 'currentColor' : 'none'}
              />
              <span className="hidden xl:inline">
                {isBookmarked ? 'သိမ်းပြီး' : 'သိမ်းရန်'}
              </span>
            </button>

            {canDownload && (
              <button
                type="button"
                onClick={handleDirectDownload}
                disabled={isDownloading}
                aria-label="PDF ဒေါင်းလုဒ်ရယူရန်"
                title="PDF ဒေါင်းလုဒ်ရယူရန်"
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[38px] sm:px-3.5 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] hover:bg-[#172D6B] dark:hover:bg-[#1D4ED8] disabled:opacity-70 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                {isDownloading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span className="hidden md:inline whitespace-nowrap">
                  {isDownloading ? 'ဒေါင်းနေသည်...' : 'ဒေါင်းလုဒ်'}
                </span>
              </button>
            )}

            <div className="hidden sm:block">
              <ThemeToggle variant="surface" />
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="ပိတ်ရန်"
              className="hidden sm:flex w-[38px] h-[38px] rounded-lg bg-white dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] text-[#334155] dark:text-[#F1F5F9] hover:bg-[#EFF3FA] dark:hover:bg-[#1B2A4A] items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>
      )}

      {/* Main Full-Screen PDF Reading Surface */}
      <main className="flex-1 min-h-0 flex flex-col relative">
        {readerEngine === 'builtin' ? (
          isLoadingPdf ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-4">
              <div className="w-full max-w-sm bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-2xl p-6 space-y-4 shadow-sm">
                <Loader2 className="w-8 h-8 animate-spin text-[#1E3A8A] dark:text-[#60A5FA] mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                    PDF စာအုပ် ဖွင့်နေပါသည်...
                  </p>
                  <p className="text-xs text-[#525E75] dark:text-[#94A3B8] tabular-nums">
                    {loadProgress.loaded > 0
                      ? loadProgress.total
                        ? `${formatDownloadBytes(loadProgress.loaded)} / ${formatDownloadBytes(loadProgress.total)} (${loadPercent ?? 0}%)`
                        : `${formatDownloadBytes(loadProgress.loaded)} ဖတ်ယူပြီး`
                      : 'ဖိုင်အချက်အလက် စစ်ဆေးနေပါသည်...'}
                  </p>
                </div>

                <div className="w-full h-2 rounded-full bg-[#E2E6EE] dark:bg-[#1E2C4A] overflow-hidden">
                  <div
                    className="h-full bg-[#1E3A8A] dark:bg-[#3B82F6] transition-all duration-150"
                    style={{
                      width: `${loadPercent !== null ? Math.max(8, loadPercent) : 35}%`,
                    }}
                  />
                </div>

                {safeViewUrl && (
                  <button
                    type="button"
                    onClick={() => setReaderEngine('drive')}
                    className="w-full min-h-[42px] px-4 py-2 rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD] hover:bg-[#EFF3FA] dark:hover:bg-[#131E36]"
                  >
                    Google Drive Viewer ဖြင့် ချက်ချင်းဖတ်ရန်
                  </button>
                )}
              </div>
            </div>
          ) : pdfBytes ? (
            <PdfCanvasViewer
              bookId={book.id}
              pdfBytes={pdfBytes}
              isZenMode={isZenMode}
              onToggleZenMode={() => setIsZenMode((prev) => !prev)}
              onFallbackToDrive={
                safeViewUrl ? () => setReaderEngine('drive') : undefined
              }
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
              <div className="w-full max-w-md bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-2xl p-6 space-y-4">
                <FileText className="w-9 h-9 text-[#B85338] dark:text-[#F0947A] mx-auto" />
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                    PDF ကို တိုက်ရိုက်ဖွင့်၍ မရနိုင်သေးပါ
                  </h3>
                  <p className="text-xs text-[#525E75] dark:text-[#94A3B8] leading-relaxed">
                    {pdfLoadError ||
                      'Google Drive Viewer သို့မဟုတ် ဒေါင်းလုဒ်ဖြင့် ဖတ်ရှုနိုင်ပါသည်။'}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
                  {safeViewUrl && (
                    <button
                      type="button"
                      onClick={() => setReaderEngine('drive')}
                      className="w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] text-white text-xs font-semibold"
                    >
                      Google Drive Viewer ဖြင့်ဖွင့်ရန်
                    </button>
                  )}
                  {canDownload && (
                    <button
                      type="button"
                      onClick={handleDirectDownload}
                      disabled={isDownloading}
                      className="w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-xs font-semibold text-[#131B2E] dark:text-[#F1F5F9]"
                    >
                      PDF ဒေါင်းလုဒ်ရယူရန်
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        ) : safeViewUrl ? (
          <div className="flex-1 min-h-0 flex flex-col bg-[#EFF2F7] dark:bg-[#09101E]">
            <iframe
              title={book.title}
              src={safeViewUrl}
              className="w-full h-full flex-1 border-0"
              allow="autoplay"
              allowFullScreen
            />
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center p-6 text-sm text-[#525E75] dark:text-[#94A3B8]">
            PDF ကြည့်ရှုရန် လင့်ခ်မရှိသေးပါ။
          </div>
        )}
      </main>

      {/* Slide-Over Book Details & Admin Edit Drawer */}
      {showInfoDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end"
          onClick={() => setShowInfoDrawer(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full bg-white dark:bg-[#0D1526] border-l border-[#E2E6EE] dark:border-[#1E2C4A] flex flex-col shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#E2E6EE] dark:border-[#1E2C4A] flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                စာအုပ်အချက်အလက်
              </h3>
              <div className="flex items-center gap-2">
                <div className="sm:hidden">
                  <ThemeToggle variant="surface" />
                </div>
                <button
                  type="button"
                  onClick={() => setShowInfoDrawer(false)}
                  aria-label="အချက်အလက်ပိတ်ရန်"
                  className="min-w-[40px] min-h-[40px] rounded-lg border border-[#D4DBE8] dark:border-[#263759] flex items-center justify-center text-[#334155] dark:text-[#F1F5F9]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="flex gap-4 items-start">
                <div className="w-24 aspect-[3/4] rounded-lg overflow-hidden border border-[#E2E6EE] dark:border-[#1E2C4A] shrink-0 shadow-xs">
                  <BookCoverFrame book={book} />
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-xs font-semibold text-[#B85338] dark:text-[#F0947A]">
                    {categoryLabel} · {book.type}
                  </p>
                  <BookTitleEditor
                    title={book.title}
                    categoryId={book.categoryId}
                    categories={categories}
                    canEdit={Boolean(
                      isAdmin && (onUpdateBookDetails || onRenameBook),
                    )}
                    onSaveTitle={
                      onRenameBook
                        ? (nextTitle) => onRenameBook(book.id, nextTitle)
                        : undefined
                    }
                    onSaveBookDetails={
                      onUpdateBookDetails
                        ? (nextTitle, nextCategoryId) =>
                            onUpdateBookDetails(
                              book.id,
                              nextTitle,
                              nextCategoryId,
                            )
                        : undefined
                    }
                    variant="modal"
                  />
                </div>
              </div>

              {isAdmin && onChangeBookCategory && categories.length > 0 && (
                <label className="flex items-center justify-between gap-2 bg-[#F6F7FA] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] rounded-lg px-3 py-2 text-xs font-medium text-[#131B2E] dark:text-[#F1F5F9]">
                  <span className="inline-flex items-center gap-1.5 text-[#525E75] dark:text-[#94A3B8]">
                    <FolderOpen className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
                    <span>ကဏ္ဍ:</span>
                  </span>
                  <select
                    value={book.categoryId}
                    disabled={isUpdatingCategory}
                    onChange={async (e) => {
                      const nextId = e.target.value as BookCategoryId;
                      if (nextId === book.categoryId) return;
                      try {
                        setIsUpdatingCategory(true);
                        await onChangeBookCategory(book.id, nextId);
                      } finally {
                        setIsUpdatingCategory(false);
                      }
                    }}
                    aria-label="စာအုပ်ကဏ္ဍပြောင်းရန်"
                    className="bg-transparent text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD] focus:outline-none cursor-pointer"
                  >
                    {categories
                      .filter((c) => c.id !== 'videos')
                      .map((c) => (
                        <option
                          key={c.id}
                          value={c.id}
                          className="bg-white dark:bg-[#0D1526] text-[#131B2E] dark:text-[#F1F5F9]"
                        >
                          {c.nameMy}
                        </option>
                      ))}
                  </select>
                </label>
              )}

              <div className="space-y-2 text-xs text-[#525E75] dark:text-[#94A3B8] border-y border-[#E6EAF2] dark:border-[#1E2C4A] py-3.5">
                {book.author.trim() && (
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-[#1E3A8A] dark:text-[#93C5FD]" />
                    <span className={getScriptFontClass(book.author)}>
                      {book.author}
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {book.hijriYear && <span>{book.hijriYear}</span>}
                  {book.hijriYear && book.pages > 0 && (
                    <span aria-hidden="true">·</span>
                  )}
                  {book.pages > 0 && (
                    <span className="tabular-nums">{book.pages} စာမျက်နှာ</span>
                  )}
                  {(book.hijriYear || book.pages > 0) && book.fileSize && (
                    <span aria-hidden="true">·</span>
                  )}
                  {book.fileSize && (
                    <span className="tabular-nums">{book.fileSize}</span>
                  )}
                </div>
              </div>

              {book.summary && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                    အကျဉ်းချုပ်
                  </p>
                  <p
                    className={`text-sm text-[#334155] dark:text-[#CBD5E1] leading-[1.8] ${getScriptFontClass(book.summary)}`}
                  >
                    {book.summary}
                  </p>
                </div>
              )}

              {safeViewUrl && (
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                    စာဖတ်စနစ် ရွေးချယ်ရန်
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReaderEngine('builtin');
                        setShowInfoDrawer(false);
                      }}
                      className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-semibold ${
                        readerEngine === 'builtin'
                          ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
                          : 'border-[#D4DBE8] dark:border-[#263759] text-[#131B2E] dark:text-[#F1F5F9]'
                      }`}
                    >
                      Built-in Reader
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReaderEngine('drive');
                        setShowInfoDrawer(false);
                      }}
                      className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-semibold ${
                        readerEngine === 'drive'
                          ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
                          : 'border-[#D4DBE8] dark:border-[#263759] text-[#131B2E] dark:text-[#F1F5F9]'
                      }`}
                    >
                      Google Drive Viewer
                    </button>
                  </div>
                </div>
              )}

              {downloadError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-[#B85338] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2B1218] border border-[#FECACA] dark:border-[#7F1D1D] rounded-lg px-3 py-2"
                >
                  {downloadError}
                </p>
              )}

              <div className="space-y-2.5 pt-2">
                {canDownload && (
                  <button
                    type="button"
                    onClick={handleDirectDownload}
                    disabled={isDownloading}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] hover:bg-[#172D6B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-70"
                  >
                    {isDownloading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>
                      {isDownloading
                        ? 'ဒေါင်းလုဒ်စတင်နေသည်...'
                        : 'PDF ဒေါင်းလုဒ်ရယူရန်'}
                    </span>
                  </button>
                )}

                {safeViewUrl && (
                  <a
                    href={safeViewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-[#131B2E] dark:text-[#F1F5F9] text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4 text-[#1E3A8A] dark:text-[#93C5FD]" />
                    <span>Google Drive ဖြင့် သီးသန့်ဖွင့်ရန်</span>
                  </a>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
