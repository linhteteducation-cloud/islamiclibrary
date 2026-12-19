import {useEffect, useMemo, useRef, useState} from 'react';
import {User} from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  FolderSync,
  HardDrive,
  Headphones,
  KeyRound,
  Link2,
  Loader2,
  Music,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  BAYAN_CATEGORIES,
  DEFAULT_TERABOX_SETTINGS,
} from '../data/libraryData';
import {
  createBayanRecord,
  deleteBayanRecord,
  saveTeraboxSettings,
  subscribeTeraboxSettings,
  updateBayanRecord,
} from '../lib/firestoreService';
import {getScriptFontClass} from '../lib/scriptFonts';
import {
  clearTeraboxNdusCookie,
  getTeraboxStatus,
  inferBayanMetadataFromFileName,
  isAllowedTeraboxShareUrl,
  normalizeBayanKey,
  parseTeraboxShareInput,
  saveTeraboxNdusCookie,
  ScannedTeraboxAudioItem,
  scanTeraboxAudioFolder,
  TeraboxStatusResponse,
} from '../lib/teraboxIntegration';
import {BayanItem, BayanSourceType, TeraboxSettings} from '../types/library';

interface TeraboxBayansAdminTabProps {
  user: User;
  bayans: BayanItem[];
  onNotice: (type: 'success' | 'error', text: string) => void;
}

interface DraftSyncedTrack extends ScannedTeraboxAudioItem {
  selected: boolean;
  alreadySynced: boolean;
  title: string;
  speaker: string;
  categoryMy: string;
}

