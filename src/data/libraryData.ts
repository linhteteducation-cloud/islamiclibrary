import {
  AboutHighlightIconName,
  AboutPageSettings,
  CategoryIconName,
  CategoryItem,
  FatwaCategoryItem,
  FooterContactLinks,
  SiteSettings,
  TeraboxSettings,
} from '../types/library';

export const COVER_IMAGES = {
  libraryFeature: '/src/assets/images/feature_islamic_library_1795378756930.jpg',
};

export const DEFAULT_HERO_DESCRIPTION =
  'ဤ အခမဲ့ အွန်လိုင်း အစ္စလာမ့်စာကြည့်တိုက်တွင် ကုရ်အာန်ကျမ်းတော်မြတ်နှင့်ကိုယ်တော်မြတ် (ဆွ) ၏ မွန်မြတ်လှသော ဟဒီးစ်တော်များ၊ အစ္စလာမ့်ယုံကြည်ချက်အကီဒဟ်များ၊ သမိုင်းဖတ်စာများ၊ အစ္စလာမ်ရှရီအသ်ဥပဒေများ၊ ဒိုအာနှင့် အအ်မာလ်များ၊ ကိုယ်ကျင့်သီလနှင့်  ကောင်ရာညွန်းကြားခြင်းများဆိုင်ရာ PDF စာအုပ်များနှင့် သုတေသနစာတမ်းများကို စုံလင်စွာ ဖတ်ရှုဒေါင်းလုဒ်ရယူနိုင်ပါသည်။';

export const DEFAULT_CONTACT_LINKS: FooterContactLinks = {
  facebook: 'https://www.facebook.com/junidesolaimani',
  telegram: 'https://t.me/junidesolaimani',
  youtube: '',
  whatsapp: '',
  github: 'https://github.com/junidesolaimani',
  email: 'linhteteducation@gmail.com',
  phone: '',
  website: '',
};

export const DEFAULT_ABOUT_PAGE_SETTINGS: AboutPageSettings = {
  heroTitle: 'ကျွန်ုပ်တို့အကြောင်း',
  heroSubtitle:
    'Myanmar Muslim Library ၏ ရည်မှန်းချက်နှင့် စာပေထိန်းသိမ်းရေး လုပ်ငန်းစဉ်များ',
  badgeText: 'Myanmar Muslim Library',
  missionTitle: 'စစ်မှန်သော အစ္စလာမ့်အသိပညာများကို အခမဲ့ မျှဝေပေးခြင်း',
  missionBody:
    'ဤအွန်လိုင်းစာကြည့်တိုက်သည် မြန်မာမွတ်စလင်မ် ပညာရှင်ကြီးများ၊ စာရေးဆရာများနှင့် ဘာသာပြန်သူများ ပြုစုခဲ့သော ကုရ်အာန်သဖ်စီးရ်၊ အဲဟ်လေဗိုက်သ် (အ.စ) ၏ ဟဒီးစ်တော်များ၊ သမိုင်း၊ ရှရီအသ်ဥပဒေနှင့် လစဉ်ထုတ် စာစောင်များကို Google Drive PDF စနစ်ဖြင့် စနစ်တကျ သိမ်းဆည်းမျှဝေပေးနေသော ဒစ်ဂျစ်တယ်စာကြည့်တိုက် ဖြစ်ပါသည်။',
  imageUrl: COVER_IMAGES.libraryFeature,
  primaryButtonLabel: 'စာကြည့်တိုက်သို့ သွားရန်',
  secondaryButtonLabel: 'စာပေဖြန့်ချိရေး ကြည့်ရန်',
  showActionButtons: true,
  highlights: [
    {
      icon: 'book-open',
      title: 'အခမဲ့ လေ့လာဖတ်ရှုနိုင်မှု',
      description:
        'မည်သည့် PDF စာအုပ်နှင့် စာစောင်ကိုမဆို PC နှင့် ဖုန်းများမှ အချိန်မရွေး ဖတ်ရှုဒေါင်းလုဒ်ရယူနိုင်ပါသည်။',
    },
    {
      icon: 'shield-check',
      title: 'Google Drive သိုလှောင်မှု',
      description:
        'PDF စာအုပ်ဖိုင်များကို Google Drive တွင် လုံခြုံစွာ သိမ်းဆည်းထားသဖြင့် မြန်ဆန်စွာ ဖတ်ရှုနိုင်ပါသည်။',
    },
    {
      icon: 'printer',
      title: 'စနစ်တကျ စီမံခန့်ခွဲမှု',
      description:
        'Admin Panel မှတစ်ဆင့် စာအုပ်များနှင့် ကဏ္ဍများကို အချိန်နှင့်တစ်ပြေးညီ စီမံထိန်းသိမ်းပေးပါသည်။',
    },
  ],
  extraSectionTitle: '',
  extraSectionBody: '',
};

