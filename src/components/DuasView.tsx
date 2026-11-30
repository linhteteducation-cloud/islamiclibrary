import {useEffect, useRef, useState} from 'react';
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  HeartHandshake,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {DuaItem} from '../types/library';

const DUA_CATEGORIES: Array<'အားလုံး' | DuaItem['categoryMy']> = [
  'အားလုံး',
  'နေ့စဉ်ဒိုအာ',
  'အထူးအအ်မာလ်',
  'မုနာဂျာသ်',
  'ကုရ်အာန်လာဒိုအာ',
];

const DHIKR_PHRASES = [
  {
    id: 'subhanallah',
    ar: 'سُبْحَانَ اللّٰهِ',
    my: 'စုဗ်ဟာနလ္လာဟ် (အလ္လာဟ်အရှင်မြတ် သန့်ရှင်းစင်ကြယ်တော်မူပါ၏)',
  },
  {
    id: 'alhamdulillah',
    ar: 'اَلْحَمْدُ لِلّٰهِ',
    my: 'အလ်ဟမ်ဒုလိလ္လာဟ် (ချီးမွမ်းခြင်းအပေါင်းသည် အလ္လာဟ်အရှင်မြတ်အတွက်သာ)',
  },
  {
    id: 'allahuakbar',
    ar: 'اَللّٰهُ أَكْبَرُ',
    my: 'အလ္လာဟုအက်ဗရ် (အလ္လာဟ်အရှင်မြတ်သည် အကြီးမြတ်ဆုံးဖြစ်တော်မူ၏)',
  },
];

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getSafeAudioUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

interface DuaCardProps {
  dua: DuaItem;
  copiedId: string | null;
  onCopy: (dua: DuaItem) => void;
  activePlayingDuaId: string | null;
  onRequestPlay: (duaId: string | null) => void;
}

