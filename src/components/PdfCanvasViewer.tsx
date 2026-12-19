import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type {PDFDocumentProxy, RenderTask} from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Minimize2,
  ScrollText,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

export type ReaderViewMode = 'page' | 'scroll';
export type ReaderFitMode = 'fit-page' | 'fit-width' | 'custom';

interface PdfCanvasViewerProps {
  bookId: string;
  pdfBytes: Uint8Array<ArrayBuffer>;
  isZenMode: boolean;
  onToggleZenMode: () => void;
  onFallbackToDrive?: () => void;
}

interface PageDimensions {
  width: number;
  height: number;
}

const POSITION_STORAGE_PREFIX = 'mml_reader_page_v1_';

function readSavedPage(bookId: string): number {
  try {
    const raw = localStorage.getItem(`${POSITION_STORAGE_PREFIX}${bookId}`);
    const parsed = raw ? Number(raw) : 1;
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
  } catch {
    return 1;
  }
}

function saveReadingPage(bookId: string, page: number): void {
  try {
    localStorage.setItem(`${POSITION_STORAGE_PREFIX}${bookId}`, String(page));
  } catch {
    // Ignore storage errors
  }
}

function LazyScrollPageCanvas({
  pdfDoc,
  pageNumber,
  targetWidth,
  isNearViewport,
  onVisible,
}: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  targetWidth: number;
  isNearViewport: boolean;
  onVisible: (pageNumber: number, ratio: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const [aspectRatio, setAspectRatio] = useState(1.414);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            onVisible(pageNumber, entry.intersectionRatio);
          }
        }
      },
      {threshold: [0.15, 0.5, 0.85]},
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [pageNumber, onVisible]);

  useEffect(() => {
    let cancelled = false;
    if (!isNearViewport) {
      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
      setRendered(false);
      return;
    }

    const render = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const baseViewport = page.getViewport({scale: 1});
        setAspectRatio(baseViewport.height / Math.max(1, baseViewport.width));

        const canvas = canvasRef.current;
        if (!canvas) return;
        const cssScale = Math.max(0.25, targetWidth / baseViewport.width);
        const dpr = Math.min(window.devicePixelRatio || 1, 2.2);
        const renderViewport = page.getViewport({scale: cssScale * dpr});

        canvas.width = Math.max(1, Math.floor(renderViewport.width));
        canvas.height = Math.max(1, Math.floor(renderViewport.height));
        canvas.style.width = `${Math.floor(baseViewport.width * cssScale)}px`;
        canvas.style.height = `${Math.floor(baseViewport.height * cssScale)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        renderTaskRef.current?.cancel();
        const task = page.render({
          canvas,
          canvasContext: ctx,
          viewport: renderViewport,
        });
        renderTaskRef.current = task;
        await task.promise;
        if (!cancelled) {
          setRendered(true);
        }
      } catch (err) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          (err as {name?: string}).name === 'RenderingCancelledException'
        ) {
          return;
        }
      }
    };

    void render();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
    };
  }, [pdfDoc, pageNumber, targetWidth, isNearViewport]);

  const estimatedHeight = Math.round(targetWidth * aspectRatio);

  return (
    <div
      ref={containerRef}
      data-pdf-page={pageNumber}
      style={{
        width: `${Math.floor(targetWidth)}px`,
        minHeight: `${estimatedHeight}px`,
      }}
      className="relative mx-auto bg-white shadow-md border border-[#E2E6EE] dark:border-[#1E2C4A] flex items-center justify-center overflow-hidden"
    >
      {isNearViewport ? (
        <canvas ref={canvasRef} className="block max-w-full" />
      ) : null}
      {!rendered && (
        <span className="absolute inset-0 flex items-center justify-center text-xs text-[#64748B] tabular-nums pointer-events-none">
          စာမျက်နှာ {pageNumber}
        </span>
      )}
    </div>
  );
}

export function PdfCanvasViewer({
  bookId,
  pdfBytes,
  isZenMode,
  onToggleZenMode,
  onFallbackToDrive,
}: PdfCanvasViewerProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const singleCanvasRef = useRef<HTMLCanvasElement>(null);
  const singleRenderTaskRef = useRef<RenderTask | null>(null);
  const touchStartRef = useRef<{x: number; y: number; time: number} | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(() => readSavedPage(bookId));
  const [pageInputValue, setPageInputValue] = useState('');
  const [isEditingPage, setIsEditingPage] = useState(false);

  const [viewMode, setViewMode] = useState<ReaderViewMode>('page');
  const [fitMode, setFitMode] = useState<ReaderFitMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640
      ? 'fit-width'
      : 'fit-page',
  );
  const [zoomScale, setZoomScale] = useState(1);
  const [viewportSize, setViewportSize] = useState<{w: number; h: number}>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight - 110 : 700,
  });
  const [basePageDims, setBasePageDims] = useState<PageDimensions | null>(null);
  const [isParsingDoc, setIsParsingDoc] = useState(true);
  const [isRenderingPage, setIsRenderingPage] = useState(false);
  const [docError, setDocError] = useState('');
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);

  // Parse PDF document from verified bytes
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;
    setIsParsingDoc(true);
    setDocError('');

    const loadingTask = pdfjsLib.getDocument({
      data: pdfBytes.slice(),
    });

    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          void doc.cleanup();
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        const saved = readSavedPage(bookId);
        setCurrentPage(Math.min(Math.max(1, saved), doc.numPages));
        setIsParsingDoc(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setIsParsingDoc(false);
        setDocError(
          err instanceof Error
            ? err.message
            : 'PDF ဖိုင်ကို ဖွင့်၍ မရနိုင်ပါ။',
        );
      });

    return () => {
      cancelled = true;
      if (loadedDoc) {
        void loadedDoc.cleanup();
      }
      void loadingTask.destroy();
      setPdfDoc(null);
    };
  }, [bookId, pdfBytes]);

  // Persist current reading page
  useEffect(() => {
    if (numPages > 0) {
      saveReadingPage(bookId, currentPage);
    }
  }, [bookId, currentPage, numPages]);

  // Observe available PDF reading viewport size
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({w: rect.width, h: rect.height});
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isZenMode, viewMode]);

  // Track native browser fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleBrowserFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fallback gracefully to Zen mode if iframe/browser blocks Fullscreen API
      onToggleZenMode();
    }
  }, [onToggleZenMode]);

  const computeEffectiveScale = useCallback(
    (dims: PageDimensions): number => {
      const isMobile = viewportSize.w < 640;
      const horizPad = isMobile ? 8 : 32;
      const vertPad = isMobile ? 12 : 28;
      const availW = Math.max(240, viewportSize.w - horizPad);
      const availH = Math.max(240, viewportSize.h - vertPad);

      if (fitMode === 'fit-width') {
        return Math.max(0.35, Math.min(3.5, availW / dims.width));
      }
      if (fitMode === 'fit-page') {
        return Math.max(
          0.35,
          Math.min(3.5, Math.min(availW / dims.width, availH / dims.height)),
        );
      }
      return Math.max(0.4, Math.min(3.5, zoomScale));
    },
    [fitMode, viewportSize.w, viewportSize.h, zoomScale],
  );

  // Render active page in Single-Page mode
  useEffect(() => {
    if (!pdfDoc || viewMode !== 'page') return;
    let cancelled = false;
    setIsRenderingPage(true);

    const renderActivePage = async () => {
      try {
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        const baseVp = page.getViewport({scale: 1});
        const dims = {width: baseVp.width, height: baseVp.height};
        setBasePageDims(dims);

        const cssScale = computeEffectiveScale(dims);
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const renderVp = page.getViewport({scale: cssScale * dpr});

        const canvas = singleCanvasRef.current;
        if (!canvas) return;

        canvas.width = Math.max(1, Math.floor(renderVp.width));
        canvas.height = Math.max(1, Math.floor(renderVp.height));
        canvas.style.width = `${Math.floor(baseVp.width * cssScale)}px`;
        canvas.style.height = `${Math.floor(baseVp.height * cssScale)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        singleRenderTaskRef.current?.cancel();
        const task = page.render({
          canvas,
          canvasContext: ctx,
          viewport: renderVp,
        });
        singleRenderTaskRef.current = task;
        await task.promise;
        if (!cancelled) {
          setIsRenderingPage(false);
          if (viewportRef.current) {
            viewportRef.current.scrollTop = 0;
          }
        }
      } catch (err) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          (err as {name?: string}).name === 'RenderingCancelledException'
        ) {
          return;
        }
        if (!cancelled) {
          setIsRenderingPage(false);
        }
      }
    };

    void renderActivePage();

    return () => {
      cancelled = true;
      singleRenderTaskRef.current?.cancel();
      singleRenderTaskRef.current = null;
    };
  }, [pdfDoc, viewMode, currentPage, computeEffectiveScale]);

  const goToPage = useCallback(
    (targetPage: number) => {
      if (numPages <= 0) return;
      const clamped = Math.min(Math.max(1, targetPage), numPages);
      setCurrentPage(clamped);
      if (viewMode === 'scroll' && viewportRef.current) {
        const el = viewportRef.current.querySelector<HTMLElement>(
          `[data-pdf-page="${clamped}"]`,
        );
        el?.scrollIntoView({behavior: 'smooth', block: 'start'});
      }
    },
    [numPages, viewMode],
  );

  // Keyboard shortcuts for desktop reading
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (viewMode === 'page') {
          e.preventDefault();
          goToPage(currentPage + 1);
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (viewMode === 'page') {
          e.preventDefault();
          goToPage(currentPage - 1);
        }
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToPage(1);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToPage(numPages);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        const currentScale = basePageDims
          ? computeEffectiveScale(basePageDims)
          : zoomScale;
        setFitMode('custom');
        setZoomScale(Math.min(3.5, Number((currentScale + 0.2).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        const currentScale = basePageDims
          ? computeEffectiveScale(basePageDims)
          : zoomScale;
        setFitMode('custom');
        setZoomScale(Math.max(0.4, Number((currentScale - 0.2).toFixed(2))));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, currentPage, numPages, goToPage, basePageDims, computeEffectiveScale, zoomScale]);

  const handleZoomStep = (delta: number) => {
    const currentScale = basePageDims
      ? computeEffectiveScale(basePageDims)
      : zoomScale;
    setFitMode('custom');
    setZoomScale(
      Math.max(0.4, Math.min(3.5, Number((currentScale + delta).toFixed(2)))),
    );
  };

  const scrollModeWidth = useMemo(() => {
    const isMobile = viewportSize.w < 640;
    const availW = Math.max(260, viewportSize.w - (isMobile ? 16 : 48));
    if (fitMode === 'custom') {
      return Math.min(availW * 2.2, Math.max(260, 760 * zoomScale));
    }
    if (fitMode === 'fit-page') {
      return isMobile ? availW : Math.min(availW, 820);
    }
    return availW;
  }, [viewportSize.w, fitMode, zoomScale]);

  const handleScrollPageVisible = useCallback((pageNum: number) => {
    setCurrentPage(pageNum);
  }, []);

  const displayedZoomPercent = useMemo(() => {
    if (!basePageDims) return Math.round(zoomScale * 100);
    return Math.round(computeEffectiveScale(basePageDims) * 100);
  }, [basePageDims, computeEffectiveScale, zoomScale]);

  const scrollPageNumbers = useMemo(
    () => Array.from({length: numPages}, (_, idx) => idx + 1),
    [numPages],
  );

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (viewMode !== 'page' || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (viewMode !== 'page' || !touchStartRef.current || e.changedTouches.length !== 1) {
      return;
    }
    const start = touchStartRef.current;
    touchStartRef.current = null;

    // Only treat as swipe turn when horizontal overflow is minimal
    const el = viewportRef.current;
    if (el && el.scrollWidth > el.clientWidth + 12) return;

    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const dt = Date.now() - start.time;

    if (dt < 450 && Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) {
        goToPage(currentPage + 1);
      } else {
        goToPage(currentPage - 1);
      }
    }
  };

  if (isParsingDoc) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#1E3A8A] dark:text-[#60A5FA]" />
        <p className="text-sm font-semibold text-[#131B2E] dark:text-[#F1F5F9]">
          စာအုပ်စာမျက်နှာများ ပြင်ဆင်နေပါသည်...
        </p>
      </div>
    );
  }

  if (docError || !pdfDoc) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-sm font-medium text-[#B85338] dark:text-[#FCA5A5] max-w-md">
          {docError || 'PDF ဖိုင်ကို ဖွင့်၍ မရနိုင်ပါ။'}
        </p>
        {onFallbackToDrive && (
          <button
            type="button"
            onClick={onFallbackToDrive}
            className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] text-white text-sm font-semibold"
          >
            Google Drive Viewer ဖြင့် ဖွင့်ဖတ်ရန်
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col relative bg-[#E8ECF2] dark:bg-[#050914]">
      {/* Desktop / Tablet Reader Toolbar (hidden in Zen mode) */}
      {!isZenMode && (
        <div className="hidden sm:flex items-center justify-between gap-3 px-4 py-2 bg-white dark:bg-[#0D1526] border-b border-[#E2E6EE] dark:border-[#1E2C4A] shrink-0">
          {/* Mode Switcher */}
          <div className="flex items-center gap-1 p-1 bg-[#F1F4F9] dark:bg-[#131E36] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('page')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                viewMode === 'page'
                  ? 'bg-white dark:bg-[#1E2C4A] text-[#1E3A8A] dark:text-[#93C5FD] shadow-xs'
                  : 'text-[#525E75] dark:text-[#94A3B8] hover:text-[#131B2E] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>တစ်မျက်နှာချင်း</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('scroll')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                viewMode === 'scroll'
                  ? 'bg-white dark:bg-[#1E2C4A] text-[#1E3A8A] dark:text-[#93C5FD] shadow-xs'
                  : 'text-[#525E75] dark:text-[#94A3B8] hover:text-[#131B2E] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <ScrollText className="w-3.5 h-3.5" />
              <span>ဆက်တိုက်ဖတ်ရန်</span>
            </button>
          </div>

          {/* Page Navigation */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => goToPage(currentPage - 1)}
              aria-label="Previous page"
              className="w-9 h-9 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-[#131B2E] dark:text-[#F1F5F9] disabled:opacity-40 flex items-center justify-center hover:bg-[#EFF3FA] dark:hover:bg-[#1B2A4A]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {isEditingPage ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number(pageInputValue);
                  if (Number.isFinite(parsed)) {
                    goToPage(Math.round(parsed));
                  }
                  setIsEditingPage(false);
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="number"
                  autoFocus
                  min={1}
                  max={numPages}
                  value={pageInputValue}
                  onChange={(e) => setPageInputValue(e.target.value)}
                  onBlur={() => setIsEditingPage(false)}
                  className="w-16 h-9 px-2 text-center text-xs font-semibold tabular-nums rounded-lg border border-[#1E3A8A] dark:border-[#60A5FA] bg-white dark:bg-[#131E36] text-[#131B2E] dark:text-[#F1F5F9]"
                />
                <span className="text-xs text-[#525E75] dark:text-[#94A3B8] tabular-nums">
                  / {numPages}
                </span>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPageInputValue(String(currentPage));
                  setIsEditingPage(true);
                }}
                title="စာမျက်နှာနံပါတ် ရိုက်၍သွားရန်"
                className="h-9 px-3 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#131E36] text-xs font-semibold text-[#131B2E] dark:text-[#F1F5F9] tabular-nums whitespace-nowrap hover:bg-[#EFF3FA] dark:hover:bg-[#1B2A4A]"
              >
                {currentPage} / {numPages}
              </button>
            )}

            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => goToPage(currentPage + 1)}
              aria-label="Next page"
              className="w-9 h-9 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-[#131B2E] dark:text-[#F1F5F9] disabled:opacity-40 flex items-center justify-center hover:bg-[#EFF3FA] dark:hover:bg-[#1B2A4A]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Zoom, Fit, Focus & Fullscreen Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleZoomStep(-0.2)}
              aria-label="Zoom out"
              className="w-9 h-9 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-[#131B2E] dark:text-[#F1F5F9] flex items-center justify-center hover:bg-[#EFF3FA] dark:hover:bg-[#1B2A4A]"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="min-w-[46px] text-center text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] tabular-nums">
              {displayedZoomPercent}%
            </span>
            <button
              type="button"
              onClick={() => handleZoomStep(0.2)}
              aria-label="Zoom in"
              className="w-9 h-9 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-[#131B2E] dark:text-[#F1F5F9] flex items-center justify-center hover:bg-[#EFF3FA] dark:hover:bg-[#1B2A4A]"
            >
              <ZoomIn className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                setFitMode((prev) =>
                  prev === 'fit-page' ? 'fit-width' : 'fit-page',
                )
              }
              className={`h-9 px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
                fitMode !== 'custom'
                  ? 'border-[#1E3A8A]/40 dark:border-[#60A5FA]/40 bg-[#EFF3FA] dark:bg-[#131E36] text-[#1E3A8A] dark:text-[#93C5FD]'
                  : 'border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-[#334155] dark:text-[#CBD5E1]'
              }`}
            >
              {fitMode === 'fit-page' ? 'စာမျက်နှာအပြည့်' : 'အကျယ်အပြည့်'}
            </button>

            <button
              type="button"
              onClick={onToggleZenMode}
              title="ဘားများဖျောက်၍ အပြည့်ဖတ်ရန်"
              className="h-9 px-3 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-[#334155] dark:text-[#F1F5F9] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-[#EFF3FA] dark:hover:bg-[#1B2A4A]"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Focus</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleBrowserFullscreen()}
              title="Fullscreen"
              aria-label="Toggle fullscreen"
              className="w-9 h-9 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-[#334155] dark:text-[#F1F5F9] flex items-center justify-center hover:bg-[#EFF3FA] dark:hover:bg-[#1B2A4A]"
            >
              {isNativeFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* PDF Canvas Reading Viewport */}
      <div
        ref={viewportRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="flex-1 min-h-0 overflow-auto relative flex flex-col items-center p-1 sm:p-4"
      >
        {viewMode === 'page' ? (
          <div className="relative my-auto flex items-center justify-center">
            <div className="relative bg-white shadow-xl border border-[#D4DBE8] dark:border-[#1E2C4A] overflow-hidden">
              <canvas ref={singleCanvasRef} className="block" />
              {isRenderingPage && (
                <div className="absolute inset-0 bg-white/40 dark:bg-black/20 flex items-center justify-center pointer-events-none">
                  <Loader2 className="w-6 h-6 animate-spin text-[#1E3A8A]" />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="w-full space-y-3 sm:space-y-4 py-1">
            {scrollPageNumbers.map((pageNum) => (
              <LazyScrollPageCanvas
                key={pageNum}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                targetWidth={scrollModeWidth}
                isNearViewport={Math.abs(pageNum - currentPage) <= 3}
                onVisible={handleScrollPageVisible}
              />
            ))}
          </div>
        )}

        {/* Desktop Floating Quick Prev/Next Edge Buttons in Single-Page Focus/Zen Mode */}
        {viewMode === 'page' && numPages > 1 && (
          <>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => goToPage(currentPage - 1)}
              aria-label="Previous page"
              className="hidden lg:flex fixed left-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/90 dark:bg-[#0D1526]/90 border border-[#D4DBE8] dark:border-[#263759] text-[#131B2E] dark:text-[#F1F5F9] shadow-md items-center justify-center hover:bg-white dark:hover:bg-[#131E36] disabled:opacity-0 transition-opacity"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => goToPage(currentPage + 1)}
              aria-label="Next page"
              className="hidden lg:flex fixed right-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/90 dark:bg-[#0D1526]/90 border border-[#D4DBE8] dark:border-[#263759] text-[#131B2E] dark:text-[#F1F5F9] shadow-md items-center justify-center hover:bg-white dark:hover:bg-[#131E36] disabled:opacity-0 transition-opacity"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {/* Floating Minimal Control Bar when Zen Mode is Active */}
      {isZenMode && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0D1526]/90 dark:bg-[#131E36]/95 border border-white/15 text-white shadow-xl backdrop-blur-md">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => goToPage(currentPage - 1)}
            aria-label="Previous page"
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center disabled:opacity-35 hover:bg-white/10"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2 text-xs font-semibold tabular-nums whitespace-nowrap">
            {currentPage} / {numPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= numPages}
            onClick={() => goToPage(currentPage + 1)}
            aria-label="Next page"
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center disabled:opacity-35 hover:bg-white/10"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="w-px h-5 bg-white/20 mx-0.5" />
          <button
            type="button"
            onClick={onToggleZenMode}
            className="min-h-[40px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-white/10 whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>ဘားပြန်ဖော်ရန်</span>
          </button>
        </div>
      )}

      {/* Mobile Thumb-Zone Bottom Control Bar (compact, >= 44px touch targets) */}
      {!isZenMode && (
        <div className="sm:hidden flex items-center justify-between gap-1 px-2 py-1 bg-white dark:bg-[#0D1526] border-t border-[#E2E6EE] dark:border-[#1E2C4A] shrink-0">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => goToPage(currentPage - 1)}
              aria-label="Previous page"
              className="min-w-[44px] min-h-[44px] rounded-lg text-[#131B2E] dark:text-[#F1F5F9] disabled:opacity-35 flex items-center justify-center active:bg-[#EFF3FA] dark:active:bg-[#131E36]"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPageInputValue(String(currentPage));
                setIsEditingPage((prev) => !prev);
              }}
              className="min-h-[44px] px-2.5 rounded-lg text-xs font-bold text-[#131B2E] dark:text-[#F1F5F9] tabular-nums whitespace-nowrap"
            >
              {currentPage} / {numPages}
            </button>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => goToPage(currentPage + 1)}
              aria-label="Next page"
              className="min-w-[44px] min-h-[44px] rounded-lg text-[#131B2E] dark:text-[#F1F5F9] disabled:opacity-35 flex items-center justify-center active:bg-[#EFF3FA] dark:active:bg-[#131E36]"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => handleZoomStep(-0.2)}
              aria-label="Zoom out"
              className="min-w-[44px] min-h-[44px] rounded-lg text-[#334155] dark:text-[#CBD5E1] flex items-center justify-center active:bg-[#EFF3FA] dark:active:bg-[#131E36]"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleZoomStep(0.2)}
              aria-label="Zoom in"
              className="min-w-[44px] min-h-[44px] rounded-lg text-[#334155] dark:text-[#CBD5E1] flex items-center justify-center active:bg-[#EFF3FA] dark:active:bg-[#131E36]"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                setViewMode((prev) => (prev === 'page' ? 'scroll' : 'page'))
              }
              aria-label="Switch page or scroll mode"
              title={viewMode === 'page' ? 'ဆက်တိုက်ဖတ်ရန်' : 'တစ်မျက်နှာချင်း'}
              className="min-w-[44px] min-h-[44px] rounded-lg text-[#1E3A8A] dark:text-[#93C5FD] flex items-center justify-center active:bg-[#EFF3FA] dark:active:bg-[#131E36]"
            >
              {viewMode === 'page' ? (
                <ScrollText className="w-4 h-4" />
              ) : (
                <Columns2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleZenMode}
              aria-label="Full screen reading mode"
              className="min-w-[44px] min-h-[44px] rounded-lg text-[#1E3A8A] dark:text-[#93C5FD] flex items-center justify-center active:bg-[#EFF3FA] dark:active:bg-[#131E36]"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Page Jump Popover */}
      {isEditingPage && !isZenMode && (
        <div className="sm:hidden fixed inset-x-4 bottom-16 z-40 p-3 rounded-xl bg-white dark:bg-[#0D1526] border border-[#D4DBE8] dark:border-[#263759] shadow-xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = Number(pageInputValue);
              if (Number.isFinite(parsed)) {
                goToPage(Math.round(parsed));
              }
              setIsEditingPage(false);
            }}
            className="flex items-center gap-2"
          >
            <label className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap">
              စာမျက်နှာ:
            </label>
            <input
              type="number"
              autoFocus
              min={1}
              max={numPages}
              value={pageInputValue}
              onChange={(e) => setPageInputValue(e.target.value)}
              className="flex-1 min-h-[44px] px-3 text-sm font-semibold tabular-nums rounded-lg border border-[#1E3A8A] dark:border-[#60A5FA] bg-[#F8FAFC] dark:bg-[#131E36] text-[#131B2E] dark:text-[#F1F5F9]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] text-white text-xs font-semibold"
            >
              သွားမည်
            </button>
            <button
              type="button"
              onClick={() => setIsEditingPage(false)}
              className="min-h-[44px] px-3 rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-xs font-semibold text-[#525E75] dark:text-[#94A3B8]"
            >
              ပိတ်
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