export const ABOUT_HIGHLIGHT_ICON_OPTIONS: {
  id: AboutHighlightIconName;
  label: string;
}[] = [
  {id: 'book-open', label: 'စာအုပ် (Book Open)'},
  {id: 'shield-check', label: 'လုံခြုံရေး / ယုံကြည်စိတ်ချမှု'},
  {id: 'printer', label: 'စီမံခန့်ခွဲမှု / ပုံနှိပ်'},
  {id: 'heart-handshake', label: 'ကူညီမျှဝေမှု / မေတ္တာ'},
  {id: 'globe', label: 'အွန်လိုင်း / ကမ္ဘာတစ်ဝှမ်း'},
  {id: 'sparkles', label: 'အထူးဝန်ဆောင်မှု'},
  {id: 'users', label: 'အဖွဲ့အစည်း / ပညာရှင်များ'},
  {id: 'library', label: 'စာကြည့်တိုက်'},
];

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  hiddenSections: [],
  hiddenCategories: [],
  driveFolderId: '',
  driveFolderName: 'Myanmar Muslim Library PDFs',
  heroDescription: DEFAULT_HERO_DESCRIPTION,
  contactLinks: DEFAULT_CONTACT_LINKS,
  aboutPage: DEFAULT_ABOUT_PAGE_SETTINGS,
};

export const MANAGEABLE_SECTIONS: {id: string; label: string}[] = [
  {id: 'duas', label: 'ဒိုအာများ (Duas)'},
  {id: 'bayans', label: 'ဗယာန် MP3 (Bayans)'},
  {id: 'videos', label: 'ဗီဒီယိုများ (Videos)'},
  {id: 'articles', label: 'သတင်းဆောင်းပါးများ (Articles)'},
  {id: 'about', label: 'ကျွန်ုပ်တို့အကြောင်း (About Us)'},
  {id: 'publishing', label: 'စာပေဖြန့်ချိရေး (Publishing)'},
  {id: 'contact', label: 'ဆက်သွယ်ရန် (Contact)'},
];

export const BAYAN_CATEGORIES: string[] = [
  'ကုရ်အာန်နှင့် သဖ်စီးရ်',
  'ဟဒီးစ်နှင့် စီရဟ်',
  'အကီဒဟ်နှင့် အီမာန်',
  'ဖိကဟ်နှင့် အိဗာဒသ်',
  'ကိုယ်ကျင့်တရားနှင့် အခ်လာက်',
  'မိသားစုနှင့် လူငယ်ရေးရာ',
  'ရမဿွာန်နှင့် အခါသမယများ',
  'အထွေထွေ ဗယာန်တရားတော်',
];

export const DEFAULT_TERABOX_SETTINGS: TeraboxSettings = {
  folderShareUrl: '',
  folderName: 'Myanmar Muslim Library Bayans (MP3)',
  defaultSpeaker: 'အစ္စလာမ့်ဓမ္မကထိက',
  defaultCategoryMy: 'အထွေထွေ ဗယာန်တရားတော်',
  autoPublish: true,
  lastSyncedCount: 0,
  lastSyncAtLabel: '',
};