function DuaItemCard({
  dua,
  copiedId,
  onCopy,
  activePlayingDuaId,
  onRequestPlay,
}: DuaCardProps) {
  const [activeTab, setActiveTab] = useState<'text' | 'audio'>('text');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<0.75 | 1 | 1.25>(1);
  const [audioError, setAudioError] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const safeAudioUrl = getSafeAudioUrl(dua.audioUrl);

  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    if (activePlayingDuaId !== dua.id && !audioEl.paused) {
      audioEl.pause();
    }
  }, [activePlayingDuaId, dua.id]);

  const handleTogglePlay = async () => {
    const audioEl = audioRef.current;
    if (!audioEl || !safeAudioUrl) return;
    setAudioError(false);

    if (audioEl.paused) {
      onRequestPlay(dua.id);
      try {
        await audioEl.play();
      } catch {
        setAudioError(true);
        setIsPlaying(false);
      }
    } else {
      audioEl.pause();
      if (activePlayingDuaId === dua.id) {
        onRequestPlay(null);
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audioEl = audioRef.current;
    const nextTime = Number(e.target.value);
    if (!audioEl || !Number.isFinite(nextTime)) return;
    audioEl.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleCycleRate = () => {
    const nextRate: 0.75 | 1 | 1.25 =
      playbackRate === 1 ? 1.25 : playbackRate === 1.25 ? 0.75 : 1;
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (audioRef.current) {
      audioRef.current.muted = nextMuted;
    }
  };

  return (
    <article className="bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#B85338] dark:text-[#F0947A] mb-1">
            {dua.categoryMy}
            {dua.source ? ` · ${dua.source}` : ''}
          </p>
          <h2 className="text-base sm:text-lg font-bold text-[#131B2E] dark:text-[#F1F5F9]">
            {dua.titleMy}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => onCopy(dua)}
          className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-[#F6F7FA] dark:bg-[#131E36] hover:bg-[#EFF3FA] dark:hover:bg-[#1A2A4A] text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD] inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          {copiedId === dua.id ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>ကူးယူပြီး</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>စာသားကူးရန်</span>
            </>
          )}
        </button>
      </div>

      {/* Text & Audio Tabs */}
      <div
        role="tablist"
        aria-label={`${dua.titleMy} ဖတ်ရှုမှုနှင့် အသံဖွင့်ရန် Tab များ`}
        className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F1F5F9] dark:bg-[#131E36] border border-[#E2E6EE] dark:border-[#1E2C4A]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'text'}
          onClick={() => setActiveTab('text')}
          className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
            activeTab === 'text'
              ? 'bg-white dark:bg-[#2563EB] text-[#1E3A8A] dark:text-white shadow-xs'
              : 'text-[#525E75] dark:text-[#94A3B8] hover:text-[#131B2E] dark:hover:text-white'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          <span>စာသား (Text)</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'audio'}
          onClick={() => setActiveTab('audio')}
          className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
            activeTab === 'audio'
              ? 'bg-white dark:bg-[#2563EB] text-[#1E3A8A] dark:text-white shadow-xs'
              : 'text-[#525E75] dark:text-[#94A3B8] hover:text-[#131B2E] dark:hover:text-white'
          }`}
        >
          <Volume2 className="w-3.5 h-3.5 shrink-0" />
          <span>Audio</span>
          {safeAudioUrl && (
            <span className="text-[11px] font-medium opacity-75">
              {isPlaying ? '· ဖွင့်နေသည်' : '· နားဆင်ရန်'}
            </span>
          )}
        </button>
      </div>

      {/* Text Panel */}
      <div role="tabpanel" hidden={activeTab !== 'text'} className="space-y-4">
        <div
          dir="rtl"
          className="bg-[#F8F9FC] dark:bg-[#091020] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl px-5 py-5 text-right font-[Amiri] text-2xl sm:text-[28px] leading-[2.1] text-[#0F2357] dark:text-[#F3DFB1]"
        >
          {dua.arabic}
        </div>

        <div className="space-y-2 text-sm">
          {dua.transliteration && (
            <p className="text-[#525E75] dark:text-[#94A3B8] italic">
              <span className="font-semibold not-italic text-[#131B2E] dark:text-[#E2E8F0]">
                အသံထွက် —{' '}
              </span>
              {dua.transliteration}
            </p>
          )}
          <p className="text-[#1E293B] dark:text-[#CBD5E1] leading-[1.85]">
            <span className="font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
              အနက်အဓိပ္ပာယ် —{' '}
            </span>
            {dua.meaningMy}
          </p>
        </div>
      </div>

      {/* Audio Recitation Panel (kept mounted so playback continues if user switches back to Text) */}
      <div role="tabpanel" hidden={activeTab !== 'audio'}>
        {safeAudioUrl ? (
          <div className="bg-[#F8F9FC] dark:bg-[#091020] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-4 sm:p-5 space-y-3.5">
            <audio
              ref={audioRef}
              src={safeAudioUrl}
              preload="metadata"
              onLoadedMetadata={(e) =>
                setDuration(e.currentTarget.duration || 0)
              }
              onTimeUpdate={(e) =>
                setCurrentTime(e.currentTarget.currentTime || 0)
              }
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => {
                setIsPlaying(false);
                setCurrentTime(0);
                if (activePlayingDuaId === dua.id) {
                  onRequestPlay(null);
                }
              }}
              onError={() => {
                setAudioError(true);
                setIsPlaying(false);
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-semibold text-[#146B3A] dark:text-[#6EE7B7]">
                  ဒိုအာ ရွတ်ဖတ်သံ (Audio Recitation)
                </p>
                <p className="text-xs text-[#525E75] dark:text-[#94A3B8] truncate">
                  {dua.titleMy}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCycleRate}
                  aria-label="အသံမြန်နှုန်း ပြောင်းလဲရန်"
                  className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-xs font-semibold text-[#131B2E] dark:text-[#E2E8F0] tabular-nums hover:bg-[#EFF3FA] dark:hover:bg-[#1A2A4A] transition-colors"
                >
                  {playbackRate}x
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={isMuted ? 'အသံပြန်ဖွင့်ရန်' : 'အသံပိတ်ရန်'}
                  className="min-h-[34px] min-w-[34px] rounded-md border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-[#131B2E] dark:text-[#E2E8F0] hover:bg-[#EFF3FA] dark:hover:bg-[#1A2A4A] inline-flex items-center justify-center transition-colors"
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void handleTogglePlay()}
                aria-label={
                  isPlaying
                    ? `${dua.titleMy} အသံရပ်ရန်`
                    : `${dua.titleMy} အသံဖွင့်ရန်`
                }
                className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] hover:bg-[#172D6B] dark:hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-4 h-4" />
                    <span>ရပ်မည်</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    <span>ဖွင့်မည်</span>
                  </>
                )}
              </button>

              <div className="flex-1 min-w-0 space-y-1">
                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? duration : 100}
                  step={0.1}
                  value={duration > 0 ? currentTime : 0}
                  disabled={duration <= 0}
                  onChange={handleSeek}
                  aria-label="Audio playback progress"
                  className="w-full accent-[#1E3A8A] dark:accent-[#60A5FA] cursor-pointer disabled:opacity-50"
                />
                <div className="flex items-center justify-between text-[11px] text-[#525E75] dark:text-[#94A3B8] tabular-nums">
                  <span>{formatAudioTime(currentTime)}</span>
                  <span>{duration > 0 ? formatAudioTime(duration) : '--:--'}</span>
                </div>
              </div>
            </div>

            {audioError && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E6EE] dark:border-[#1E2C4A] text-xs text-red-700 dark:text-red-300">
                <span>အသံဖိုင်ကို Browser မှ တိုက်ရိုက်ဖွင့်၍ မရပါ။</span>
                <a
                  href={safeAudioUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline inline-flex items-center gap-1"
                >
                  <span>Tab အသစ်ဖြင့် ဖွင့်ရန်</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-[#F8F9FC] dark:bg-[#091020] border border-dashed border-[#D4DBE8] dark:border-[#263759] rounded-xl p-6 text-center space-y-2.5">
            <Volume2 className="w-7 h-7 text-[#94A3B8] mx-auto" />
            <p className="text-sm font-semibold text-[#131B2E] dark:text-[#F1F5F9]">
              ဤဒိုအာအတွက် အသံဖိုင် (Audio URL) မထည့်သွင်းရသေးပါ
            </p>
            <p className="text-xs text-[#525E75] dark:text-[#94A3B8]">
              Admin Panel ထဲမှ ဤဒိုအာတွင် Audio URL ထည့်သွင်းလိုက်သည်နှင့် ဤနေရာမှ နားဆင်နိုင်ပါမည်။
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('text')}
              className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-white dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD] hover:bg-[#EFF3FA] dark:hover:bg-[#1A2A4A]"
            >
              စာသား (Text) သို့ ပြန်သွားရန်
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export function DuasView({duas}: {duas: DuaItem[]}) {
  const [selectedCat, setSelectedCat] = useState<'အားလုံး' | DuaItem['categoryMy']>('အားလုံး');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activePlayingDuaId, setActivePlayingDuaId] = useState<string | null>(
    null,
  );
  const [dhikrIdx, setDhikrIdx] = useState(0);
  const [tasbihCount, setTasbihCount] = useState(0);
  const [tasbihTarget, setTasbihTarget] = useState<33 | 99>(33);

  const visibleDuas =
    selectedCat === 'အားလုံး'
      ? duas
      : duas.filter((d) => d.categoryMy === selectedCat);

  const handleCopyArabic = async (dua: DuaItem) => {
    try {
      await navigator.clipboard.writeText(`${dua.arabic}\n\n${dua.meaningMy}`);
      setCopiedId(dua.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setCopiedId(dua.id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const activeDhikr = DHIKR_PHRASES[dhikrIdx];

  return (
    <div>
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
            ادْعُونِي أَسْتَجِبْ لَكُمْ
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold mb-2">
            ဒိုအာနှင့် အအ်မာလ်များ
          </h1>
          <p className="text-sm sm:text-[15px] text-[#DCE4F2] max-w-2xl leading-[1.8]">
            နေ့စဉ်ဘဝနှင့် မြင့်မြတ်သော အခါသမယများတွင် ရွတ်ဖတ်ပွားများနိုင်သည့်
            ဒိုအာများကို အာရဗီစာသား၊ အသံဖိုင်နှင့် မြန်မာအနက်အဓိပ္ပာယ်ဖြင့် စုစည်းတင်ပြထားပါသည်။
          </p>
        </div>
      </section>

      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          <div className="lg:col-span-8 space-y-5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {DUA_CATEGORIES.map((cat) => {
                const active = selectedCat === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCat(cat)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#1E3A8A] dark:bg-[#2563EB] text-white font-semibold'
                        : 'bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#EFF3FA] dark:hover:bg-[#131E36]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {visibleDuas.length === 0 ? (
              <div className="bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-10 text-center space-y-2">
                <HeartHandshake className="w-9 h-9 text-[#64748B] dark:text-[#94A3B8] mx-auto" />
                <p className="text-base font-semibold text-[#131B2E] dark:text-[#F1F5F9]">
                  ဒိုအာများ မထည့်သွင်းရသေးပါ
                </p>
                <p className="text-sm text-[#525E75] dark:text-[#94A3B8]">
                  Admin Panel မှတစ်ဆင့် ဒိုအာအသစ်များ ထည့်သွင်းနိုင်ပါသည်။
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {visibleDuas.map((dua) => (
                  <DuaItemCard
                    key={dua.id}
                    dua={dua}
                    copiedId={copiedId}
                    onCopy={handleCopyArabic}
                    activePlayingDuaId={activePlayingDuaId}
                    onRequestPlay={setActivePlayingDuaId}
                  />
                ))}
              </div>
            )}
          </div>

          <aside className="lg:col-span-4 lg:sticky lg:top-20">
            <div className="bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-[#EFF2F7] dark:border-[#1E2C4A] pb-3.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#B85338] dark:text-[#F0947A]" />
                  <h3 className="text-base font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                    တစ်စဗီဟ် (ဇိကိရ် မှတ်တမ်း)
                  </h3>
                </div>
                <div className="flex items-center gap-1 bg-[#EFF2F7] dark:bg-[#131E36] p-0.5 rounded-md">
                  {([33, 99] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTasbihTarget(t)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded tabular-nums transition-colors ${
                        tasbihTarget === t
                          ? 'bg-white dark:bg-[#2563EB] text-[#1E3A8A] dark:text-white shadow-xs'
                          : 'text-[#525E75] dark:text-[#94A3B8]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {DHIKR_PHRASES.map((phrase, idx) => (
                  <button
                    key={phrase.id}
                    type="button"
                    onClick={() => {
                      setDhikrIdx(idx);
                      setTasbihCount(0);
                    }}
                    className={`py-2 px-2 rounded-lg text-center border transition-colors ${
                      dhikrIdx === idx
                        ? 'bg-[#EFF3FA] dark:bg-[#1A2A4A] border-[#1E3A8A]/40 dark:border-[#60A5FA]/50 text-[#1E3A8A] dark:text-[#93C5FD]'
                        : 'bg-[#F8F9FC] dark:bg-[#091020] border-[#E2E6EE] dark:border-[#1E2C4A] text-[#475569] dark:text-[#CBD5E1]'
                    }`}
                  >
                    <span className="font-[Amiri] text-base block leading-tight">
                      {phrase.ar}
                    </span>
                  </button>
                ))}
              </div>

              <div className="text-center py-3">
                <p
                  dir="rtl"
                  className="font-[Amiri] text-3xl text-[#1E3A8A] dark:text-[#F3DFB1] mb-2"
                >
                  {activeDhikr.ar}
                </p>
                <p className="text-xs text-[#525E75] dark:text-[#94A3B8] leading-relaxed mb-5">
                  {activeDhikr.my}
                </p>

                <button
                  type="button"
                  onClick={() =>
                    setTasbihCount((c) => (c >= tasbihTarget ? 1 : c + 1))
                  }
                  className="w-36 h-36 mx-auto rounded-full bg-[#1E3A8A] dark:bg-[#2563EB] hover:bg-[#172D6B] dark:hover:bg-[#3B82F6] active:scale-[0.97] text-white shadow-md flex flex-col items-center justify-center transition-all focus:outline-none focus-visible:ring-4 focus-visible:ring-[#93C5FD]"
                >
                  <span className="text-4xl font-bold tabular-nums">
                    {tasbihCount}
                  </span>
                  <span className="text-xs text-[#E2C792] mt-1 tabular-nums">
                    / {tasbihTarget}
                  </span>
                </button>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#EFF2F7] dark:border-[#1E2C4A]">
                <span className="text-xs text-[#525E75] dark:text-[#94A3B8]">
                  {tasbihCount === tasbihTarget
                    ? 'သတ်မှတ်အကြိမ်ရေ ပြည့်မြောက်ပါပြီ'
                    : 'နှိပ်၍ ဇိကိရ်ပွားများပါ'}
                </span>
                <button
                  type="button"
                  onClick={() => setTasbihCount(0)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#525E75] dark:text-[#94A3B8] hover:text-[#1E3A8A] dark:hover:text-[#93C5FD] py-1 px-2 rounded-md hover:bg-[#EFF3FA] dark:hover:bg-[#131E36]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>ပြန်စရန်</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
