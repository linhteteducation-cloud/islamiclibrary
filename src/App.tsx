import {useEffect, useMemo, useState} from 'react';
import {User} from 'firebase/auth';
import {AdminPanelView} from './components/AdminPanelView';
import {ArticlesView} from './components/ArticlesView';
import {BayansView} from './components/BayansView';
import {BookReaderModal} from './components/BookReaderModal';
import {BookSearchChatbot} from './components/BookSearchChatbot';
import {CategoryManagerModal} from './components/CategoryManagerModal';
import {DownloadToast} from './components/DownloadToast';
import {DuasView} from './components/DuasView';
import {FatwaAdminView} from './components/FatwaAdminView';
import {FatwaView} from './components/FatwaView';
import {Footer} from './components/Footer';
import {HomeView} from './components/HomeView';
import {
  AboutView,
  ContactView,
  PublishingView,
} from './components/InstitutionalViews';
import {LibraryView} from './components/LibraryView';
import {Navbar} from './components/Navbar';
import {OfflineIndicator} from './components/OfflineIndicator';
import {VideosView} from './components/VideosView';
import {
  CATEGORIES,
  DEFAULT_FATWA_CATEGORIES,
  DEFAULT_SITE_SETTINGS,
  mergeCategories,
} from './data/libraryData';
import {useTheme} from './hooks/useTheme';
import {
  checkIsAdminUser,
  initFirebaseAuth,
  signInAdminWithGoogleDrive,
  signInWithGoogleBasic,
  signOutAdmin,
  subscribeFirestoreQuotaExceeded,
  testFirestoreConnection,
} from './lib/firebase';
import {
  deleteCategoryRecord,
  saveCategoryRecord,
  saveSiteSettings,
  subscribeArticles,
  subscribeBayans,
  subscribeBooks,
  subscribeCategories,
  subscribeDuas,
  subscribeDuaSlides,
  subscribeFatwaCategories,
  subscribeFatwaQuestions,
  subscribePublishedFatwas,
  subscribeSiteSettings,
  subscribeVideos,
  updateBookRecord,
} from './lib/firestoreService';
import {
  ArticleItem,
  BayanItem,
  BookCategoryId,
  BookItem,
  CategoryIconName,
  CategoryId,
  CategoryItem,
  DuaItem,
  DuaSlideItem,
  FatwaCategoryItem,
  FatwaQuestionItem,
  PageRoute,
  PublishedFatwaItem,
  SiteSettings,
  VideoItem,
} from './types/library';

const BOOKMARKS_STORAGE_KEY = 'mil_bookmarks_v2';
const DEFAULT_SEO_ORIGIN = 'https://myanmarmuslimlibrary.org';
const VALID_ROUTES: PageRoute[] = [
  'home',
  'library',
  'duas',
  'fatwa',
  'fatwa-admin',
  'videos',
  'bayans',
  'articles',
  'about',
  'publishing',
  'contact',
  'admin',
];

function parseInitialRouteFromUrl(): {
  page: PageRoute;
  category: CategoryId;
  bookId: string | null;
} {
  try {
    const pathname = window.location.pathname
      .replace(/^\/+|\/+$/g, '')
      .toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const paramPage = (params.get('page') || '').toLowerCase();
    const paramCategory = params.get('category') || '';
    const paramBookId = params.get('book');

    let page: PageRoute = 'home';
    if (VALID_ROUTES.includes(pathname as PageRoute)) {
      page = pathname as PageRoute;
    } else if (VALID_ROUTES.includes(paramPage as PageRoute)) {
      page = paramPage as PageRoute;
    } else if (paramCategory || paramBookId) {
      page = 'library';
    }

    const normalizedParamCat = paramCategory.trim().toLowerCase();
    const category: CategoryId =
      normalizedParamCat && /^[a-z0-9-]+$/.test(normalizedParamCat)
        ? (normalizedParamCat as CategoryId)
        : 'all';

    return {
      page,
      category,
      bookId: paramBookId ? paramBookId.trim() : null,
    };
  } catch {
    return {page: 'home', category: 'all', bookId: null};
  }
}