export const CATEGORIES: CategoryItem[] = [
  {
    id: 'quran-tafsir',
    nameMy: 'ကုရ်အာန်နှင့် သဖ်စီးရ်',
    nameEn: 'Quran & Tafsir',
    descriptionMy: 'ကျမ်းမြတ်ကုရ်အာန် ဘာသာပြန်နှင့် အနက်ဖွင့်ကျမ်းစာအုပ်များ',
    iconName: 'book-open',
  },
  {
    id: 'hadith',
    nameMy: 'ဟဒီးစ်တော်များ',
    nameEn: 'Hadith Collections',
    descriptionMy: 'တမန်တော်မြတ် (ဆွ) နှင့် အဲဟ်လေဗိုက်သ် (အ.စ) ၏ ဩဝါဒတော်များ',
    iconName: 'scroll-text',
  },
  {
    id: 'shariah',
    nameMy: 'ရှရီအသ်တရားဥပဒေ',
    nameEn: 'Shariah & Fiqh',
    descriptionMy: 'နေ့စဉ်ကျင့်သုံးဖွယ်ရာ ဖိကဟ်နှင့် ရှရီအသ်စည်းမျဉ်းများ',
    iconName: 'scale',
  },
  {
    id: 'dua-amal',
    nameMy: 'ဒိုအာနှင့်အအ်မာလ်များ',
    nameEn: 'Duas & A’mal',
    descriptionMy: 'နေ့စဉ်နှင့် လမြတ်များအတွက် ဒိုအာနှင့် ကျင့်စဉ်များ',
    iconName: 'heart-handshake',
  },
  {
    id: 'aqeedah',
    nameMy: 'အကီဒဟ် (ယုံကြည်ချက်)',
    nameEn: 'Aqeedah & Creed',
    descriptionMy: 'အစ္စလာမ့်အခြေခံ ယုံကြည်ချက်နှင့် သောင်ဟီးဒ်သဘောတရားများ',
    iconName: 'star',
  },
  {
    id: 'history',
    nameMy: 'အစ္စလာမ့်သမိုင်း',
    nameEn: 'Islamic History',
    descriptionMy: 'တမန်တော်များ၊ အိမာမ်သခင်များနှင့် မြတ်သောပုဂ္ဂိုလ်ကြီးများ၏ အတ္ထုပ္ပတ္တိ',
    iconName: 'history',
  },
  {
    id: 'ethics',
    nameMy: 'ကိုယ်ကျင့်နီတိ',
    nameEn: 'Ethics & Akhlaq',
    descriptionMy: 'စိတ်နှလုံးသန့်စင်ရေးနှင့် အစ္စလာမ့်ကိုယ်ကျင့်တရားကျမ်းများ',
    iconName: 'heart',
  },
  {
    id: 'children',
    nameMy: 'ရင်သွေးငယ်များ',
    nameEn: 'Children’s Corner',
    descriptionMy: 'ကလေးငယ်များအတွက် ပုံပြင်များနှင့် အခြေခံသင်ခန်းစာများ',
    iconName: 'baby',
  },
  {
    id: 'periodicals',
    nameMy: 'စာစောင်များ',
    nameEn: 'Monthly Periodicals',
    descriptionMy: 'လစဉ်ထုတ် နံရံကပ်စာစောင်များနှင့် အထူးထုတ်မဂ္ဂဇင်းများ',
    iconName: 'newspaper',
  },
  {
    id: 'research',
    nameMy: 'သုတေသနစာတမ်းများ',
    nameEn: 'Research Papers',
    descriptionMy: 'ခေတ်ပြိုင်အစ္စလာမ့်အတွေးအခေါ်နှင့် ပညာရပ်ဆိုင်ရာစာတမ်းများ',
    iconName: 'file-search',
  },
  {
    id: 'azan',
    nameMy: 'အဇာန်အချိန်ပြဇယားများ',
    nameEn: 'Azan Timetables',
    descriptionMy: 'မြန်မာနိုင်ငံ မြို့အသီးသီးအတွက် ဆွလာသ်ဝတ်ပြုချိန်ဇယားများ',
    iconName: 'clock',
  },
  {
    id: 'videos',
    nameMy: 'ဗီဒီယိုများ',
    nameEn: 'Video Lectures',
    descriptionMy: 'တရားတော်များ၊ ဆွေးနွေးပွဲများနှင့် မှတ်တမ်းဗီဒီယိုများ',
    iconName: 'video',
  },
];

export const BUILT_IN_CATEGORY_IDS = new Set<string>(
  CATEGORIES.map((c) => c.id),
);

export const CATEGORY_ICON_OPTIONS: {id: CategoryIconName; label: string}[] = [
  {id: 'book-open', label: 'ကျမ်းစာအုပ်'},
  {id: 'scroll-text', label: 'စာမူ / ဟဒီးစ်'},
  {id: 'scale', label: 'ဥပဒေ / ဖိကဟ်'},
  {id: 'heart-handshake', label: 'ဒိုအာ / မေတ္တာ'},
  {id: 'star', label: 'အကီဒဟ် / ကြယ်'},
  {id: 'history', label: 'သမိုင်း'},
  {id: 'heart', label: 'ကိုယ်ကျင့် / နှလုံးသား'},
  {id: 'baby', label: 'ကလေး / ရင်သွေး'},
  {id: 'newspaper', label: 'စာစောင် / မဂ္ဂဇင်း'},
  {id: 'file-search', label: 'သုတေသန'},
  {id: 'clock', label: 'အချိန်ဇယား'},
  {id: 'video', label: 'ဗီဒီယို'},
  {id: 'folder', label: 'ဖိုင်တွဲ (Folder)'},
  {id: 'layers', label: 'ကဏ္ဍခွဲ (Layers)'},
  {id: 'sparkles', label: 'အထူးကဏ္ဍ (Special)'},
];

