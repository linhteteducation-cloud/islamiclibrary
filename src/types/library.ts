export type PageRoute =
  | 'home'
  | 'library'
  | 'duas'
  | 'fatwa'
  | 'fatwa-admin'
  | 'videos'
  | 'bayans'
  | 'articles'
  | 'about'
  | 'publishing'
  | 'contact'
  | 'admin';

export type BuiltInBookCategoryId =
  | 'quran-tafsir'
  | 'hadith'
  | 'shariah'
  | 'dua-amal'
  | 'aqeedah'
  | 'history'
  | 'ethics'
  | 'children'
  | 'periodicals'
  | 'research'
  | 'azan';

export type BookCategoryId = BuiltInBookCategoryId | (string & {});

export type CategoryId = 'all' | 'videos' | BookCategoryId;

export type MaterialType = 'All Types' | 'Book' | 'Periodical' | 'Research' | 'Dua' | 'Timetable';

export type CategoryIconName =
  | 'book-open'
  | 'scroll-text'
  | 'scale'
  | 'heart-handshake'
  | 'star'
  | 'history'
  | 'heart'
  | 'baby'
  | 'newspaper'
  | 'file-search'
  | 'clock'
  | 'video'
  | 'folder'
  | 'sparkles'
  | 'layers';

export interface CategoryItem {
  id: Exclude<CategoryId, 'all'>;
  nameMy: string;
  nameEn: string;
  descriptionMy: string;
  iconName: CategoryIconName;
  sortOrder?: number;
  isCustom?: boolean;
  isOverridden?: boolean;
  createdByUid?: string;
}

export interface BookItem {
  id: string;
  title: string;
  author: string;
  categoryId: BookCategoryId;
  categoryLabel: string;
  type: Exclude<MaterialType, 'All Types'>;
  hijriYear: string;
  pages: number;
  fileSize: string;
  summary: string;
  driveFileId: string;
  driveViewUrl: string;
  driveDownloadUrl: string;
  coverTheme: 'emerald' | 'gold' | 'teal' | 'burgundy' | 'slate';
  downloads: number;
  published: boolean;
  uploadedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DuaItem {
  id: string;
  titleMy: string;
  titleAr: string;
  categoryMy: 'နေ့စဉ်ဒိုအာ' | 'အထူးအအ်မာလ်' | 'မုနာဂျာသ်' | 'ကုရ်အာန်လာဒိုအာ';
  arabic: string;
  transliteration: string;
  meaningMy: string;
  source: string;
  audioUrl?: string;
  createdByUid: string;
}

export interface VideoItem {
  id: string;
  title: string;
  speaker: string;
  categoryMy: string;
  duration: string;
  videoUrl: string;
  description: string;
  createdByUid: string;
}

export interface ArticleItem {
  id: string;
  title: string;
  kicker: string;
  author: string;
  readTime: string;
  excerpt: string;
  body: string;
  createdByUid: string;
  createdAtLabel?: string;
}

export interface FooterContactLinks {
  facebook: string;
  telegram: string;
  youtube: string;
  whatsapp: string;
  github: string;
  email: string;
  phone: string;
  website: string;
}

export type AboutHighlightIconName =
  | 'book-open'
  | 'shield-check'
  | 'printer'
  | 'heart-handshake'
  | 'globe'
  | 'sparkles'
  | 'users'
  | 'library';

export interface AboutHighlightCard {
  icon: AboutHighlightIconName;
  title: string;
  description: string;
}

export interface AboutPageSettings {
  heroTitle: string;
  heroSubtitle: string;
  badgeText: string;
  missionTitle: string;
  missionBody: string;
  imageUrl: string;
  primaryButtonLabel: string;
  secondaryButtonLabel: string;
  showActionButtons: boolean;
  highlights: AboutHighlightCard[];
  extraSectionTitle: string;
  extraSectionBody: string;
}

export interface SiteSettings {
  hiddenSections: string[];
  hiddenCategories: string[];
  driveFolderId: string;
  driveFolderName: string;
  heroDescription: string;
  contactLinks?: FooterContactLinks;
  aboutPage?: AboutPageSettings;
}

export interface ContactMessageItem {
  id: string;
  name: string;
  contact: string;
  subject: string;
  message: string;
  status: 'unread' | 'read';
  createdAtLabel?: string;
}

export interface DriveFileSummary {
  id: string;
  name: string;
  size?: string;
  mimeType: string;
  webViewLink?: string;
  webContentLink?: string;
  modifiedTime?: string;
}

export interface AdminInviteItem {
  id: string; // lowercase email
  email: string;
  roleLabel: string;
  addedByUid: string;
  addedByEmail: string;
  createdAtLabel?: string;
}

export interface TelegramSettings {
  connected: boolean;
  botUsername: string;
  botFirstName: string;
  allowedChatIds: string;
  autoSyncToWebsite: boolean;
  defaultCategoryId: 'auto' | BookCategoryId;
  lastUpdateId: number;
}

export interface FatwaCategoryItem {
  id: string;
  nameMy: string;
  nameEn: string;
  descriptionMy: string;
  sortOrder: number;
  isDefaultSeed?: boolean;
  createdByUid?: string;
}

export type FatwaQuestionStatus = 'pending' | 'answered' | 'archived';

export interface FatwaQuestionItem {
  id: string;
  askerName: string;
  city: string;
  email: string;
  phone: string;
  viber: string;
  categoryId: string;
  categoryLabel: string;
  subject: string;
  question: string;
  status: FatwaQuestionStatus;
  answerText: string;
  muftiName: string;
  isPublishedPublicly: boolean;
  publishedFatwaId: string;
  answeredByUid: string;
  createdAtLabel?: string;
  answeredAtLabel?: string;
}

export interface PublishedFatwaItem {
  id: string;
  categoryId: string;
  categoryLabel: string;
  subject: string;
  question: string;
  answerText: string;
  muftiName: string;
  createdByUid: string;
  answeredAtLabel?: string;
}

export type DuaSlideMimeType =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/gif'
  | 'url';

export interface DuaSlideItem {
  id: string;
  title: string;
  caption: string;
  imageUrl: string;
  mimeType: DuaSlideMimeType;
  sortOrder: number;
  published: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type BayanSourceType = 'terabox' | 'direct';

export interface BayanItem {
  id: string;
  title: string;
  speaker: string;
  categoryMy: string;
  duration: string;
  fileSize: string;
  description: string;
  sourceType: BayanSourceType;
  teraboxShareUrl: string;
  teraboxFsId: string;
  teraboxPath: string;
  audioUrl: string;
  published: boolean;
  sortOrder: number;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeraboxSettings {
  folderShareUrl: string;
  folderName: string;
  defaultSpeaker: string;
  defaultCategoryMy: string;
  autoPublish: boolean;
  lastSyncedCount: number;
  lastSyncAtLabel: string;
}

