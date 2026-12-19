import {User} from 'firebase/auth';
import {BayanItem} from '../types/library';

export interface TeraboxStatusResponse {
  ndusConfigured: boolean;
  ndusSource: 'saved' | 'env' | 'none';
  maskedNdus: string;
}

export interface ScannedTeraboxAudioItem {
  fsId: string;
  fileName: string;
  path: string;
  sizeBytes: number;
  sizeLabel: string;
  extension: string;
  dlinkAvailable: boolean;
}

export interface TeraboxScanResponse {
  ok: boolean;
  mode: 'share' | 'account';
  shareUrl?: string;
  dirPath?: string;
  folderTitle: string;
  count: number;
  items: ScannedTeraboxAudioItem[];
}

const ALLOWED_TERABOX_DOMAINS = [
  'terabox.com',
  '1024terabox.com',
  '1024tera.com',
  '1024terabox.app',
  'teraboxapp.com',
  'teraboxlink.com',
  'terasharelink.com',
  'teraboxshare.com',
  'teraboxfiles.com',
  'terabox1024.com',
  'tibabox.com',
  'freeterabox.com',
  'nephobox.com',
  'mirrobox.com',
  'momerybox.com',
  'teraboxurl.com',
  '4funbox.com',
  'dubox.com',
  'terabox.app',
];

export function parseTeraboxShareInput(
  rawInput: string,
  explicitPasscode?: string,
): {shareUrl: string; passcode: string} {
  const trimmed = (rawInput || '').trim();
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  const candidateUrl = (urlMatch?.[0] || trimmed).replace(/[),.;]+$/, '').trim();
  let passcode = (explicitPasscode || '').trim();
  if (!passcode) {
    const pwdMatch = trimmed.match(
      /(?:password|passcode|pwd|pin|code)\s*[:=：]?\s*([a-zA-Z0-9]{2,16})/i,
    );
    if (pwdMatch?.[1]) {
      passcode = pwdMatch[1].trim();
    }
  }
  return {shareUrl: candidateUrl, passcode: passcode.slice(0, 16)};
}

export function isAllowedTeraboxShareUrl(rawUrl: string): boolean {
  const {shareUrl} = parseTeraboxShareInput(rawUrl);
  if (!shareUrl) return false;
  try {
    const parsed = new URL(shareUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_TERABOX_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

export async function getTeraboxStatus(
  user: User,
): Promise<TeraboxStatusResponse> {
  const idToken = await user.getIdToken();
  const res = await fetch('/api/terabox/status', {
    headers: {Authorization: `Bearer ${idToken}`},
  });
  const data = (await res.json().catch(() => ({}))) as
    | TeraboxStatusResponse
    | {error?: string};
  if (!res.ok) {
    throw new Error(
      'error' in data && data.error
        ? data.error
        : `TeraBox အခြေအနေ စစ်ဆေးမှု မအောင်မြင်ပါ (${res.status})`,
    );
  }
  return data as TeraboxStatusResponse;
}

export async function saveTeraboxNdusCookie(
  user: User,
  ndus: string,
): Promise<TeraboxStatusResponse> {
  const idToken = await user.getIdToken();
  const res = await fetch('/api/terabox/config', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ndus}),
  });
  const data = (await res.json().catch(() => ({}))) as
    | TeraboxStatusResponse
    | {error?: string};
  if (!res.ok) {
    throw new Error(
      'error' in data && data.error
        ? data.error
        : `TeraBox session cookie သိမ်းဆည်းမှု မအောင်မြင်ပါ (${res.status})`,
    );
  }
  return data as TeraboxStatusResponse;
}

export async function clearTeraboxNdusCookie(
  user: User,
): Promise<TeraboxStatusResponse> {
  const idToken = await user.getIdToken();
  const res = await fetch('/api/terabox/config', {
    method: 'DELETE',
    headers: {Authorization: `Bearer ${idToken}`},
  });
  const data = (await res.json().catch(() => ({}))) as
    | TeraboxStatusResponse
    | {error?: string};
  if (!res.ok) {
    throw new Error(
      'error' in data && data.error
        ? data.error
        : `TeraBox session cookie ဖျက်သိမ်းမှု မအောင်မြင်ပါ (${res.status})`,
    );
  }
  return data as TeraboxStatusResponse;
}