export function TeraboxBayansAdminTab({
  user,
  bayans,
  onNotice,
}: TeraboxBayansAdminTabProps) {
  const [tbSettings, setTbSettings] = useState<TeraboxSettings>(
    DEFAULT_TERABOX_SETTINGS,
  );
  const [tbStatus, setTbStatus] = useState<TeraboxStatusResponse | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);

  // Saved TeraBox Storage Settings draft
  const [folderShareUrl, setFolderShareUrl] = useState('');
  const [folderName, setFolderName] = useState(
    DEFAULT_TERABOX_SETTINGS.folderName,
  );
  const [defaultSpeaker, setDefaultSpeaker] = useState(
    DEFAULT_TERABOX_SETTINGS.defaultSpeaker,
  );
  const [defaultCategoryMy, setDefaultCategoryMy] = useState(
    DEFAULT_TERABOX_SETTINGS.defaultCategoryMy,
  );
  const [autoPublish, setAutoPublish] = useState(true);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Server-only TeraBox ndus cookie form
  const [ndusInput, setNdusInput] = useState('');
  const [isSavingNdus, setIsSavingNdus] = useState(false);
  const [confirmClearNdus, setConfirmClearNdus] = useState(false);

  // Scan state
  const [scanMode, setScanMode] = useState<'share' | 'account'>('share');
  const [scanShareUrl, setScanShareUrl] = useState('');
  const [scanPasscode, setScanPasscode] = useState('');
  const [scanDirPath, setScanDirPath] = useState('/Bayans');
  const [isScanning, setIsScanning] = useState(false);
  const [scannedTracks, setScannedTracks] = useState<DraftSyncedTrack[]>([]);
  const [scannedSourceUrl, setScannedSourceUrl] = useState('');
  const [isSyncingTracks, setIsSyncingTracks] = useState(false);

  // Manual Bayan create/edit form
  const [editingBayanId, setEditingBayanId] = useState<string | null>(null);
  const [sourceType, setSourceType] = useState<BayanSourceType>('terabox');
  const [bayanTitle, setBayanTitle] = useState('');
  const [bayanSpeaker, setBayanSpeaker] = useState('');
  const [bayanCategory, setBayanCategory] = useState(BAYAN_CATEGORIES[0]);
  const [bayanDuration, setBayanDuration] = useState('');
  const [bayanFileSize, setBayanFileSize] = useState('');
  const [bayanDescription, setBayanDescription] = useState('');
  const [bayanTeraboxShareUrl, setBayanTeraboxShareUrl] = useState('');
  const [bayanTeraboxFsId, setBayanTeraboxFsId] = useState('');
  const [bayanTeraboxPath, setBayanTeraboxPath] = useState('');
  const [bayanAudioUrl, setBayanAudioUrl] = useState('');
  const [bayanPublished, setBayanPublished] = useState(true);
  const [bayanSortOrder, setBayanSortOrder] = useState(0);
  const [isSavingBayan, setIsSavingBayan] = useState(false);

  // Delete confirmation modal
  const [pendingDelete, setPendingDelete] = useState<BayanItem | null>(null);
  const [isDeletingBayan, setIsDeletingBayan] = useState(false);

  const hydratedSettingsRef = useRef(false);

  useEffect(() => {
    const unsub = subscribeTeraboxSettings((next) => {
      setTbSettings(next);
      if (!hydratedSettingsRef.current) {
        setFolderShareUrl(next.folderShareUrl);
        setScanShareUrl(next.folderShareUrl);
        setFolderName(next.folderName);
        setDefaultSpeaker(next.defaultSpeaker);
        setDefaultCategoryMy(next.defaultCategoryMy);
        setAutoPublish(next.autoPublish);
        hydratedSettingsRef.current = true;
      }
    });
    return unsub;
  }, []);

  const refreshTeraboxStatus = async () => {
    setIsLoadingStatus(true);
    try {
      const status = await getTeraboxStatus(user);
      setTbStatus(status);
    } catch (err) {
      onNotice(
        'error',
        err instanceof Error
          ? err.message
          : 'TeraBox session status စစ်ဆေး၍ မရပါ။',
      );
    } finally {
      setIsLoadingStatus(false);
    }
  };

  useEffect(() => {
    void refreshTeraboxStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.uid]);

  const existingFsIdSet = useMemo(
    () => new Set(bayans.map((b) => b.teraboxFsId).filter(Boolean)),
    [bayans],
  );
  const existingTitleKeySet = useMemo(
    () => new Set(bayans.map((b) => normalizeBayanKey(b.title)).filter(Boolean)),
    [bayans],
  );

  const handleSaveTeraboxStorageSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedFolder = parseTeraboxShareInput(folderShareUrl);
    const cleanUrl = parsedFolder.shareUrl;
    if (cleanUrl && !isAllowedTeraboxShareUrl(cleanUrl)) {
      onNotice(
        'error',
        'မှန်ကန်သော TeraBox Share Link URL (https://terabox.com/s/... သို့မဟုတ် 1024terabox.com/s/...) ထည့်သွင်းပါ။',
      );
      return;
    }
    setIsSavingSettings(true);
    try {
      await saveTeraboxSettings(user.uid, {
        ...tbSettings,
        folderShareUrl: cleanUrl,
        folderName: folderName.trim() || DEFAULT_TERABOX_SETTINGS.folderName,
        defaultSpeaker:
          defaultSpeaker.trim() || DEFAULT_TERABOX_SETTINGS.defaultSpeaker,
        defaultCategoryMy:
          defaultCategoryMy.trim() ||
          DEFAULT_TERABOX_SETTINGS.defaultCategoryMy,
        autoPublish,
      });
      setFolderShareUrl(cleanUrl);
      if (cleanUrl && !scanShareUrl.trim()) {
        setScanShareUrl(cleanUrl);
      }
      onNotice('success', 'TeraBox Drive Storage ဆက်တင်များကို သိမ်းဆည်းပြီးပါပြီ။');
    } catch (err) {
      onNotice(
        'error',
        err instanceof Error ? err.message : 'ဆက်တင် သိမ်းဆည်းမှု မအောင်မြင်ပါ။',
      );
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSaveNdus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ndusInput.trim()) {
      onNotice('error', 'TeraBox `ndus` cookie တန်ဖိုး ထည့်သွင်းပါ။');
      return;
    }
    setIsSavingNdus(true);
    try {
      const nextStatus = await saveTeraboxNdusCookie(user, ndusInput.trim());
      setTbStatus(nextStatus);
      setNdusInput('');
      onNotice(
        'success',
        'TeraBox Session Cookie (ndus) ကို Server တွင် လုံခြုံစွာ သိမ်းဆည်းပြီးပါပြီ။',
      );
    } catch (err) {
      onNotice(
        'error',
        err instanceof Error
          ? err.message
          : 'TeraBox Cookie သိမ်းဆည်းမှု မအောင်မြင်ပါ။',
      );
    } finally {
      setIsSavingNdus(false);
    }
  };

  const handleClearNdus = async () => {
    setIsSavingNdus(true);
    try {
      const nextStatus = await clearTeraboxNdusCookie(user);
      setTbStatus(nextStatus);
      setConfirmClearNdus(false);
      onNotice('success', 'Server တွင် သိမ်းထားသော TeraBox Cookie ကို ဖယ်ရှားပြီးပါပြီ။');
    } catch (err) {
      onNotice(
        'error',
        err instanceof Error
          ? err.message
          : 'TeraBox Cookie ဖယ်ရှားမှု မအောင်မြင်ပါ။',
      );
    } finally {
      setIsSavingNdus(false);
    }
  };

  const handleScanTerabox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scanMode === 'share') {
      const parsedScan = parseTeraboxShareInput(
        scanShareUrl.trim() || folderShareUrl.trim(),
        scanPasscode,
      );
      const urlToScan = parsedScan.shareUrl;
      if (!isAllowedTeraboxShareUrl(urlToScan)) {
        onNotice(
          'error',
          'မှန်ကန်သော TeraBox Share Link (ဥပမာ - https://1024terabox.com/s/...) ထည့်သွင်းပါ။',
        );
        return;
      }
      setScanShareUrl(urlToScan);
      if (parsedScan.passcode && !scanPasscode.trim()) {
        setScanPasscode(parsedScan.passcode);
      }
      setIsScanning(true);
      try {
        const res = await scanTeraboxAudioFolder(user, {
          mode: 'share',
          shareUrl: urlToScan,
          passcode: parsedScan.passcode || undefined,
        });
        setScannedSourceUrl(urlToScan);
        const mapped: DraftSyncedTrack[] = res.items.map((item) => {
          const inferred = inferBayanMetadataFromFileName(
            item.fileName,
            defaultSpeaker,
            defaultCategoryMy,
          );
          const alreadySynced =
            existingFsIdSet.has(item.fsId) ||
            existingTitleKeySet.has(normalizeBayanKey(inferred.title));
          return {
            ...item,
            selected: !alreadySynced,
            alreadySynced,
            title: inferred.title,
            speaker: inferred.speaker,
            categoryMy: inferred.categoryMy,
          };
        });
        setScannedTracks(mapped);
        onNotice(
          'success',
          `TeraBox မှ MP3/Audio ဖိုင် (${mapped.length}) ဖိုင် ရှာဖွေတွေ့ရှိပါသည်။`,
        );
      } catch (err) {
        onNotice(
          'error',
          err instanceof Error
            ? err.message
            : 'TeraBox Share Link မှ ဖိုင်စာရင်း ဆွဲယူ၍ မရပါ။',
        );
      } finally {
        setIsScanning(false);
      }
      return;
    }

    setIsScanning(true);
    try {
      const res = await scanTeraboxAudioFolder(user, {
        mode: 'account',
        dirPath: scanDirPath.trim() || '/',
      });
      setScannedSourceUrl('');
      const mapped: DraftSyncedTrack[] = res.items.map((item) => {
        const inferred = inferBayanMetadataFromFileName(
          item.fileName,
          defaultSpeaker,
          defaultCategoryMy,
        );
        const alreadySynced =
          existingFsIdSet.has(item.fsId) ||
          existingTitleKeySet.has(normalizeBayanKey(inferred.title));
        return {
          ...item,
          selected: !alreadySynced,
          alreadySynced,
          title: inferred.title,
          speaker: inferred.speaker,
          categoryMy: inferred.categoryMy,
        };
      });
      setScannedTracks(mapped);
      onNotice(
        'success',
        `TeraBox Account Folder (${res.dirPath}) မှ Audio (${mapped.length}) ဖိုင် တွေ့ရှိပါသည်။`,
      );
    } catch (err) {
      onNotice(
        'error',
        err instanceof Error
          ? err.message
          : 'TeraBox Account Folder Scan မအောင်မြင်ပါ။',
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleSyncSelectedTracks = async () => {
    const selected = scannedTracks.filter((t) => t.selected);
    if (selected.length === 0) {
      onNotice('error', 'Website သို့ Sync တင်ရန် အနည်းဆုံး ၁ ဖိုင် ရွေးချယ်ပါ။');
      return;
    }
    setIsSyncingTracks(true);
    let syncedCount = 0;
    try {
      let nextOrder = bayans.length;
      for (const track of selected) {
        await createBayanRecord(user.uid, {
          title: track.title.trim() || track.fileName,
          speaker: track.speaker.trim() || defaultSpeaker,
          categoryMy: track.categoryMy.trim() || defaultCategoryMy,
          duration: '',
          fileSize: track.sizeLabel,
          description: '',
          sourceType: 'terabox',
          teraboxShareUrl: scannedSourceUrl,
          teraboxFsId: track.fsId,
          teraboxPath: track.path,
          audioUrl: '',
          published: autoPublish,
          sortOrder: nextOrder,
        });
        nextOrder += 1;
        syncedCount += 1;
      }

      const syncDateLabel = new Date().toLocaleString('en-GB', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      await saveTeraboxSettings(user.uid, {
        ...tbSettings,
        folderShareUrl: folderShareUrl.trim() || scannedSourceUrl,
        folderName: folderName.trim() || tbSettings.folderName,
        defaultSpeaker: defaultSpeaker.trim() || tbSettings.defaultSpeaker,
        defaultCategoryMy:
          defaultCategoryMy.trim() || tbSettings.defaultCategoryMy,
        autoPublish,
        lastSyncedCount: syncedCount,
        lastSyncAtLabel: syncDateLabel,
      });

      setScannedTracks((prev) =>
        prev.map((t) =>
          t.selected ? {...t, selected: false, alreadySynced: true} : t,
        ),
      );
      onNotice(
        'success',
        `TeraBox မှ MP3 ဗယာန် (${syncedCount}) ဖိုင်ကို Website သို့ Sync တင်ပြီးပါပြီ။`,
      );
    } catch (err) {
      onNotice(
        'error',
        err instanceof Error
          ? err.message
          : `Sync တင်ရာတွင် အမှားဖြစ်ပွားပါသည် (${syncedCount} ဖိုင် ပြီးစီး)။`,
      );
    } finally {
      setIsSyncingTracks(false);
    }
  };

  const resetManualForm = () => {
    setEditingBayanId(null);
    setSourceType('terabox');
    setBayanTitle('');
    setBayanSpeaker(defaultSpeaker);
    setBayanCategory(defaultCategoryMy || BAYAN_CATEGORIES[0]);
    setBayanDuration('');
    setBayanFileSize('');
    setBayanDescription('');
    setBayanTeraboxShareUrl(folderShareUrl);
    setBayanTeraboxFsId('');
    setBayanTeraboxPath('');
    setBayanAudioUrl('');
    setBayanPublished(true);
    setBayanSortOrder(bayans.length);
  };

  const startEditingBayan = (b: BayanItem) => {
    setEditingBayanId(b.id);
    setSourceType(b.sourceType);
    setBayanTitle(b.title);
    setBayanSpeaker(b.speaker);
    setBayanCategory(b.categoryMy);
    setBayanDuration(b.duration);
    setBayanFileSize(b.fileSize);
    setBayanDescription(b.description);
    setBayanTeraboxShareUrl(b.teraboxShareUrl);
    setBayanTeraboxFsId(b.teraboxFsId);
    setBayanTeraboxPath(b.teraboxPath);
    setBayanAudioUrl(b.audioUrl);
    setBayanPublished(b.published);
    setBayanSortOrder(b.sortOrder);
  };

  const handleSaveManualBayan = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingBayan(true);
    try {
      const payload = {
        title: bayanTitle.trim(),
        speaker: bayanSpeaker.trim() || defaultSpeaker,
        categoryMy: bayanCategory.trim() || BAYAN_CATEGORIES[0],
        duration: bayanDuration.trim(),
        fileSize: bayanFileSize.trim(),
        description: bayanDescription.trim(),
        sourceType,
        teraboxShareUrl:
          sourceType === 'terabox'
            ? parseTeraboxShareInput(bayanTeraboxShareUrl).shareUrl
            : '',
        teraboxFsId:
          sourceType === 'terabox'
            ? bayanTeraboxFsId.replace(/[^0-9]/g, '')
            : '',
        teraboxPath: sourceType === 'terabox' ? bayanTeraboxPath.trim() : '',
        audioUrl: sourceType === 'direct' ? bayanAudioUrl.trim() : '',
        published: bayanPublished,
        sortOrder: bayanSortOrder,
      };

      if (editingBayanId) {
        await updateBayanRecord(editingBayanId, payload);
        onNotice('success', `"${payload.title}" ဗယာန်ကို ပြင်ဆင်ပြီးပါပြီ။`);
      } else {
        await createBayanRecord(user.uid, payload);
        onNotice('success', `"${payload.title}" ဗယာန်အသစ်ကို ထည့်သွင်းပြီးပါပြီ။`);
      }
      resetManualForm();
    } catch (err) {
      onNotice(
        'error',
        err instanceof Error ? err.message : 'ဗယာန် သိမ်းဆည်းမှု မအောင်မြင်ပါ။',
      );
    } finally {
      setIsSavingBayan(false);
    }
  };

  const handleTogglePublished = async (b: BayanItem) => {
    try {
      await updateBayanRecord(b.id, {published: !b.published});
      onNotice(
        'success',
        !b.published
          ? `"${b.title}" ကို အများမြင် ဖွင့်လိုက်ပါပြီ။`
          : `"${b.title}" ကို Draft အဖြစ် ယာယီပိတ်လိုက်ပါပြီ။`,
      );
    } catch (err) {
      onNotice(
        'error',
        err instanceof Error ? err.message : 'အခြေအနေ ပြောင်းလဲ၍ မရပါ။',
      );
    }
  };

  const confirmDeleteBayan = async () => {
    if (!pendingDelete) return;
    setIsDeletingBayan(true);
    try {
      await deleteBayanRecord(pendingDelete.id);
      if (editingBayanId === pendingDelete.id) {
        resetManualForm();
      }
      onNotice('success', `"${pendingDelete.title}" ကို ဖျက်လိုက်ပါပြီ။`);
      setPendingDelete(null);
    } catch (err) {
      onNotice(
        'error',
        err instanceof Error ? err.message : 'ဗယာန် ဖျက်သိမ်းမှု မအောင်မြင်ပါ။',
      );
    } finally {
      setIsDeletingBayan(false);
    }
  };

  const selectedScanCount = scannedTracks.filter((t) => t.selected).length;

  return (
    <div className="space-y-7">
      {/* Row 1: TeraBox Drive Storage Settings & Session Cookie */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Default TeraBox Storage Folder Config */}
        <form
          onSubmit={handleSaveTeraboxStorageSettings}
          className="lg:col-span-7 bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF1EE] dark:border-[#1E2C4A] pb-3.5">
            <div className="flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-[#1E3A8A] dark:text-[#60A5FA]" />
              <div>
                <h2 className="text-base font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                  TeraBox Drive Data Storage ဆက်တင်
                </h2>
                <p className="text-xs text-[#525E75] dark:text-[#94A3B8]">
                  MP3 ဗယာန်များ သိုလှောင်ထားသည့် TeraBox Shared Folder Link ကို ချိတ်ဆက်သိမ်းဆည်းပါ။
                </p>
              </div>
            </div>
            {tbSettings.lastSyncAtLabel && (
              <span className="text-xs text-[#146B3A] dark:text-[#6EE7B7] font-medium tabular-nums">
                နောက်ဆုံး Sync: {tbSettings.lastSyncAtLabel} ({tbSettings.lastSyncedCount})
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                TeraBox Shared Folder URL
              </label>
              <input
                type="url"
                value={folderShareUrl}
                onChange={(e) => setFolderShareUrl(e.target.value)}
                placeholder="https://1024terabox.com/s/1..."
                className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                Storage Folder အမည်
              </label>
              <input
                type="text"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="Myanmar Muslim Library Bayans"
                className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                Default ဟောကြားသူ (ဆရာ)
              </label>
              <input
                type="text"
                value={defaultSpeaker}
                onChange={(e) => setDefaultSpeaker(e.target.value)}
                placeholder="အစ္စလာမ့်ဓမ္မကထိက"
                className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                Default ဗယာန်ကဏ္ဍ
              </label>
              <select
                value={defaultCategoryMy}
                onChange={(e) => setDefaultCategoryMy(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
              >
                {BAYAN_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center pt-4">
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[#131B2E] dark:text-[#E2E8F0] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPublish}
                  onChange={(e) => setAutoPublish(e.target.checked)}
                  className="w-4 h-4 accent-[#1E3A8A]"
                />
                <span>Sync တင်ပြီးသည်နှင့် အများမြင် ချက်ချင်းလွှင့်မည်</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={isSavingSettings}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] hover:bg-[#172D6B] dark:hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              {isSavingSettings ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>TeraBox Storage ဆက်တင် သိမ်းဆည်းရန်</span>
            </button>
          </div>
        </form>

        {/* Server-Side TeraBox NDUS Session Cookie Card */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#EDF1EE] dark:border-[#1E2C4A] pb-3.5">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#146B3A] dark:text-[#6EE7B7]" />
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                  TeraBox Account Session (ndus)
                </h3>
                <p className="text-xs text-[#525E75] dark:text-[#94A3B8]">
                  Server ဘက်တွင်သာ လုံခြုံစွာ သိမ်းဆည်းပါသည်။
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refreshTeraboxStatus()}
              disabled={isLoadingStatus}
              aria-label="TeraBox status ပြန်စစ်ရန်"
              className="w-9 h-9 rounded-lg border border-[#D4DBE8] dark:border-[#263759] inline-flex items-center justify-center text-[#525E75] dark:text-[#94A3B8] hover:text-[#1E3A8A]"
            >
              <RefreshCw
                className={`w-4 h-4 ${isLoadingStatus ? 'animate-spin' : ''}`}
              />
            </button>
          </div>

          <div className="rounded-lg bg-[#F8FAFC] dark:bg-[#091020] border border-[#E2E6EE] dark:border-[#1E2C4A] p-3.5 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#525E75] dark:text-[#94A3B8]">
                လက်ရှိအခြေအနေ:
              </span>
              {tbStatus?.ndusConfigured ? (
                <span className="inline-flex items-center gap-1 font-semibold text-[#146B3A] dark:text-[#6EE7B7]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    ချိတ်ဆက်ပြီး ({tbStatus.maskedNdus})
                  </span>
                </span>
              ) : (
                <span className="text-amber-700 dark:text-amber-300 font-semibold">
                  မထည့်သွင်းရသေးပါ (Public Share Link ဖြင့် သုံးနိုင်သည်)
                </span>
              )}
            </div>
            <p className="text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              TeraBox ကိုယ်ပိုင် Account Folder များကို တိုက်ရိုက် Scan လုပ်ရန်နှင့် MP3 Streaming မပြတ်တောက်စေရန် Browser DevTools &gt; Cookies မှ <code className="font-mono">ndus</code> တန်ဖိုး (သို့မဟုတ် Env <code className="font-mono">TERABOX_NDUS</code>) ကို ထည့်သွင်းနိုင်ပါသည်။
            </p>
          </div>

          <form onSubmit={handleSaveNdus} className="space-y-2.5">
            <input
              type="password"
              value={ndusInput}
              onChange={(e) => setNdusInput(e.target.value)}
              placeholder="ndus=Y... (သို့) Cookie တန်ဖိုး ထည့်ရန်"
              autoComplete="off"
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={isSavingNdus}
                className="min-h-[40px] px-4 py-1.5 rounded-lg bg-[#146B3A] hover:bg-[#0F522D] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                {isSavingNdus ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>Cookie သိမ်းဆည်းရန်</span>
              </button>

              {tbStatus?.ndusSource === 'saved' && !confirmClearNdus && (
                <button
                  type="button"
                  onClick={() => setConfirmClearNdus(true)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800/60 text-red-700 dark:text-red-300 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  Cookie ဖယ်ရှားရန်
                </button>
              )}

              {confirmClearNdus && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isSavingNdus}
                    onClick={() => void handleClearNdus()}
                    className="min-h-[36px] px-3 py-1 rounded-md bg-red-600 text-white text-xs font-semibold"
                  >
                    အတည်ပြု ဖျက်မည်
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearNdus(false)}
                    className="min-h-[36px] px-2.5 py-1 rounded-md border border-[#D4DBE8] dark:border-[#263759] text-xs"
                  >
                    မလုပ်တော့ပါ
                  </button>
                </div>
              )}
            </div>
          </form>
        </div>
      </div>

      {/* Row 2: TeraBox Scan & Batch Sync Panel */}
      <div className="bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDF1EE] dark:border-[#1E2C4A] pb-4">
          <div className="flex items-center gap-2.5">
            <FolderSync className="w-5 h-5 text-[#1E3A8A] dark:text-[#60A5FA]" />
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                TeraBox Drive မှ MP3 ဗယာန်များ Scan &amp; Sync လုပ်ရန်
              </h2>
              <p className="text-xs text-[#525E75] dark:text-[#94A3B8]">
                TeraBox Shared Folder Link သို့မဟုတ် TeraBox Account Folder ထဲရှိ MP3 / M4A / Audio ဖိုင်အားလုံးကို အလိုအလျောက် စစ်ထုတ်တင်သွင်းပေးပါမည်။
              </p>
            </div>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-[#F1F5F9] dark:bg-[#131E36] border border-[#E2E6EE] dark:border-[#1E2C4A]">
            <button
              type="button"
              onClick={() => setScanMode('share')}
              className={`min-h-[36px] px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                scanMode === 'share'
                  ? 'bg-white dark:bg-[#2563EB] text-[#1E3A8A] dark:text-white shadow-xs'
                  : 'text-[#525E75] dark:text-[#94A3B8]'
              }`}
            >
              TeraBox Share Link (/s/...)
            </button>
            <button
              type="button"
              onClick={() => setScanMode('account')}
              className={`min-h-[36px] px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                scanMode === 'account'
                  ? 'bg-white dark:bg-[#2563EB] text-[#1E3A8A] dark:text-white shadow-xs'
                  : 'text-[#525E75] dark:text-[#94A3B8]'
              }`}
            >
              Account Folder Path
            </button>
          </div>
        </div>

        <form onSubmit={handleScanTerabox} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {scanMode === 'share' ? (
            <>
              <div className="md:col-span-7">
                <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                  TeraBox Share URL (Folder သို့မဟုတ် MP3 File Link)
                </label>
                <input
                  type="url"
                  value={scanShareUrl}
                  onChange={(e) => setScanShareUrl(e.target.value)}
                  placeholder="https://1024terabox.com/s/1..."
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                  Passcode (ရှိပါက)
                </label>
                <input
                  type="text"
                  value={scanPasscode}
                  onChange={(e) => setScanPasscode(e.target.value)}
                  placeholder="Optional"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
                />
              </div>
            </>
          ) : (
            <div className="md:col-span-9">
              <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                TeraBox Account Folder Path (ndus cookie လိုအပ်ပါသည်)
              </label>
              <input
                type="text"
                value={scanDirPath}
                onChange={(e) => setScanDirPath(e.target.value)}
                placeholder="/Bayans"
                className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
              />
            </div>
          )}

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={isScanning}
              className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] hover:bg-[#172D6B] dark:hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {isScanning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderSync className="w-4 h-4" />
              )}
              <span>MP3 များ Scan လုပ်ရန်</span>
            </button>
          </div>
        </form>

        {scannedTracks.length > 0 && (
          <div className="space-y-4 pt-2 border-t border-[#EDF1EE] dark:border-[#1E2C4A]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[#131B2E] dark:text-[#F1F5F9] tabular-nums">
                  တွေ့ရှိဖိုင်: {scannedTracks.length} ဖိုင် · ရွေးချယ်ထားသည်: {selectedScanCount}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setScannedTracks((prev) =>
                      prev.map((t) => ({...t, selected: !t.alreadySynced})),
                    )
                  }
                  className="px-2.5 py-1 rounded-md border border-[#D4DBE8] dark:border-[#263759] hover:bg-[#F8FAFC] dark:hover:bg-[#131E36] font-medium"
                >
                  အသစ်များအားလုံး ရွေးရန်
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setScannedTracks((prev) =>
                      prev.map((t) => ({...t, selected: false})),
                    )
                  }
                  className="px-2.5 py-1 rounded-md border border-[#D4DBE8] dark:border-[#263759] hover:bg-[#F8FAFC] dark:hover:bg-[#131E36] font-medium"
                >
                  ရွေးချယ်မှု ရှင်းရန်
                </button>
              </div>

              <button
                type="button"
                disabled={isSyncingTracks || selectedScanCount === 0}
                onClick={() => void handleSyncSelectedTracks()}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#146B3A] hover:bg-[#0F522D] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                {isSyncingTracks ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>
                  ရွေးချယ်ထားသော ({selectedScanCount}) ဖိုင် Website သို့ Sync တင်ရန်
                </span>
              </button>
            </div>

            <div className="max-h-[420px] overflow-y-auto divide-y divide-[#EDF1EE] dark:divide-[#1E2C4A] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl">
              {scannedTracks.map((track, idx) => (
                <div
                  key={track.fsId}
                  className={`p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center ${
                    track.alreadySynced
                      ? 'bg-[#F8FAFC]/70 dark:bg-[#091020]/60 opacity-80'
                      : 'bg-white dark:bg-[#0D1526]'
                  }`}
                >
                  <div className="lg:col-span-5 flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={track.selected}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setScannedTracks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? {...item, selected: checked} : item,
                          ),
                        );
                      }}
                      className="mt-1 w-4 h-4 accent-[#1E3A8A] shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <input
                        type="text"
                        value={track.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          setScannedTracks((prev) =>
                            prev.map((item, i) =>
                              i === idx ? {...item, title: val} : item,
                            ),
                          );
                        }}
                        aria-label="ဗယာန်ခေါင်းစဉ်"
                        className="w-full px-2.5 py-1.5 rounded-md border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-xs font-semibold text-[#131B2E] dark:text-[#F1F5F9]"
                      />
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate tabular-nums">
                        {track.fileName} · {track.sizeLabel}
                        {track.alreadySynced && (
                          <span className="ml-2 font-semibold text-[#146B3A] dark:text-[#6EE7B7]">
                            (Website တွင် ရှိပြီး)
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="lg:col-span-4">
                    <input
                      type="text"
                      value={track.speaker}
                      onChange={(e) => {
                        const val = e.target.value;
                        setScannedTracks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? {...item, speaker: val} : item,
                          ),
                        );
                      }}
                      placeholder="ဟောကြားသူ"
                      aria-label="ဟောကြားသူ"
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-xs text-[#131B2E] dark:text-[#F1F5F9]"
                    />
                  </div>

                  <div className="lg:col-span-3">
                    <select
                      value={track.categoryMy}
                      onChange={(e) => {
                        const val = e.target.value;
                        setScannedTracks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? {...item, categoryMy: val} : item,
                          ),
                        );
                      }}
                      aria-label="ကဏ္ဍ"
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-xs text-[#131B2E] dark:text-[#F1F5F9]"
                    >
                      {BAYAN_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Row 3: Manual Bayan Upload/Edit Form + Existing Bayans List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Manual Upload / Edit Form */}
        <form
          onSubmit={handleSaveManualBayan}
          className="lg:col-span-5 bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#EDF1EE] dark:border-[#1E2C4A] pb-3.5">
            <div className="flex items-center gap-2">
              <Music className="w-5 h-5 text-[#1E3A8A] dark:text-[#60A5FA]" />
              <h3 className="text-base font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                {editingBayanId
                  ? 'ဗယာန် MP3 ပြင်ဆင်ရန်'
                  : 'ဗယာန် MP3 တစ်ပုဒ်ချင်း ထည့်သွင်းရန်'}
              </h3>
            </div>
            {editingBayanId && (
              <button
                type="button"
                onClick={resetManualForm}
                className="text-xs font-semibold text-[#525E75] hover:text-[#1E3A8A]"
              >
                အသစ်ထည့်မည်
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#F1F5F9] dark:bg-[#131E36]">
            <button
              type="button"
              onClick={() => setSourceType('terabox')}
              className={`min-h-[36px] rounded-md text-xs font-semibold transition-colors ${
                sourceType === 'terabox'
                  ? 'bg-white dark:bg-[#2563EB] text-[#1E3A8A] dark:text-white shadow-xs'
                  : 'text-[#525E75] dark:text-[#94A3B8]'
              }`}
            >
              TeraBox Drive Source
            </button>
            <button
              type="button"
              onClick={() => setSourceType('direct')}
              className={`min-h-[36px] rounded-md text-xs font-semibold transition-colors ${
                sourceType === 'direct'
                  ? 'bg-white dark:bg-[#2563EB] text-[#1E3A8A] dark:text-white shadow-xs'
                  : 'text-[#525E75] dark:text-[#94A3B8]'
              }`}
            >
              Direct HTTPS MP3 URL
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                ဗယာန်ခေါင်းစဉ် *
              </label>
              <input
                type="text"
                required
                value={bayanTitle}
                onChange={(e) => setBayanTitle(e.target.value)}
                placeholder="ဥပမာ - စိတ်နှလုံးသန့်စင်ရေး ဗယာန်"
                className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                  ဟောကြားသူ (ဆရာ) *
                </label>
                <input
                  type="text"
                  required
                  value={bayanSpeaker}
                  onChange={(e) => setBayanSpeaker(e.target.value)}
                  placeholder="မော်လာနာ ..."
                  className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                  ကဏ္ဍ *
                </label>
                <select
                  value={bayanCategory}
                  onChange={(e) => setBayanCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
                >
                  {BAYAN_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {sourceType === 'terabox' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                    TeraBox Share URL
                  </label>
                  <input
                    type="url"
                    value={bayanTeraboxShareUrl}
                    onChange={(e) => setBayanTeraboxShareUrl(e.target.value)}
                    placeholder="https://1024terabox.com/s/1..."
                    className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                      TeraBox File ID (fs_id)
                    </label>
                    <input
                      type="text"
                      value={bayanTeraboxFsId}
                      onChange={(e) => setBayanTeraboxFsId(e.target.value)}
                      placeholder="1234567890123"
                      className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm font-mono text-[#131B2E] dark:text-[#F1F5F9]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                      TeraBox Path (Optional)
                    </label>
                    <input
                      type="text"
                      value={bayanTeraboxPath}
                      onChange={(e) => setBayanTeraboxPath(e.target.value)}
                      placeholder="/Bayans/track01.mp3"
                      className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                  MP3 Audio URL (https://...) *
                </label>
                <div className="relative">
                  <Link2 className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    required
                    value={bayanAudioUrl}
                    onChange={(e) => setBayanAudioUrl(e.target.value)}
                    placeholder="https://archive.org/download/.../bayan.mp3"
                    className="w-full min-h-[42px] pl-9 pr-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                  ကြာချိန်
                </label>
                <input
                  type="text"
                  value={bayanDuration}
                  onChange={(e) => setBayanDuration(e.target.value)}
                  placeholder="45:20"
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-xs text-[#131B2E] dark:text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                  ဖိုင်ဆိုဒ်
                </label>
                <input
                  type="text"
                  value={bayanFileSize}
                  onChange={(e) => setBayanFileSize(e.target.value)}
                  placeholder="24 MB"
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-xs text-[#131B2E] dark:text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                  အစဉ်လိုက် (Order)
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={bayanSortOrder}
                  onChange={(e) => setBayanSortOrder(Number(e.target.value) || 0)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-xs text-[#131B2E] dark:text-[#F1F5F9] tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#131B2E] dark:text-[#CBD5E1] mb-1">
                အကျဉ်းချုပ် ဖော်ပြချက်
              </label>
              <textarea
                rows={2}
                value={bayanDescription}
                onChange={(e) => setBayanDescription(e.target.value)}
                placeholder="တရားတော် အကြောင်းအရာ အကျဉ်း..."
                className="w-full px-3.5 py-2 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9]"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#131B2E] dark:text-[#E2E8F0] cursor-pointer">
              <input
                type="checkbox"
                checked={bayanPublished}
                onChange={(e) => setBayanPublished(e.target.checked)}
                className="w-4 h-4 accent-[#1E3A8A]"
              />
              <span>Website ပေါ်တွင် အများမြင် ဖွင့်ထားမည် (Published)</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={isSavingBayan}
            className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] hover:bg-[#172D6B] dark:hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            {isSavingBayan ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>
              {editingBayanId ? 'ပြင်ဆင်ချက် သိမ်းဆည်းရန်' : 'MP3 ဗယာန် ထည့်သွင်းရန်'}
            </span>
          </button>
        </form>

        {/* Existing Bayans List */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#EDF1EE] dark:border-[#1E2C4A] pb-3.5">
            <div className="flex items-center gap-2">
              <Headphones className="w-5 h-5 text-[#146B3A] dark:text-[#6EE7B7]" />
              <h3 className="text-base font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                Website ပေါ်ရှိ MP3 ဗယာန်များ ({bayans.length})
              </h3>
            </div>
          </div>

          {bayans.length === 0 ? (
            <div className="py-10 text-center space-y-2 text-sm text-[#525E75] dark:text-[#94A3B8]">
              <Music className="w-8 h-8 mx-auto opacity-60" />
              <p>MP3 ဗယာန်များ မရှိသေးပါ။ TeraBox မှ Scan လုပ်၍ တင်နိုင်ပါသည်။</p>
            </div>
          ) : (
            <div className="divide-y divide-[#EDF1EE] dark:divide-[#1E2C4A] max-h-[580px] overflow-y-auto">
              {bayans.map((b) => (
                <div
                  key={b.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#B85338] dark:text-[#F0947A]">
                        {b.categoryMy}
                      </span>
                      <span className="text-[#64748B] dark:text-[#94A3B8]">
                        · {b.sourceType === 'terabox' ? 'TeraBox Drive' : 'Direct MP3'}
                      </span>
                      {b.fileSize && (
                        <span className="text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                          · {b.fileSize}
                        </span>
                      )}
                      {!b.published && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-semibold">
                          Draft
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-sm font-bold text-[#131B2E] dark:text-[#F1F5F9] truncate ${getScriptFontClass(
                        b.title,
                      )}`}
                    >
                      {b.title}
                    </p>
                    <p className="text-xs text-[#525E75] dark:text-[#94A3B8] truncate">
                      {b.speaker}
                      {b.teraboxFsId ? ` · fs_id: ${b.teraboxFsId}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleTogglePublished(b)}
                      title={b.published ? 'Draft သို့ ပြောင်းရန်' : 'အများမြင် ဖွင့်ရန်'}
                      className="min-h-[36px] min-w-[36px] px-2.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-xs font-medium inline-flex items-center justify-center gap-1 hover:bg-[#F8FAFC] dark:hover:bg-[#131E36]"
                    >
                      {b.published ? (
                        <Eye className="w-3.5 h-3.5 text-[#146B3A] dark:text-[#6EE7B7]" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-[#64748B]" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => startEditingBayan(b)}
                      aria-label={`${b.title} ပြင်ဆင်ရန်`}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-[#1E3A8A] dark:text-[#93C5FD] inline-flex items-center justify-center hover:bg-[#EFF3FA] dark:hover:bg-[#131E36]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setPendingDelete(b)}
                      aria-label={`${b.title} ဖျက်ရန်`}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 inline-flex items-center justify-center hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                  ဗယာန် MP3 ဖျက်သိမ်းမှု အတည်ပြုရန်
                </h3>
                <p className="text-sm text-[#525E75] dark:text-[#94A3B8] leading-relaxed">
                  &ldquo;{pendingDelete.title}&rdquo; ကို Website စာရင်းမှ ဖျက်သိမ်းမည်လား? (TeraBox Drive ထဲမှ မူရင်းဖိုင်ကို မဖျက်ပါ)။
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeletingBayan}
                onClick={() => setPendingDelete(null)}
                className="min-h-[40px] px-4 rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]"
              >
                မဖျက်တော့ပါ
              </button>
              <button
                type="button"
                disabled={isDeletingBayan}
                onClick={() => void confirmDeleteBayan()}
                className="min-h-[40px] px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {isDeletingBayan ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>အတည်ပြု ဖျက်မည်</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
