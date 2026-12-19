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

  const audioRef = useRef<HTMLAudioElement | null>(null);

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

  const playTrack = async (track: BayanItem) => {
    const audioEl = audioRef.current;
    const srcUrl = buildBayanPlaybackUrl(track);
    if (!srcUrl) {
      setAudioError('ဤဗယာန်အတွက် အသံဖိုင်လင့်ခ် မပြည့်စုံသေးပါ။');
      return;
    }

    if (activeTrackId === track.id && audioEl) {
      setAudioError(null);
      if (audioEl.paused) {
        try {
          setIsBuffering(true);
          await audioEl.play();
        } catch {
          setAudioError('အသံဖိုင်ကို ဖွင့်၍ မရနိုင်ပါ။');
          setIsPlaying(false);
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
    setIsBuffering(true);

    if (audioEl) {
      audioEl.src = srcUrl;
      audioEl.playbackRate = playbackRate;
      audioEl.muted = isMuted;
      audioEl.load();
      try {
        await audioEl.play();
      } catch {
        setAudioError(
          'TeraBox သို့မဟုတ် MP3 Server မှ အသံဖိုင်ကို တိုက်ရိုက်ဖွင့်၍ မရပါ။ Download ခလုတ်မှတစ်ဆင့် ရယူနားဆင်နိုင်ပါသည်။',
        );
        setIsPlaying(false);
      } finally {
        setIsBuffering(false);
      }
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
        preload="metadata"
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
          if (!activeTrackId) return;
          setIsPlaying(false);
          setIsBuffering(false);
          setAudioError(
            'MP3 အသံဖိုင် ဖွင့်ရာတွင် အခက်အခဲ ရှိနေပါသည်။ TeraBox session (သို့) MP3 Link ကို စစ်ဆေးပါ။',
          );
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
                        <a
                          href={downloadUrl}
                          download
                          className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] hover:bg-[#EFF3FA] dark:hover:bg-[#1A2A4A] text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD] inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>MP3</span>
                        </a>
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
              <div className="flex items-center justify-between gap-2 text-xs text-amber-200 bg-red-950/60 border border-red-400/30 rounded-md px-2.5 py-1">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                  <span className="truncate">{audioError}</span>
                </span>
                {activeTrackUrl && (
                  <a
                    href={buildBayanDownloadUrl(activeTrack) || activeTrackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 underline font-semibold text-white"
                  >
                    MP3 Download
                  </a>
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