export async function scanTeraboxAudioFolder(
  user: User,
  payload: {
    mode: 'share' | 'account';
    shareUrl?: string;
    passcode?: string;
    dirPath?: string;
  },
): Promise<TeraboxScanResponse> {
  const idToken = await user.getIdToken();
  const res = await fetch('/api/terabox/scan', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as
    | TeraboxScanResponse
    | {error?: string};
  if (!res.ok) {
    throw new Error(
      'error' in data && data.error
        ? data.error
        : `TeraBox folder scan မအောင်မြင်ပါ (${res.status})`,
    );
  }
  return data as TeraboxScanResponse;
}

export function buildBayanPlaybackUrl(bayan: BayanItem): string | null {
  if (bayan.sourceType === 'terabox') {
    const fsId = (bayan.teraboxFsId || '').replace(/[^0-9]/g, '');
    if (!fsId) return null;
    const params = new URLSearchParams({
      fsId,
      title: bayan.title || 'Bayan',
    });
    const parsed = parseTeraboxShareInput(bayan.teraboxShareUrl);
    if (parsed.shareUrl && isAllowedTeraboxShareUrl(parsed.shareUrl)) {
      params.set('shareUrl', parsed.shareUrl);
    }
    return `/api/terabox/stream?${params.toString()}`;
  }

  const trimmed = (bayan.audioUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function buildBayanDownloadUrl(bayan: BayanItem): string | null {
  if (bayan.sourceType === 'terabox') {
    const fsId = (bayan.teraboxFsId || '').replace(/[^0-9]/g, '');
    const parsed = parseTeraboxShareInput(bayan.teraboxShareUrl);
    if (fsId) {
      const params = new URLSearchParams({
        fsId,
        title: bayan.title || 'Bayan',
        download: '1',
      });
      if (parsed.shareUrl && isAllowedTeraboxShareUrl(parsed.shareUrl)) {
        params.set('shareUrl', parsed.shareUrl);
      }
      return `/api/terabox/stream?${params.toString()}`;
    }
    return isAllowedTeraboxShareUrl(parsed.shareUrl) ? parsed.shareUrl : null;
  }

  const trimmed = (bayan.audioUrl || '').trim();
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function inferBayanMetadataFromFileName(
  fileName: string,
  defaultSpeaker: string,
  defaultCategoryMy: string,
): {title: string; speaker: string; categoryMy: string} {
  const withoutExt = fileName
    .replace(/\.(mp3|m4a|wav|aac|ogg|opus|flac)$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let title = withoutExt || 'အစ္စလာမ့်ဗယာန်တရားတော်';
  let speaker = defaultSpeaker.trim() || 'အစ္စလာမ့်ဓမ္မကထိက';

  // Split "Title - Speaker" or "Speaker - Title" heuristics when " - " is present
  const dashParts = withoutExt.split(/\s+[-—]\s+/).filter(Boolean);
  if (dashParts.length >= 2) {
    const last = dashParts[dashParts.length - 1];
    if (/^(?:U|Maulana|Mufti|Qari|Alim|Sayadaw|ဦး|မော်လာနာ|မုဖ်သီ|ဟာဂျီ|ဆရာ)/i.test(last)) {
      speaker = last.slice(0, 140);
      title = dashParts.slice(0, -1).join(' - ').slice(0, 220);
    } else if (/^(?:U|Maulana|Mufti|Qari|Alim|Sayadaw|ဦး|မော်လာနာ|မုဖ်သီ|ဟာဂျီ|ဆရာ)/i.test(dashParts[0])) {
      speaker = dashParts[0].slice(0, 140);
      title = dashParts.slice(1).join(' - ').slice(0, 220);
    }
  }

  const lower = withoutExt.toLowerCase();
  let categoryMy = defaultCategoryMy || 'အထွေထွေ ဗယာန်တရားတော်';
  if (/quran|tafsir|ကုရ်အာန်|သဖ်စီ|တဖ်စီ/i.test(lower)) {
    categoryMy = 'ကုရ်အာန်နှင့် သဖ်စီးရ်';
  } else if (/hadith|seerah|sirah|nabi|rasul|ဟဒီး|စီရ|တမန်တော်/i.test(lower)) {
    categoryMy = 'ဟဒီးစ်နှင့် စီရဟ်';
  } else if (/aqeedah|aqidah|iman|tauhid|tawhid|အကီဒ|အီမာန်|သောင်ဟီး/i.test(lower)) {
    categoryMy = 'အကီဒဟ်နှင့် အီမာန်';
  } else if (/fiqh|salah|namaz|zakat|hajj|fast|roza|ဖိကဟ်|နမာဇ်|ဇကား|ဟဂ်ျ|ရိုဇာ/i.test(lower)) {
    categoryMy = 'ဖိကဟ်နှင့် အိဗာဒသ်';
  } else if (/akhlaq|ethics|heart|taqwa|တက္ကဝါ|ကိုယ်ကျင့်|အခ်လာက်|စိတ်/i.test(lower)) {
    categoryMy = 'ကိုယ်ကျင့်တရားနှင့် အခ်လာက်';
  } else if (/family|nikah|youth|parent|မိသားစု|မိဘ|လူငယ်|နိကာ/i.test(lower)) {
    categoryMy = 'မိသားစုနှင့် လူငယ်ရေးရာ';
  } else if (/ramadan|eid|ashura|muharram|shaban|ရမဿွာန်|အီးဒ်|မုဟရ်ရမ်/i.test(lower)) {
    categoryMy = 'ရမဿွာန်နှင့် အခါသမယများ';
  }

  return {title, speaker, categoryMy};
}

export function normalizeBayanKey(title: string): string {
  return title.toLowerCase().replace(/[\s\-_.,:;()[\]]+/g, '').trim();
}