function buildUrlForState(
  page: PageRoute,
  category: CategoryId,
  bookId?: string | null,
): string {
  const path = page === 'home' ? '/' : `/${page}`;
  const params = new URLSearchParams();
  if (page === 'library' && category !== 'all') {
    params.set('category', category);
  }
  if (bookId) {
    params.set('book', bookId);
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

function upsertHeadMeta(
  selector: string,
  attrName: 'name' | 'property',
  attrValue: string,
  content: string,
): void {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export default function App() {
  useTheme();
  const initialUrlState = parseInitialRouteFromUrl();
  const [currentPage, setCurrentPage] = useState<PageRoute>(initialUrlState.page);
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>(
    initialUrlState.category,
  );
  const [requestedBookId, setRequestedBookId] = useState<string | null>(
    initialUrlState.bookId,
  );
  const [activeBook, setActiveBook] = useState<BookItem | null>(null);

  // Firebase Auth + Google Drive in-memory OAuth state
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [driveToken, setDriveToken] = useState<string | null>(null);

  // Live Firestore collections (zero demo data)
  const [books, setBooks] = useState<BookItem[]>([]);
  const [duas, setDuas] = useState<DuaItem[]>([]);
  const [duaSlides, setDuaSlides] = useState<DuaSlideItem[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [bayans, setBayans] = useState<BayanItem[]>([]);
  const [articles, setArticles] = useState<ArticleItem[]>([]);
  const [customCategoryDocs, setCustomCategoryDocs] = useState<CategoryItem[]>(
    [],
  );
  const [fatwaCategoryDocs, setFatwaCategoryDocs] = useState<
    FatwaCategoryItem[]
  >([]);
  const [fatwaQuestions, setFatwaQuestions] = useState<FatwaQuestionItem[]>([]);
  const [publishedFatwas, setPublishedFatwas] = useState<PublishedFatwaItem[]>(
    [],
  );
  const [adminInitialTab, setAdminInitialTab] = useState<string | null>(null);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [bookChatOpen, setBookChatOpen] = useState(false);
  const [firestoreQuotaExceeded, setFirestoreQuotaExceeded] = useState(false);
  const [quotaBannerDismissed, setQuotaBannerDismissed] = useState(false);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(
    DEFAULT_SITE_SETTINGS,
  );

  const mergedCategories = useMemo(
    () => mergeCategories(customCategoryDocs),
    [customCategoryDocs],
  );
  const activeFatwaCategories = useMemo(
    () =>
      fatwaCategoryDocs.length > 0
        ? fatwaCategoryDocs
        : DEFAULT_FATWA_CATEGORIES,
    [fatwaCategoryDocs],
  );
  const pendingFatwaCount = useMemo(
    () => fatwaQuestions.filter((q) => q.status === 'pending').length,
    [fatwaQuestions],
  );

  const [bookmarks, setBookmarks] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
    } catch {
      // Ignore storage quota errors
    }
  }, [bookmarks]);

  useEffect(() => {
    const unsubQuota = subscribeFirestoreQuotaExceeded(
      setFirestoreQuotaExceeded,
    );
    void testFirestoreConnection();

    const unsubAuth = initFirebaseAuth(async (firebaseUser, token) => {
      setUser(firebaseUser);
      setDriveToken(token);
      if (firebaseUser) {
        try {
          const adminStatus = await checkIsAdminUser(firebaseUser);
          setIsAdmin(adminStatus);
        } catch {
          setIsAdmin(false);
        }
      } else {
        setIsAdmin(false);
      }
      setAuthLoading(false);
    });

    return () => {
      unsubQuota();
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (firestoreQuotaExceeded) return;
    const unsubSettings = subscribeSiteSettings(setSiteSettings);
    const unsubCategories = subscribeCategories(setCustomCategoryDocs);

    return () => {
      unsubSettings();
      unsubCategories();
    };
  }, [firestoreQuotaExceeded]);

  useEffect(() => {
    if (firestoreQuotaExceeded) return;
    if (currentPage !== 'duas' && currentPage !== 'admin') return;
    return subscribeDuas(setDuas);
  }, [currentPage, firestoreQuotaExceeded]);

  useEffect(() => {
    if (firestoreQuotaExceeded) return;
    if (currentPage !== 'videos' && currentPage !== 'admin') return;
    return subscribeVideos(setVideos);
  }, [currentPage, firestoreQuotaExceeded]);

  useEffect(() => {
    if (authLoading || firestoreQuotaExceeded) return;
    if (currentPage !== 'bayans' && currentPage !== 'admin') return;
    return subscribeBayans(isAdmin, setBayans);
  }, [authLoading, currentPage, isAdmin, firestoreQuotaExceeded]);

  useEffect(() => {
    if (firestoreQuotaExceeded) return;
    if (currentPage !== 'articles' && currentPage !== 'admin') return;
    return subscribeArticles(setArticles);
  }, [currentPage, firestoreQuotaExceeded]);

  useEffect(() => {
    if (firestoreQuotaExceeded) return;
    if (
      currentPage !== 'fatwa' &&
      currentPage !== 'fatwa-admin' &&
      currentPage !== 'admin'
    ) {
      return;
    }
    return subscribeFatwaCategories(setFatwaCategoryDocs);
  }, [currentPage, firestoreQuotaExceeded]);

  useEffect(() => {
    if (firestoreQuotaExceeded) return;
    if (currentPage !== 'fatwa' && currentPage !== 'admin') return;
    return subscribePublishedFatwas(setPublishedFatwas);
  }, [currentPage, firestoreQuotaExceeded]);

  useEffect(() => {
    if (authLoading || firestoreQuotaExceeded) return;
    const unsubBooks = subscribeBooks(isAdmin, setBooks);
    const unsubDuaSlides = subscribeDuaSlides(isAdmin, setDuaSlides);
    if (!isAdmin) {
      setFatwaQuestions([]);
      return () => {
        unsubBooks();
        unsubDuaSlides();
      };
    }
    const unsubFatwaQuestions = subscribeFatwaQuestions(setFatwaQuestions);
    return () => {
      unsubBooks();
      unsubDuaSlides();
      unsubFatwaQuestions();
    };
  }, [authLoading, isAdmin, firestoreQuotaExceeded]);

  const publishedBooks = books.filter((b) => b.published);
  const publishedBayans = useMemo(
    () => bayans.filter((b) => b.published),
    [bayans],
  );
  const publishedDuaSlides = useMemo(
    () => duaSlides.filter((s) => s.published),
    [duaSlides],
  );
  const syncedActiveBook = activeBook
    ? (isAdmin ? books : publishedBooks).find((b) => b.id === activeBook.id) ??
      null
    : null;

  // Open deep-linked book (?book=<id>) once publishedBooks load
  useEffect(() => {
    if (!requestedBookId || publishedBooks.length === 0) return;
    const match = publishedBooks.find((b) => b.id === requestedBookId);
    if (match) {
      setActiveBook(match);
      setRequestedBookId(null);
    }
  }, [requestedBookId, publishedBooks]);

  // Sync browser Back/Forward navigation
  useEffect(() => {
    const onPopState = () => {
      const next = parseInitialRouteFromUrl();
      setCurrentPage(next.page);
      setSelectedCategory(next.category);
      if (next.bookId) {
        const match = publishedBooks.find((b) => b.id === next.bookId);
        if (match) {
          setActiveBook(match);
          setRequestedBookId(null);
        } else {
          setRequestedBookId(next.bookId);
        }
      } else {
        setActiveBook(null);
        setRequestedBookId(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [publishedBooks]);

  // Dynamic per-view / per-category / per-book SEO title, description, canonical & OpenGraph tags
  useEffect(() => {
    const host = window.location.hostname;
    const seoOrigin =
      host === 'localhost' || host === '127.0.0.1'
        ? DEFAULT_SEO_ORIGIN
        : window.location.origin;

    const relativeUrl = buildUrlForState(
      currentPage,
      selectedCategory,
      syncedActiveBook?.id || null,
    );
    const canonicalUrl = `${seoOrigin}${relativeUrl}`;

    let title = 'Myanmar Muslim Library – မြန်မာ အစ္စလာမ် စာအုပ်စာပေများ';
    let description =
      'မြန်မာ အစ္စလာမ် စာအုပ် PDF များ (ကုရ်အာန်၊ ဟဒီးစ်၊ ဖိကဟ်၊ ဒိုအာ) အခမဲ့ ဖတ်ရှုဒေါင်းလုဒ်ရယူနိုင်သော Myanmar Muslim Library – Free Burmese Islamic Books & Research PDFs.';

    if (syncedActiveBook) {
      title = `${syncedActiveBook.title} | Myanmar Muslim Library`;
      description = syncedActiveBook.summary
        ? `${syncedActiveBook.summary.slice(0, 145)} — Free Burmese Islamic PDF Book at Myanmar Muslim Library.`
        : `${syncedActiveBook.title} (${syncedActiveBook.categoryLabel}) - Free Burmese Islamic PDF Book to read & download at Myanmar Muslim Library.`;
    } else if (currentPage === 'library') {
      const cat =
        mergedCategories.find((c) => c.id === selectedCategory) ||
        CATEGORIES.find((c) => c.id === selectedCategory);
      if (cat) {
        title = `${cat.nameMy} (${cat.nameEn}) | Myanmar Muslim Library`;
        description = `${cat.descriptionMy} — ${cat.nameEn} Burmese Islamic PDF books at Myanmar Muslim Library.`;
      } else {
        title = 'စာကြည့်တိုက် (Digital Library) | Myanmar Muslim Library';
        description =
          'Browse and download free Burmese Islamic PDF books across Quran, Hadith, Fiqh, Aqeedah, History, and Children sections.';
      }
    } else if (currentPage === 'duas') {
      title = 'ဒိုအာနှင့် အအ်မာလ်များ (Duas) | Myanmar Muslim Library';
      description =
        'နေ့စဉ်ဖတ်ရှုရန် ဒိုအာများ၊ ကုရ်အာန်လာ ဒိုအာများနှင့် အဓိပ္ပာယ်များ — Daily Islamic Duas in Arabic and Burmese.';
    } else if (currentPage === 'fatwa') {
      title = 'ဖသ်ဝါ မေးမြန်းရန် (Ask Fatwa) | Myanmar Muslim Library';
      description =
        'အစ္စလာမ်သာသနာ့ ရှရီအသ်ဆိုင်ရာ မေးခွန်းများ မေးမြန်းရန်နှင့် ဖြေကြားပြီး ဖသ်ဝါများ ဖတ်ရှုရန် — Burmese Islamic Fatwa Q&A.';
    } else if (currentPage === 'fatwa-admin') {
      title = 'ဖသ်ဝါ ဖြေကြားရန် (Admin) | Myanmar Muslim Library';
    } else if (currentPage === 'videos') {
      title = 'ဗီဒီယိုတရားတော်များ (Videos) | Myanmar Muslim Library';
      description =
        'အစ္စလာမ့်တရားတော်များ၊ ဆွေးနွေးပွဲများနှင့် ပညာပေး ဗီဒီယိုများ — Burmese Islamic Video Lectures.';
    } else if (currentPage === 'bayans') {
      title = 'ဗယာန် MP3 တရားတော်များ (MP3 Bayans) | Myanmar Muslim Library';
      description =
        'မြန်မာ အစ္စလာမ့်ဗယာန် MP3 တရားတော်များကို အွန်လိုင်းမှ တိုက်ရိုက်နားဆင်နိုင်သလို ဒေါင်းလုဒ်ရယူနိုင်ပါသည်။';
    } else if (currentPage === 'articles') {
      title = 'သတင်းဆောင်းပါးများ (Articles) | Myanmar Muslim Library';
      description =
        'အစ္စလာမ့်စာပေ ဆောင်းပါးများနှင့် သုတေသနစာတမ်းများ — Burmese Islamic Articles & Essays.';
    } else if (currentPage === 'about') {
      title = 'ကျွန်ုပ်တို့အကြောင်း (About) | Myanmar Muslim Library';
    } else if (currentPage === 'publishing') {
      title = 'စာပေဖြန့်ချိရေး (Publishing) | Myanmar Muslim Library';
    } else if (currentPage === 'contact') {
      title = 'ဆက်သွယ်ရန် (Contact) | Myanmar Muslim Library';
    } else if (currentPage === 'admin') {
      title = 'Admin Panel | Myanmar Muslim Library';
    }

    document.title = title;
    upsertHeadMeta(
      'meta[name="description"]',
      'name',
      'description',
      description,
    );
    upsertHeadMeta(
      'meta[name="robots"]',
      'name',
      'robots',
      currentPage === 'admin' || currentPage === 'fatwa-admin'
        ? 'noindex, nofollow'
        : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    );
    upsertHeadMeta('meta[property="og:title"]', 'property', 'og:title', title);
    upsertHeadMeta(
      'meta[property="og:description"]',
      'property',
      'og:description',
      description,
    );
    upsertHeadMeta(
      'meta[property="og:url"]',
      'property',
      'og:url',
      canonicalUrl,
    );
    upsertHeadMeta(
      'meta[name="twitter:title"]',
      'name',
      'twitter:title',
      title,
    );
    upsertHeadMeta(
      'meta[name="twitter:description"]',
      'name',
      'twitter:description',
      description,
    );

    let canonicalEl =
      document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonicalUrl);
  }, [currentPage, selectedCategory, syncedActiveBook, mergedCategories]);

  useEffect(() => {
    if (
      currentPage !== 'home' &&
      currentPage !== 'admin' &&
      siteSettings.hiddenSections.includes(currentPage)
    ) {
      setCurrentPage('home');
    }
  }, [currentPage, siteSettings.hiddenSections]);

  useEffect(() => {
    if (
      selectedCategory !== 'all' &&
      siteSettings.hiddenCategories.includes(selectedCategory)
    ) {
      setSelectedCategory('all');
    }
  }, [selectedCategory, siteSettings.hiddenCategories]);

  const handleSignInGoogle = async () => {
    const res = await signInWithGoogleBasic();
    setUser(res.user);
    const adminStatus = await checkIsAdminUser(res.user);
    setIsAdmin(adminStatus);
  };

  const handleConnectGoogleDrive = async () => {
    const res = await signInAdminWithGoogleDrive();
    setUser(res.user);
    setDriveToken(res.accessToken);
    const adminStatus = await checkIsAdminUser(res.user);
    setIsAdmin(adminStatus);
  };

  const handleSignOut = async () => {
    await signOutAdmin();
    setUser(null);
    setDriveToken(null);
    setIsAdmin(false);
  };

  const syncHistoryUrl = (
    page: PageRoute,
    category: CategoryId,
    bookId?: string | null,
  ) => {
    try {
      const targetUrl = buildUrlForState(page, category, bookId);
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (targetUrl !== currentUrl) {
        window.history.pushState(null, '', targetUrl);
      }
    } catch {
      // Ignore history API restrictions
    }
  };

  const handleNavigate = (page: PageRoute) => {
    const nextCategory =
      page === 'library' && selectedCategory === 'videos'
        ? 'all'
        : selectedCategory;
    setCurrentPage(page);
    if (nextCategory !== selectedCategory) {
      setSelectedCategory(nextCategory);
    }
    setActiveBook(null);
    setRequestedBookId(null);
    syncHistoryUrl(page, nextCategory, null);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleSelectCategory = (categoryId: CategoryId) => {
    setSelectedCategory(categoryId);
    setCurrentPage('library');
    setActiveBook(null);
    setRequestedBookId(null);
    syncHistoryUrl('library', categoryId, null);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleOpenBook = (book: BookItem) => {
    setActiveBook(book);
    setRequestedBookId(null);
    syncHistoryUrl(currentPage, selectedCategory, book.id);
  };

  const handleCloseBook = () => {
    setActiveBook(null);
    setRequestedBookId(null);
    syncHistoryUrl(currentPage, selectedCategory, null);
  };

  const handleToggleBookmark = (bookId: string) => {
    setBookmarks((prev) =>
      prev.includes(bookId)
        ? prev.filter((id) => id !== bookId)
        : [...prev, bookId],
    );
  };

  const handleRenameBook = async (bookId: string, newTitle: string) => {
    if (!isAdmin) {
      throw new Error('Admin အကောင့်ဖြင့် ချိတ်ဆက်ထားမှသာ ပြင်ဆင်နိုင်ပါမည်။');
    }
    const cleanedTitle = newTitle.trim().slice(0, 240);
    if (!cleanedTitle) {
      throw new Error('စာအုပ်အမည် ထည့်သွင်းပါ။');
    }
    await updateBookRecord(bookId, {title: cleanedTitle});
  };

  const handleChangeBookCategory = async (
    bookId: string,
    categoryId: BookCategoryId,
  ) => {
    if (!isAdmin) {
      throw new Error('Admin အကောင့်ဖြင့် ချိတ်ဆက်ထားမှသာ ပြင်ဆင်နိုင်ပါမည်။');
    }
    const cat = mergedCategories.find((c) => c.id === categoryId);
    if (!cat || cat.id === 'videos') {
      throw new Error('မှန်ကန်သော Category ကို ရွေးချယ်ပါ။');
    }
    await updateBookRecord(bookId, {
      categoryId: cat.id as BookCategoryId,
      categoryLabel: cat.nameMy,
    });
  };

  const handleUpdateBookDetails = async (
    bookId: string,
    newTitle: string,
    categoryId: BookCategoryId,
  ) => {
    if (!isAdmin) {
      throw new Error('Admin အကောင့်ဖြင့် ချိတ်ဆက်ထားမှသာ ပြင်ဆင်နိုင်ပါမည်။');
    }
    const cleanedTitle = newTitle.trim().slice(0, 240);
    if (!cleanedTitle) {
      throw new Error('စာအုပ်အမည် ထည့်သွင်းပါ။');
    }
    const cat = mergedCategories.find((c) => c.id === categoryId);
    if (!cat || cat.id === 'videos') {
      throw new Error('မှန်ကန်သော Category ကို ရွေးချယ်ပါ။');
    }
    await updateBookRecord(bookId, {
      title: cleanedTitle,
      categoryId: cat.id as BookCategoryId,
      categoryLabel: cat.nameMy,
    });
  };

  const handleSaveCategory = async (payload: {
    id: string;
    nameMy: string;
    nameEn: string;
    descriptionMy: string;
    iconName: CategoryIconName;
    sortOrder: number;
    isExistingDoc?: boolean;
  }) => {
    if (!isAdmin || !user) {
      throw new Error('Admin အကောင့်ဖြင့် ချိတ်ဆက်ထားမှသာ ပြင်ဆင်နိုင်ပါမည်။');
    }
    await saveCategoryRecord(user.uid, payload);
  };

  const handleDeleteCategory = async (categoryId: string) => {
    if (!isAdmin) {
      throw new Error('Admin အကောင့်ဖြင့် ချိတ်ဆက်ထားမှသာ ဖျက်နိုင်ပါမည်။');
    }
    await deleteCategoryRecord(categoryId);
    if (selectedCategory === categoryId) {
      setSelectedCategory('all');
    }
  };

  const handleToggleCategoryVisibility = async (categoryId: string) => {
    if (!isAdmin || !user) {
      throw new Error('Admin အကောင့်ဖြင့် ချိတ်ဆက်ထားမှသာ ပြင်ဆင်နိုင်ပါမည်။');
    }
    const exists = siteSettings.hiddenCategories.includes(categoryId);
    const nextHidden = exists
      ? siteSettings.hiddenCategories.filter((id) => id !== categoryId)
      : [...siteSettings.hiddenCategories, categoryId];
    await saveSiteSettings(user.uid, {
      ...siteSettings,
      hiddenCategories: nextHidden,
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7FA] dark:bg-[#060B17] text-[#131B2E] dark:text-[#F1F5F9] transition-colors duration-150">
      <Navbar
        currentPage={currentPage}
        onNavigate={handleNavigate}
        siteSettings={siteSettings}
        isAdmin={isAdmin}
        pendingFatwaCount={pendingFatwaCount}
        books={isAdmin ? books : publishedBooks}
        onOpenBook={handleOpenBook}
        onOpenBookChat={() => setBookChatOpen(true)}
      />

      {firestoreQuotaExceeded && !quotaBannerDismissed && (
        <div
          role="alert"
          className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800/80 px-4 py-3 text-sm text-amber-950 dark:text-amber-100"
        >
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="leading-relaxed">
              <strong className="font-semibold">
                Database နေ့စဉ်ဖတ်ရှုမှုကန့်သတ်ချက် (Free Daily Read Quota) ပြည့်သွားပါပြီ။
              </strong>{' '}
              မနက်ဖြန်တွင် အလိုအလျောက် ပြန်လည်စတင်ပါမည် သို့မဟုတ် Firebase Console မှ Database Plan ကို Upgrade ပြုလုပ်နိုင်ပါသည်။
            </p>
            <button
              type="button"
              onClick={() => setQuotaBannerDismissed(true)}
              className="self-start sm:self-center shrink-0 px-3 py-1 rounded-md border border-amber-300 dark:border-amber-700 text-xs font-medium hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors"
            >
              ပိတ်ရန်
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {currentPage === 'home' && (
          <HomeView
            books={publishedBooks}
            categories={mergedCategories}
            duaSlides={publishedDuaSlides}
            siteSettings={siteSettings}
            onNavigate={handleNavigate}
            onSelectCategory={handleSelectCategory}
            onOpenBook={handleOpenBook}
            isAdmin={isAdmin}
            onRenameBook={handleRenameBook}
            onUpdateBookDetails={handleUpdateBookDetails}
            onOpenCategoryManager={() => setCategoryManagerOpen(true)}
            onOpenDuaSlidesAdmin={() => {
              setAdminInitialTab('duaSlides');
              handleNavigate('admin');
            }}
          />
        )}

        {currentPage === 'library' && (
          <LibraryView
            books={publishedBooks}
            categories={mergedCategories}
            siteSettings={siteSettings}
            selectedCategory={selectedCategory}
            onSelectCategory={handleSelectCategory}
            onOpenBook={handleOpenBook}
            onNavigate={handleNavigate}
            bookmarks={bookmarks}
            onToggleBookmark={handleToggleBookmark}
            isAdmin={isAdmin}
            onRenameBook={handleRenameBook}
            onUpdateBookDetails={handleUpdateBookDetails}
            onOpenCategoryManager={() => setCategoryManagerOpen(true)}
            onOpenBookChat={() => setBookChatOpen(true)}
          />
        )}

        {currentPage === 'duas' && <DuasView duas={duas} />}
        {currentPage === 'fatwa' && (
          <FatwaView
            fatwaCategories={activeFatwaCategories}
            publishedFatwas={publishedFatwas}
          />
        )}
        {currentPage === 'fatwa-admin' && (
          <FatwaAdminView
            user={user}
            isAdmin={isAdmin}
            authLoading={authLoading}
            onSignInGoogle={handleSignInGoogle}
            fatwaCategories={activeFatwaCategories}
            fatwaQuestions={fatwaQuestions}
            onNavigate={(page) => {
              if (page === 'admin') {
                setAdminInitialTab('fatwaCategories');
              }
              handleNavigate(page);
            }}
          />
        )}
        {currentPage === 'videos' && <VideosView videos={videos} />}
        {currentPage === 'bayans' && <BayansView bayans={publishedBayans} />}
        {currentPage === 'articles' && <ArticlesView articles={articles} />}
        {currentPage === 'about' && (
          <AboutView
            onNavigate={handleNavigate}
            aboutSettings={siteSettings.aboutPage}
            isAdmin={isAdmin}
            onEditAbout={() => {
              setAdminInitialTab('aboutPage');
              handleNavigate('admin');
            }}
          />
        )}
        {currentPage === 'publishing' && (
          <PublishingView onNavigate={handleNavigate} />
        )}
        {currentPage === 'contact' && <ContactView />}

        {currentPage === 'admin' && (
          <AdminPanelView
            user={user}
            isAdmin={isAdmin}
            authLoading={authLoading}
            driveToken={driveToken}
            onSignInGoogle={handleSignInGoogle}
            onConnectGoogleDrive={handleConnectGoogleDrive}
            onSignOut={handleSignOut}
            books={books}
            categories={mergedCategories}
            onOpenCategoryManager={() => setCategoryManagerOpen(true)}
            duas={duas}
            duaSlides={duaSlides}
            videos={videos}
            bayans={bayans}
            articles={articles}
            siteSettings={siteSettings}
            fatwaCategories={activeFatwaCategories}
            fatwaCategoryDocs={fatwaCategoryDocs}
            pendingFatwaCount={pendingFatwaCount}
            onNavigate={handleNavigate}
            requestedTab={adminInitialTab}
            onClearRequestedTab={() => setAdminInitialTab(null)}
          />
        )}
      </main>

      <Footer onNavigate={handleNavigate} siteSettings={siteSettings} />

      <BookReaderModal
        book={syncedActiveBook}
        onClose={handleCloseBook}
        isBookmarked={
          syncedActiveBook ? bookmarks.includes(syncedActiveBook.id) : false
        }
        onToggleBookmark={handleToggleBookmark}
        isAdmin={isAdmin}
        categories={mergedCategories}
        onRenameBook={handleRenameBook}
        onChangeBookCategory={handleChangeBookCategory}
        onUpdateBookDetails={handleUpdateBookDetails}
      />

      <CategoryManagerModal
        open={categoryManagerOpen && isAdmin}
        onClose={() => setCategoryManagerOpen(false)}
        categories={mergedCategories}
        books={books}
        siteSettings={siteSettings}
        onSaveCategory={handleSaveCategory}
        onDeleteCategory={handleDeleteCategory}
        onToggleCategoryVisibility={handleToggleCategoryVisibility}
      />

      <BookSearchChatbot
        books={isAdmin ? books : publishedBooks}
        open={bookChatOpen}
        onOpenChange={setBookChatOpen}
        onOpenBook={handleOpenBook}
      />

      <OfflineIndicator />
      <DownloadToast />
    </div>
  );
}
