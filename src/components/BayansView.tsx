import {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  Download,
  ExternalLink,
  HardDrive,
  Headphones,
  Loader2,
  Music,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {getScriptFontClass} from '../lib/scriptFonts';
import {
  buildBayanDownloadUrl,
  buildBayanPlaybackUrl,
  isAllowedTeraboxShareUrl,
  parseTeraboxShareInput,
} from '../lib/teraboxIntegration';
import {BayanItem} from '../types/library';

interface BayansViewProps {
  bayans: BayanItem[];
}

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs
      .toString()
      .padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function BayansView({bayans}: BayansViewProps) {
  const [selectedCategory, setSelectedCategory] = useState('အားလုံး');
  const [selectedSpeaker, setSelectedSpeaker] = useState('အားလုံး');
  const [searchQuery, setSearchQuery] = useState('');

  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<0.75 | 1 | 1.25 | 1.5>(1);
  const [isMuted, setIsMuted] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [downloadingTrackId, setDownloadingTrackId] = useState<string | null>(
    null,
  );
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeSrcRef = useRef<string>('');

  const categories = useMemo(
    () => [
      'အားလုံး',
      ...Array.from(new Set(bayans.map((b) => b.categoryMy).filter(Boolean))),
    ],
    [bayans],
  );

  const speakers = useMemo(
    () => [
      'အားလုံး',
      ...Array.from(new Set(bayans.map((b) => b.speaker).filter(Boolean))),
    ],
    [bayans],
  );

  const filteredBayans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bayans.filter((item) => {
      if (
        selectedCategory !== 'အားလုံး' &&
        item.categoryMy !== selectedCategory
      ) {
        return false;
      }
      if (selectedSpeaker !== 'အားလုံး' && item.speaker !== selectedSpeaker) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.speaker.toLowerCase().includes(q) ||
        item.categoryMy.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [bayans, selectedCategory, selectedSpeaker, searchQuery]);

  const activeTrack = useMemo(
    () => bayans.find((b) => b.id === activeTrackId) || null,
    [bayans, activeTrackId],
  );

  const activeTrackUrl = useMemo(
    () => (activeTrack ? buildBayanPlaybackUrl(activeTrack) : null),
    [activeTrack],
  );

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = isMuted;
  }, [isMuted]);

  const diagnoseAudioUrlError = async (url: string): Promise<string> => {
    if (!url.startsWith('/api/terabox/')) {
      return 'MP3 အသံဖိုင်ကို ဖွင့်၍ မရနိုင်ပါ။ အသံဖိုင် URL ကို စစ်ဆေးပါ။';
    }
    try {
      const res = await fetch(url, {
        headers: {Range: 'bytes=0-0'},
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('application/json')) {
        const json = (await res.json().catch(() => ({}))) as {error?: string};
        if (json.error) {
          return `${json.error} (HTTP ${res.status})`;
        }
      }
      if (res.status === 404 || ct.includes('text/html')) {
        return 'Server streaming API (/api/terabox/stream) မတွေ့ရှိပါ။ App ကို Refresh သို့မဟုတ် Publish အသစ်ပြန်လုပ်ပေးပါ။';
      }
      if (!res.ok && res.status !== 206) {
        return `TeraBox streaming error (HTTP ${res.status})။ ခဏအကြာ ထပ်မံစမ်းသပ်ပါ။`;
      }
      return 'Browser မှ MP3 အသံဖိုင်ကို တိုက်ရိုက်မဖွင့်နိုင်ပါ။ Download ခလုတ်မှတစ်ဆင့် ရယူနားဆင်နိုင်ပါသည်။';
    } catch {
      return 'ကွန်ရက်ချိတ်ဆက်မှု အခက်အခဲရှိနေပါသည်။ Internet ကို စစ်ဆေးပြီး ထပ်မံစမ်းသပ်ပါ။';
    }
  };

  const playTrack = async (track: BayanItem) => {
    const audioEl = audioRef.current;
    const srcUrl = buildBayanPlaybackUrl(track);
    if (!srcUrl) {
      setAudioError('ဤဗယာန်အတွက် အသံဖိုင်လင့်ခ် မပြည့်စုံသေးပါ။');
      return;
    }

    setDownloadError(null);
    const shouldReloadSrc =
      !audioEl ||
      activeTrackId !== track.id ||
      activeSrcRef.current !== srcUrl ||
      Boolean(audioError) ||
      Boolean(audioEl.error) ||
      audioEl.readyState === 0;

    if (!shouldReloadSrc && audioEl) {
      setAudioError(null);
      if (audioEl.paused) {
        try {
          setIsBuffering(true);
          await audioEl.play();
        } catch (err) {
          const errName =
            err instanceof Error ? err.name : '';
          if (errName === 'AbortError') return;
          setIsPlaying(false);
          setAudioError(await diagnoseAudioUrlError(srcUrl));
        } finally {
          setIsBuffering(false);
        }
      } else {
        audioEl.pause();
      }
      return;
    }

    setAudioError(null);
    setCurrentTime(0);
    setDuration(0);
    setActiveTrackId(track.id);
    activeSrcRef.current = srcUrl;
    setIsBuffering(true);

    if (audioEl) {
      audioEl.pause();
      audioEl.src = srcUrl;
      audioEl.playbackRate = playbackRate;
      audioEl.muted = isMuted;
      try {
        await audioEl.play();
      } catch (err) {
        const errName = err instanceof Error ? err.name : '';
        if (errName === 'AbortError') return;
        setIsPlaying(false);
        if (errName === 'NotAllowedError') {
          setAudioError(
            'Browser မှ အသံအလိုအလျောက်ဖွင့်ခြင်းကို ပိတ်ထားပါသည်။ Play ခလုတ်ကို နောက်တစ်ကြိမ် ထပ်နှိပ်ပါ။',
          );
        } else {
          setAudioError(await diagnoseAudioUrlError(srcUrl));
        }
      } finally {
        setIsBuffering(false);
      }
    }
  };

  const buildSafeMp3Filename = (track: BayanItem): string => {
    const clean = (track.title || 'MML_Bayan')
      .replace(/[\\/:*?"<>|\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);
    const extMatch = (track.teraboxPath || track.audioUrl || '').match(
      /\.(mp3|m4a|aac|wav|ogg|opus|flac)(?:\?|$)/i,
    );
    const ext = extMatch?.[1]?.toLowerCase() || 'mp3';
    return clean.toLowerCase().endsWith(`.${ext}`) ? clean : `${clean}.${ext}`;
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const blobUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
    }, 60_000);
  };

  const handleDownloadTrack = async (track: BayanItem) => {
    const downloadUrl = buildBayanDownloadUrl(track);
    if (!downloadUrl) {
      setDownloadError('ဤဗယာန်အတွက် ဒေါင်းလုဒ်လင့်ခ် မပြည့်စုံသေးပါ။');
      return;
    }
    if (downloadingTrackId) return;

    setDownloadError(null);

    // Direct third-party HTTPS links: let browser open/download natively
    if (!downloadUrl.startsWith('/api/terabox/')) {
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      window.setTimeout(() => anchor.remove(), 1000);
      return;
    }

    const filename = buildSafeMp3Filename(track);
    const streamUrl = buildBayanPlaybackUrl(track) || downloadUrl;
    setDownloadingTrackId(track.id);
    setDownloadProgress(0);

    try {
      const CHUNK_BYTES = 2 * 1024 * 1024;
      const parts: BlobPart[] = [];
      let totalSize: number | null = null;
      let loadedBytes = 0;
      let detectedMime = 'audio/mpeg';

      // Probe first 2 MB chunk to learn total size & verify genuine audio bytes
      const firstRes = await fetch(streamUrl, {
        headers: {Range: `bytes=0-${CHUNK_BYTES - 1}`},
      });
      const firstCt = (firstRes.headers.get('content-type') || '')
        .split(';')[0]
        .trim()
        .toLowerCase();

      if (firstCt === 'application/json') {
        const json = (await firstRes.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(json.error || `Server error (HTTP ${firstRes.status})`);
      }
      if (firstCt === 'text/html' || firstRes.status === 404) {
        throw new Error(
          'Server streaming API မတွေ့ရှိပါ။ Website ကို Refresh သို့မဟုတ် Publish အသစ်လုပ်ပေးပါ။',
        );
      }
      if (!firstRes.ok && firstRes.status !== 206) {
        throw new Error(`MP3 ဒေါင်းလုဒ် မအောင်မြင်ပါ (HTTP ${firstRes.status})`);
      }
      if (firstCt.startsWith('audio/')) {
        detectedMime = firstCt;
      }

      const contentRange = firstRes.headers.get('content-range') || '';
      const rangeTotalMatch = contentRange.match(/\/(\d+)$/);
      if (rangeTotalMatch?.[1]) {
        totalSize = Number(rangeTotalMatch[1]);
      } else {
        const cl = Number(firstRes.headers.get('content-length') || '');
        if (Number.isFinite(cl) && cl > 0) totalSize = cl;
      }

      const firstBuf = new Uint8Array(await firstRes.arrayBuffer());
      parts.push(firstBuf);
      loadedBytes += firstBuf.byteLength;
      if (totalSize && totalSize > 0) {
        setDownloadProgress(
          Math.min(100, Math.round((loadedBytes / totalSize) * 100)),
        );
      }

      // Fetch remaining byte chunks when server supports Range (206)
      while (
        firstRes.status === 206 &&
        totalSize !== null &&
        loadedBytes < totalSize
      ) {
        const start = loadedBytes;
        const end = Math.min(totalSize - 1, start + CHUNK_BYTES - 1);
        const chunkRes = await fetch(streamUrl, {
          headers: {Range: `bytes=${start}-${end}`},
        });
        const chunkCt = (chunkRes.headers.get('content-type') || '').toLowerCase();
        if (chunkCt.includes('application/json') || chunkCt.includes('text/html')) {
          throw new Error('ဒေါင်းလုဒ်ဆွဲနေစဉ် TeraBox link သက်တမ်းကုန်သွားပါသည်။ ထပ်မံကြိုးစားပါ။');
        }
        if (!chunkRes.ok && chunkRes.status !== 206) {
          throw new Error(`MP3 chunk error (HTTP ${chunkRes.status})`);
        }
        const buf = new Uint8Array(await chunkRes.arrayBuffer());
        if (buf.byteLength === 0) break;
        parts.push(buf);
        loadedBytes += buf.byteLength;
        setDownloadProgress(
          Math.min(100, Math.round((loadedBytes / totalSize) * 100)),
        );
      }

      const blob = new Blob(parts, {type: detectedMime});
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setDownloadError(
        err instanceof Error
          ? err.message
          : 'MP3 ဒေါင်းလုဒ်ရယူရာတွင် အမှားဖြစ်ပွားပါသည်။',
      );
    } finally {
      setDownloadingTrackId(null);
      setDownloadProgress(null);
    }
  };

  const handlePlayRelative = (direction: -1 | 1) => {
    if (!activeTrackId || filteredBayans.length === 0) return;
    const idx = filteredBayans.findIndex((b) => b.id === activeTrackId);
    if (idx === -1) {
      void playTrack(filteredBayans[0]);
      return;
    }
    const nextIdx =
      (idx + direction + filteredBayans.length) % filteredBayans.length;
    void playTrack(filteredBayans[nextIdx]);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audioEl = audioRef.current;
    const nextVal = Number(e.target.value);
    if (!audioEl || !Number.isFinite(nextVal)) return;
    audioEl.currentTime = nextVal;
    setCurrentTime(nextVal);
  };

  const handleCycleSpeed = () => {
    const speeds: Array<0.75 | 1 | 1.25 | 1.5> = [0.75, 1, 1.25, 1.5];
    const next = speeds[(speeds.indexOf(playbackRate) + 1) % speeds.length];
    setPlaybackRate(next);
  };

  const handleClosePlayer = () => {
    const audioEl = audioRef.current;
    if (audioEl) {
      audioEl.pause();
      audioEl.removeAttribute('src');
      audioEl.load();
    }
    activeSrcRef.current = '';
    setActiveTrackId(null);
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError(null);
  };

  return (
    <div className={activeTrack ? 'pb-24' : ''}>
      {/* Hidden shared HTML5 audio engine */}
      <audio
        ref={audioRef}
        preload="none"
        onWaiting={() => setIsBuffering(true)}
        onCanPlay={() => setIsBuffering(false)}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
          setIsBuffering(false);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        onPlay={() => {
          setIsPlaying(true);
          setIsBuffering(false);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          handlePlayRelative(1);
        }}
        onError={() => {
          if (!activeTrackId || !activeSrcRef.current) return;
          const failedUrl = activeSrcRef.current;
          setIsPlaying(false);
          setIsBuffering(false);
          void diagnoseAudioUrlError(failedUrl).then((msg) => {
            setAudioError(msg);
          });
        }}
      />

      {/* Hero Header */}
      <section className="islamic-lattice-bg relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 islamic-pattern-overlay pointer-events-none"
        />
        <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 text-white">
          <p
            dir="rtl"
            className="font-[Amiri] text-xl sm:text-2xl text-[#E2C792] mb-2"
          >
            الَّذِينَ يَسْتَمِعُونَ الْقَوْلَ فَيَتَّبِعُونَ أَحْسَنَهُ
          </p>
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold">
              ဗယာန် MP3 တရားတော်များ
            </h1>
            <span className="px-2.5 py-0.5 rounded-md bg-white/10 border border-white/15 text-xs font-medium text-[#E2E8F0] tabular-nums">
              {bayans.length} ဖိုင်
            </span>
          </div>
          <p className="text-sm sm:text-[15px] text-[#DCE4F2] max-w-2xl leading-[1.8]">
            မြန်မာဘာသာဖြင့် ဟောကြားထားသော အစ္စလာမ့်ဗယာန်တရားတော်များ၊
            ကုရ်အာန်သဖ်စီးရ်နှင့် ဩဝါဒတော် MP3 အသံဖိုင်များကို Online မှ
            တိုက်ရိုက်နားဆင်နိုင်သလို ဖုန်း/ကွန်ပျူတာထဲသို့ ဒေါင်းလုဒ်ရယူနိုင်ပါသည်။
          </p>
        </div>
      </section>

      {/* Filters & Bayan Track List */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {bayans.length > 0 && (
          <div className="bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-7 relative">
                <Search
                  aria-hidden="true"
                  className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ဗယာန်ခေါင်းစဉ် သို့မဟုတ် ဆရာအမည်ဖြင့် ရှာဖွေရန်..."
                  aria-label="ဗယာန် MP3 ရှာဖွေရန်"
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9] focus:outline-none focus:border-[#1E3A8A] dark:focus:border-[#60A5FA]"
                />
              </div>

              <div className="md:col-span-5">
                <select
                  value={selectedSpeaker}
                  onChange={(e) => setSelectedSpeaker(e.target.value)}
                  aria-label="ဟောကြားသူ ရွေးချယ်ရန်"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F8FAFC] dark:bg-[#091020] text-sm text-[#131B2E] dark:text-[#F1F5F9] focus:outline-none focus:border-[#1E3A8A] dark:focus:border-[#60A5FA]"
                >
                  {speakers.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp === 'အားလုံး' ? 'ဟောကြားသူ (အားလုံး)' : sp}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {categories.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {categories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-[#1E3A8A] dark:bg-[#2563EB] text-white font-semibold'
                          : 'bg-[#F8FAFC] dark:bg-[#091020] border border-[#E2E6EE] dark:border-[#1E2C4A] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#EFF3FA] dark:hover:bg-[#131E36]'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {downloadError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs sm:text-sm text-red-800 dark:text-red-200"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <p className="break-words">{downloadError}</p>
            </div>
            <button
              type="button"
              onClick={() => setDownloadError(null)}
              aria-label="သတိပေးချက် ပိတ်ရန်"
              className="shrink-0 p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/40"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {filteredBayans.length === 0 ? (
          <div className="bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-10 sm:p-12 text-center space-y-2.5">
            <Headphones className="w-10 h-10 text-[#64748B] dark:text-[#94A3B8] mx-auto" />
            <p className="text-base font-semibold text-[#131B2E] dark:text-[#F1F5F9]">
              {bayans.length === 0
                ? 'MP3 ဗယာန်တရားတော်များ မထည့်သွင်းရသေးပါ'
                : 'ရှာဖွေမှုနှင့် ကိုက်ညီသော MP3 ဗယာန် မတွေ့ရှိပါ'}
            </p>
            <p className="text-sm text-[#525E75] dark:text-[#94A3B8] max-w-md mx-auto">
              {bayans.length === 0
                ? 'Admin Panel > ဗယာန် MP3 (TeraBox) မှတစ်ဆင့် TeraBox Drive ဖိုင်များကို Sync လုပ်၍ တင်နိုင်ပါသည်။'
                : 'ရှာဖွေစကားလုံး သို့မဟုတ် ကဏ္ဍရွေးချယ်မှုကို ပြန်လည်ပြောင်းလဲကြည့်ပါ။'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredBayans.map((bayan, idx) => {
              const isCurrent = activeTrackId === bayan.id;
              const isTrackPlaying = isCurrent && isPlaying;
              const downloadUrl = buildBayanDownloadUrl(bayan);
              const parsedExternal = parseTeraboxShareInput(
                bayan.teraboxShareUrl,
              );
              const externalTeraboxUrl =
                bayan.sourceType === 'terabox' &&
                isAllowedTeraboxShareUrl(parsedExternal.shareUrl)
                  ? parsedExternal.shareUrl
                  : '';

              return (
                <article
                  key={bayan.id}
                  className={`rounded-xl border p-4 sm:p-5 transition-all ${
                    isCurrent
                      ? 'bg-[#EFF4FF] dark:bg-[#101C36] border-[#1E3A8A]/60 dark:border-[#60A5FA]/70 shadow-sm'
                      : 'bg-white dark:bg-[#0D1526] border-[#E2E6EE] dark:border-[#1E2C4A] hover:border-[#1E3A8A]/35 dark:hover:border-[#60A5FA]/45'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => void playTrack(bayan)}
                        aria-label={
                          isTrackPlaying
                            ? `${bayan.title} ရပ်တန့်ရန်`
                            : `${bayan.title} ဖွင့်နားဆင်ရန်`
                        }
                        className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${
                          isCurrent
                            ? 'bg-[#1E3A8A] dark:bg-[#2563EB] text-white'
                            : 'bg-[#F1F5F9] dark:bg-[#131E36] hover:bg-[#1E3A8A] dark:hover:bg-[#2563EB] text-[#1E3A8A] dark:text-[#93C5FD] hover:text-white'
                        }`}
                      >
                        {isCurrent && isBuffering ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : isTrackPlaying ? (
                          <Pause className="w-5 h-5" />
                        ) : (
                          <Play className="w-5 h-5 ml-0.5" fill="currentColor" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-mono text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                            #{String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="font-semibold text-[#B85338] dark:text-[#F0947A]">
                            {bayan.categoryMy}
                          </span>
                          {bayan.fileSize && (
                            <>
                              <span aria-hidden="true" className="text-[#94A3B8]">
                                ·
                              </span>
                              <span className="text-[#525E75] dark:text-[#94A3B8] tabular-nums">
                                {bayan.fileSize}
                              </span>
                            </>
                          )}
                          {bayan.duration && (
                            <>
                              <span aria-hidden="true" className="text-[#94A3B8]">
                                ·
                              </span>
                              <span className="text-[#525E75] dark:text-[#94A3B8] tabular-nums">
                                {bayan.duration}
                              </span>
                            </>
                          )}
                        </div>

                        <h2
                          className={`text-base sm:text-[17px] font-bold text-[#131B2E] dark:text-[#F1F5F9] leading-snug ${getScriptFontClass(
                            bayan.title,
                          )}`}
                        >
                          {bayan.title}
                        </h2>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#525E75] dark:text-[#94A3B8]">
                          <span className="inline-flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#60A5FA]" />
                            <span className={getScriptFontClass(bayan.speaker)}>
                              {bayan.speaker}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            {bayan.sourceType === 'terabox' ? (
                              <HardDrive className="w-3.5 h-3.5 text-[#146B3A] dark:text-[#6EE7B7]" />
                            ) : (
                              <Music className="w-3.5 h-3.5 text-[#146B3A] dark:text-[#6EE7B7]" />
                            )}
                            <span>
                              {bayan.sourceType === 'terabox'
                                ? 'TeraBox Drive MP3'
                                : 'Direct MP3'}
                            </span>
                          </span>
                        </div>

                        {bayan.description && (
                          <p className="text-xs sm:text-sm text-[#475569] dark:text-[#CBD5E1] pt-1 leading-relaxed line-clamp-2">
                            {bayan.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 sm:self-center">
                      <button
                        type="button"
                        onClick={() => void playTrack(bayan)}
                        className={`min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                          isTrackPlaying
                            ? 'bg-[#B85338] hover:bg-[#9E432B] text-white'
                            : 'bg-[#1E3A8A] dark:bg-[#2563EB] hover:bg-[#172D6B] dark:hover:bg-[#1D4ED8] text-white'
                        }`}
                      >
                        {isTrackPlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            <span>ရပ်ရန်</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            <span>နားဆင်ရန်</span>
                          </>
                        )}
                      </button>

                      {downloadUrl && (
                        <button
                          type="button"
                          disabled={downloadingTrackId !== null}
                          onClick={() => void handleDownloadTrack(bayan)}
                          className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] hover:bg-[#EFF3FA] dark:hover:bg-[#1A2A4A] disabled:opacity-60 text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD] inline-flex items-center gap-1.5 transition-colors tabular-nums"
                        >
                          {downloadingTrackId === bayan.id ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>
                                {downloadProgress !== null
                                  ? `${downloadProgress}%`
                                  : 'ဆွဲနေသည်'}
                              </span>
                            </>
                          ) : (
                            <>
                              <Download className="w-3.5 h-3.5" />
                              <span>MP3</span>
                            </>
                          )}
                        </button>
                      )}

                      {externalTeraboxUrl && (
                        <a
                          href={externalTeraboxUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="TeraBox တွင် ဖွင့်ရန်"
                          title="TeraBox Share Link တွင် ဖွင့်ရန်"
                          className="min-h-[42px] min-w-[42px] rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] hover:bg-[#EFF3FA] dark:hover:bg-[#1A2A4A] text-[#525E75] dark:text-[#94A3B8] inline-flex items-center justify-center transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Compact Persistent Sticky Bottom Audio Player */}
      {activeTrack && (
        <aside
          aria-label="MP3 Bayan Audio Player"
          className="fixed bottom-0 inset-x-0 z-40 bg-[#0D1830]/98 dark:bg-[#070E1E]/98 backdrop-blur-md border-t border-[#1D2F57] text-white shadow-2xl"
        >
          <div className="max-w-[1200px] mx-auto px-3 sm:px-6 py-2.5 space-y-1.5">
            {audioError && (
              <div className="flex items-center justify-between gap-2 text-xs text-amber-200 bg-red-950/60 border border-red-400/30 rounded-md px-2.5 py-1.5">
                <span className="inline-flex items-start gap-1.5 min-w-0">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
                  <span className="break-words">{audioError}</span>
                </span>
                {activeTrackUrl && (
                  <button
                    type="button"
                    disabled={downloadingTrackId !== null}
                    onClick={() => void handleDownloadTrack(activeTrack)}
                    className="shrink-0 underline font-semibold text-white whitespace-nowrap"
                  >
                    {downloadingTrackId === activeTrack.id &&
                    downloadProgress !== null
                      ? `${downloadProgress}%`
                      : 'MP3 Download'}
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center gap-2.5 sm:gap-4">
              {/* Track Title & Speaker */}
              <div className="min-w-0 flex-1 sm:max-w-[260px]">
                <p
                  className={`text-xs sm:text-sm font-semibold text-white truncate ${getScriptFontClass(
                    activeTrack.title,
                  )}`}
                >
                  {activeTrack.title}
                </p>
                <p className="text-[11px] text-[#93C5FD] truncate">
                  {activeTrack.speaker}
                </p>
              </div>

              {/* Transport Controls */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handlePlayRelative(-1)}
                  aria-label="ယခင် ဗယာန်"
                  className="hidden sm:inline-flex w-9 h-9 rounded-lg hover:bg-white/10 items-center justify-center text-[#CBD5E1] hover:text-white"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => void playTrack(activeTrack)}
                  aria-label={isPlaying ? 'ရပ်ရန်' : 'ဖွင့်ရန်'}
                  className="w-11 h-11 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white inline-flex items-center justify-center shrink-0 transition-colors"
                >
                  {isBuffering ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handlePlayRelative(1)}
                  aria-label="နောက်တစ်ပုဒ်"
                  className="hidden sm:inline-flex w-9 h-9 rounded-lg hover:bg-white/10 items-center justify-center text-[#CBD5E1] hover:text-white"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              {/* Progress Scrubber (Desktop / Tablet inline) */}
              <div className="hidden md:flex items-center gap-2.5 flex-1 min-w-0">
                <span className="text-[11px] text-[#CBD5E1] tabular-nums w-11 text-right shrink-0">
                  {formatAudioTime(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? duration : 100}
                  step={0.5}
                  value={duration > 0 ? currentTime : 0}
                  disabled={duration <= 0}
                  onChange={handleSeek}
                  aria-label="MP3 playback position"
                  className="w-full accent-[#60A5FA] cursor-pointer disabled:opacity-50"
                />
                <span className="text-[11px] text-[#CBD5E1] tabular-nums w-11 shrink-0">
                  {duration > 0 ? formatAudioTime(duration) : '--:--'}
                </span>
              </div>

              {/* Speed, Mute & Close */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleCycleSpeed}
                  aria-label="အသံမြန်နှုန်း"
                  className="min-h-[36px] px-2 rounded-md bg-white/10 hover:bg-white/15 text-[11px] font-semibold tabular-nums"
                >
                  {playbackRate}x
                </button>

                <button
                  type="button"
                  onClick={() => setIsMuted((prev) => !prev)}
                  aria-label={isMuted ? 'အသံပြန်ဖွင့်ရန်' : 'အသံပိတ်ရန်'}
                  className="hidden sm:inline-flex w-9 h-9 rounded-lg hover:bg-white/10 items-center justify-center text-[#CBD5E1] hover:text-white"
                >
                  {isMuted ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleClosePlayer}
                  aria-label="Audio player ပိတ်ရန်"
                  className="w-9 h-9 rounded-lg hover:bg-white/10 inline-flex items-center justify-center text-[#CBD5E1] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Compact Mobile Seek Bar */}
            <div className="flex md:hidden items-center gap-2">
              <span className="text-[10px] text-[#CBD5E1] tabular-nums shrink-0">
                {formatAudioTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 100}
                step={0.5}
                value={duration > 0 ? currentTime : 0}
                disabled={duration <= 0}
                onChange={handleSeek}
                aria-label="MP3 playback position"
                className="w-full accent-[#60A5FA] cursor-pointer disabled:opacity-50"
              />
              <span className="text-[10px] text-[#CBD5E1] tabular-nums shrink-0">
                {duration > 0 ? formatAudioTime(duration) : '--:--'}
              </span>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