export function mergeCategories(
  customDocs: CategoryItem[],
): CategoryItem[] {
  const docMap = new Map<string, CategoryItem>();
  for (const doc of customDocs) {
    if (doc.id && doc.id !== 'all') {
      docMap.set(doc.id, doc);
    }
  }

  const mergedBuiltIns: CategoryItem[] = CATEGORIES.map((base, idx) => {
    const override = docMap.get(base.id);
    if (override) {
      return {
        ...base,
        nameMy: override.nameMy || base.nameMy,
        nameEn: override.nameEn ?? base.nameEn,
        descriptionMy: override.descriptionMy ?? base.descriptionMy,
        iconName: override.iconName || base.iconName,
        sortOrder:
          typeof override.sortOrder === 'number' ? override.sortOrder : idx,
        isCustom: false,
        isOverridden: true,
      };
    }
    return {
      ...base,
      sortOrder: idx,
      isCustom: false,
      isOverridden: false,
    };
  });

  const extraCustomCategories: CategoryItem[] = customDocs
    .filter((doc) => !BUILT_IN_CATEGORY_IDS.has(doc.id))
    .map((doc, idx) => ({
      ...doc,
      sortOrder:
        typeof doc.sortOrder === 'number'
          ? doc.sortOrder
          : CATEGORIES.length + idx,
      isCustom: true,
      isOverridden: false,
    }))
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));

  return [...mergedBuiltIns, ...extraCustomCategories];
}

export function generateCategorySlug(
  nameEn: string,
  existingIds: Set<string>,
): string {
  const base = nameEn
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);

  const candidateBase =
    base && base !== 'all' && base !== 'videos'
      ? base
      : `cat-${Date.now().toString(36)}`;

  let candidate = candidateBase;
  let counter = 2;
  while (existingIds.has(candidate) || candidate === 'all' || candidate === 'videos') {
    candidate = `${candidateBase}-${counter}`.slice(0, 58);
    counter += 1;
  }
  return candidate;
}

export const DEFAULT_FATWA_CATEGORIES: FatwaCategoryItem[] = [
  {
    id: 'ibadah-salat',
    nameMy: 'ဝတ်ပြုကိုးကွယ်မှု (အိဗာဒသ်)',
    nameEn: 'Worship & Prayer (Ibadah)',
    descriptionMy: 'နမာဇ်၊ ရိုဇာ၊ ဇကားသ်၊ ဟဂ်ျနှင့် သဟာရသ်ဆိုင်ရာ မေးခွန်းများ',
    sortOrder: 0,
    isDefaultSeed: true,
  },
  {
    id: 'nikah-family',
    nameMy: 'အိမ်ထောင်ရေးနှင့် မိသားစု',
    nameEn: 'Marriage & Family (Nikah)',
    descriptionMy: 'နိကာဟ်၊ သလာက်၊ မိဘဆွေမျိုးနှင့် မိသားစုဆိုင်ရာ ရှရီအသ်စည်းမျဉ်းများ',
    sortOrder: 1,
    isDefaultSeed: true,
  },
  {
    id: 'muamalat-finance',
    nameMy: 'စီးပွားရေးနှင့် ငွေကြေး',
    nameEn: 'Business & Finance (Muamalat)',
    descriptionMy: 'ဟလာလ်/ဟရာမ် စီးပွားရေး၊ ရောင်းဝယ်ဖောက်ကားမှုနှင့် ငွေကြေးကိစ္စများ',
    sortOrder: 2,
    isDefaultSeed: true,
  },
  {
    id: 'aqeedah-beliefs',
    nameMy: 'ယုံကြည်ချက် (အကီဒဟ်)',
    nameEn: 'Creed & Beliefs (Aqeedah)',
    descriptionMy: 'အီမာန်ယုံကြည်ချက်နှင့် အစ္စလာမ့်အခြေခံသဘောတရားများ',
    sortOrder: 3,
    isDefaultSeed: true,
  },
  {
    id: 'halal-haram-food',
    nameMy: 'အစားအသောက်နှင့် နေ့စဉ်ဘဝ',
    nameEn: 'Halal Food & Daily Life',
    descriptionMy: 'ဟလာလ်/ဟရာမ် အစားအစာ၊ ဝတ်စားဆင်ယင်မှုနှင့် နေ့စဉ်လူမှုရေး',
    sortOrder: 4,
    isDefaultSeed: true,
  },
  {
    id: 'mirath-inheritance',
    nameMy: 'အမွေခွဲဝေမှုနှင့် အထွေထွေ',
    nameEn: 'Inheritance & General Fiqh',
    descriptionMy: 'မီရာစ် (အမွေဆက်ခံခွင့်) နှင့် အထွေထွေ ဖိကဟ်မေးခွန်းများ',
    sortOrder: 5,
    isDefaultSeed: true,
  },
];

export function generateFatwaCategorySlug(
  nameEn: string,
  existingIds: Set<string>,
): string {
  const base = nameEn
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);

  const candidateBase =
    base && base !== 'all' ? base : `fatwa-cat-${Date.now().toString(36)}`;

  let candidate = candidateBase;
  let counter = 2;
  while (existingIds.has(candidate) || candidate === 'all') {
    candidate = `${candidateBase}-${counter}`.slice(0, 58);
    counter += 1;
  }
  return candidate;
}

