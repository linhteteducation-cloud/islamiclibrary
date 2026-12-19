import fs from 'node:fs';
import path from 'node:path';
import {Readable} from 'node:stream';
import type {ReadableStream as NodeWebReadableStream} from 'node:stream/web';
import type {Express, NextFunction, Request, Response} from 'express';

const TERABOX_ALLOWED_SUFFIXES = [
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
  'duboxcdn.com',
  'teraboxcdn.com',
  'terabox.app',
  'baidupcs.com',
];

const TERABOX_ACCOUNT_ORIGINS = [
  'https://dm.1024tera.com',
  'https://www.1024tera.com',
  'https://www.terabox.com',
  'https://www.1024terabox.com',
  'https://www.terabox.app',
];

const AUDIO_EXTENSION_MIME_MAP: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
};

const AUDIO_FILE_EXT_REGEX = /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i;
const TERABOX_APP_ID = '250528';
const TERABOX_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export function isAllowedTeraboxHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  return TERABOX_ALLOWED_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  );
}

interface StoredTeraboxSession {
  ndus: string;
}

interface TeraboxDeps {
  dataDir: string;
  verifyAdminRequest: (req: Request) => Promise<{uid: string; email: string}>;
  assertSafeExternalUrl: (
    rawUrl: string,
    hostCheck: (hostname: string) => boolean,
  ) => Promise<URL>;
  getFirebaseConfig: () => {
    apiKey?: string;
    projectId?: string;
    firestoreDatabaseId?: string;
  };
}

export interface ScannedTeraboxAudio {
  fsId: string;
  fileName: string;
  path: string;
  sizeBytes: number;
  sizeLabel: string;
  extension: string;
  dlinkAvailable: boolean;
}

interface ShareContext {
  origin: string;
  surl: string;
  shorturlCandidates: string[];
  jsToken: string;
  uk: string;
  shareid: string;
  sign: string;
  timestamp: string;
  cookies: string;
  folderTitle: string;
}

function formatAudioBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'MP3';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function maskCookieValue(val: string): string {
  if (!val) return '';
  if (val.length <= 10) return '***';
  return `${val.slice(0, 4)}...${val.slice(-4)}`;
}

function sanitizeNdusInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/(?:^|[;\s])ndus=([^;\s\r\n]+)/i);
  const candidate = (match?.[1] || trimmed).replace(/^ndus=/i, '').trim();
  if (!/^[a-zA-Z0-9._~+/=%-]{6,512}$/.test(candidate)) {
    throw Object.assign(
      new Error(
        'TeraBox ndus cookie format မမှန်ကန်ပါ (ndus=... တန်ဖိုးစာသားကိုသာ ထည့်သွင်းပါ)။',
      ),
      {statusCode: 400},
    );
  }
  return candidate;
}

function parseTeraboxShareInput(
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

function extractSurlFromUrl(rawShareUrl: string): string {
  const {shareUrl} = parseTeraboxShareInput(rawShareUrl);
  const parsed = new URL(shareUrl);
  const paramSurl = parsed.searchParams.get('surl')?.trim();
  if (paramSurl && /^[a-zA-Z0-9_-]{4,80}$/.test(paramSurl)) {
    return paramSurl;
  }
  const pathMatch = parsed.pathname.match(/\/s\/([a-zA-Z0-9_-]{4,80})/i);
  if (pathMatch?.[1]) {
    return pathMatch[1];
  }
  throw Object.assign(
    new Error(
      'TeraBox Share Link မှ Share ID (surl) ကို ရှာမတွေ့ပါ (ဥပမာ - https://1024terabox.com/s/1...)။',
    ),
    {statusCode: 400},
  );
}

function extractJsTokenFromHtml(html: string): string {
  const fnMatch = html.match(/fn%28%22([a-fA-F0-9]{16,128})%22%29/);
  if (fnMatch?.[1]) return fnMatch[1];
  const fnRaw = html.match(/fn\(["']([a-fA-F0-9]{16,128})["']\)/);
  if (fnRaw?.[1]) return fnRaw[1];
  const varMatch = html.match(
    /["']?jsToken["']?\s*[:=]\s*["']([a-fA-F0-9]{16,128})["']/i,
  );
  if (varMatch?.[1]) return varMatch[1];
  return '';
}

function extractNumericField(html: string, field: string): string {
  const regex = new RegExp(`["']?${field}["']?\\s*[:=]\\s*["']?(\\d+)["']?`);
  const match = html.match(regex);
  return match?.[1] || '';
}

function extractStringField(html: string, field: string): string {
  const regex = new RegExp(
    `["']?${field}["']?\\s*[:=]\\s*["']([^"'\\\\]{4,200})["']`,
  );
  const match = html.match(regex);
  return match?.[1] || '';
}

function mergeCookieJar(jar: Map<string, string>, res: globalThis.Response): void {
  const setCookies =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [];
  for (const sc of setCookies) {
    const pair = sc.split(';')[0]?.trim();
    const eqIdx = pair?.indexOf('=') ?? -1;
    if (pair && eqIdx > 0) {
      jar.set(pair.slice(0, eqIdx).trim(), pair.slice(eqIdx + 1).trim());
    }
  }
}

function serializeCookieJar(jar: Map<string, string>): string {
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

export function registerTeraboxRoutes(app: Express, deps: TeraboxDeps): void {
  const sessionFilePath = path.join(deps.dataDir, 'terabox-session.json');
  const dlinkCache = new Map<
    string,
    {dlink: string; filename: string; expiresAt: number}
  >();

  function readStoredSession(): StoredTeraboxSession {
    try {
      if (!fs.existsSync(sessionFilePath)) return {ndus: ''};
      const raw = fs.readFileSync(sessionFilePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoredTeraboxSession>;
      return {
        ndus: typeof parsed.ndus === 'string' ? parsed.ndus.trim() : '',
      };
    } catch {
      return {ndus: ''};
    }
  }

  function writeStoredSession(session: StoredTeraboxSession): void {
    fs.mkdirSync(deps.dataDir, {recursive: true, mode: 0o700});
    fs.writeFileSync(sessionFilePath, JSON.stringify(session, null, 2), {
      encoding: 'utf-8',
      mode: 0o600,
    });
  }

  let cachedAccountOrigin = '';
  let cachedAccountOriginExpiresAt = 0;

  function resolveTeraboxNdus(): {
    ndus: string;
    source: 'saved' | 'env' | 'none';
  } {
    const saved = readStoredSession();
    if (saved.ndus) return {ndus: saved.ndus, source: 'saved'};
    const envVal = (process.env.TERABOX_NDUS || '').trim();
    if (envVal) return {ndus: envVal, source: 'env'};
    return {ndus: '', source: 'none'};
  }

  function clearAccountCaches(): void {
    dlinkCache.clear();
    cachedAccountOrigin = '';
    cachedAccountOriginExpiresAt = 0;
  }

  async function resolveAccountOrigin(ndus: string): Promise<string> {
    if (cachedAccountOrigin && cachedAccountOriginExpiresAt > Date.now()) {
      return cachedAccountOrigin;
    }

    for (const origin of TERABOX_ACCOUNT_ORIGINS) {
      try {
        const probeUrl = `${origin}/api/list?app_id=${TERABOX_APP_ID}&web=1&channel=dubox&clienttype=0&dir=%2F&order=name&num=1&page=1`;
        const probe = await safeTeraboxFetch(probeUrl, {
          ndus,
          timeoutMs: 8_000,
        });
        if (!probe.res.ok) {
          await probe.res.body?.cancel().catch(() => {});
          continue;
        }
        const json = (await probe.res.json().catch(() => null)) as {
          errno?: number;
        } | null;
        if (json && json.errno === 0) {
          cachedAccountOrigin = origin;
          cachedAccountOriginExpiresAt = Date.now() + 30 * 60_000;
          return origin;
        }
      } catch {
        // Try next regional TeraBox shard
      }
    }

    return 'https://dm.1024tera.com';
  }

  async function safeTeraboxFetch(
    rawUrl: string,
    options?: {
      method?: 'GET' | 'POST';
      body?: string;
      headers?: Record<string, string>;
      cookieJar?: Map<string, string>;
      ndus?: string;
      rangeHeader?: string;
      accept?: string;
      timeoutMs?: number;
    },
  ): Promise<{res: globalThis.Response; finalUrl: string; jar: Map<string, string>}> {
    let currentUrl = rawUrl;
    const jar = options?.cookieJar ? new Map(options.cookieJar) : new Map<string, string>();
    if (options?.ndus && !jar.has('ndus')) {
      jar.set('ndus', options.ndus);
    }
    const visited = new Set<string>();

    for (let hop = 0; hop < 8; hop += 1) {
      const validated = await deps.assertSafeExternalUrl(
        currentUrl,
        isAllowedTeraboxHost,
      );
      const normalized = validated.toString();
      if (visited.has(normalized)) {
        throw Object.assign(
          new Error('TeraBox redirect loop detected.'),
          {statusCode: 502},
        );
      }
      visited.add(normalized);

      const cookieHeader = serializeCookieJar(jar);
      const method = hop === 0 ? options?.method ?? 'GET' : 'GET';
      const upstream = await fetch(normalized, {
        method,
        redirect: 'manual',
        headers: {
          'User-Agent': TERABOX_USER_AGENT,
          Accept:
            options?.accept ||
            'application/json, text/plain, text/html, */*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          Referer: `${validated.origin}/`,
          ...(cookieHeader ? {Cookie: cookieHeader} : {}),
          ...(options?.rangeHeader ? {Range: options.rangeHeader} : {}),
          ...(hop === 0 ? options?.headers : undefined),
        },
        body: hop === 0 && method === 'POST' ? options?.body : undefined,
        signal: AbortSignal.timeout(options?.timeoutMs ?? 25_000),
      });

      mergeCookieJar(jar, upstream);

      if (upstream.status >= 300 && upstream.status < 400) {
        const loc = upstream.headers.get('location');
        await upstream.body?.cancel().catch(() => {});
        if (!loc) {
          throw Object.assign(
            new Error('TeraBox returned a redirect without location.'),
            {statusCode: 502},
          );
        }
        currentUrl = new URL(loc, validated).toString();
        continue;
      }

      return {res: upstream, finalUrl: normalized, jar};
    }

    throw Object.assign(new Error('TeraBox redirect limit exceeded.'), {
      statusCode: 502,
    });
  }

  async function initShareContext(
    rawShareUrl: string,
    explicitPasscode?: string,
  ): Promise<ShareContext> {
    const parsedShare = parseTeraboxShareInput(rawShareUrl, explicitPasscode);
    const passcode = parsedShare.passcode;
    const validatedInput = await deps.assertSafeExternalUrl(
      parsedShare.shareUrl,
      isAllowedTeraboxHost,
    );
    const {ndus} = resolveTeraboxNdus();

    const pageRes = await safeTeraboxFetch(validatedInput.toString(), {
      ndus,
      accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    });
    const html = await pageRes.res.text();
    const finalParsed = new URL(pageRes.finalUrl);
    const origin = finalParsed.origin;
    const surl = extractSurlFromUrl(pageRes.finalUrl).trim();
    const surlNoOne =
      surl.startsWith('1') && surl.length > 6 ? surl.slice(1) : surl;
    const shorturlCandidates = Array.from(new Set([surl, surlNoOne]));

    if (passcode && passcode.trim()) {
      for (const candidate of shorturlCandidates) {
        const verifyUrl = `${origin}/share/verify?app_id=${TERABOX_APP_ID}&web=1&channel=dubox&clienttype=0&surl=${encodeURIComponent(candidate)}`;
        const verifyRes = await safeTeraboxFetch(verifyUrl, {
          method: 'POST',
          cookieJar: pageRes.jar,
          ndus,
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({pwd: passcode.trim()}).toString(),
        }).catch(() => null);
        if (verifyRes) {
          const json = (await verifyRes.res.json().catch(() => ({}))) as {
            errno?: number;
            randsk?: string;
          };
          for (const [k, v] of verifyRes.jar.entries()) {
            pageRes.jar.set(k, v);
          }
          if (json.randsk) {
            pageRes.jar.set('randsk', json.randsk);
          }
          if (json.errno === 0) break;
        }
      }
    }

    const jsToken = extractJsTokenFromHtml(html);
    let uk = extractNumericField(html, 'uk');
    let shareid = extractNumericField(html, 'shareid');
    let sign = extractStringField(html, 'sign');
    let timestamp = extractNumericField(html, 'timestamp');
    let folderTitle = '';

    // Enrich metadata via shorturlinfo when HTML does not embed shareid/uk/sign directly
    for (const candidate of shorturlCandidates) {
      if (shareid && uk && sign && timestamp) break;
      const infoUrl = `${origin}/api/shorturlinfo?app_id=${TERABOX_APP_ID}&web=1&channel=dubox&clienttype=0&shorturl=${encodeURIComponent(candidate)}&root=1`;
      const infoRes = await safeTeraboxFetch(infoUrl, {
        cookieJar: pageRes.jar,
        ndus,
      }).catch(() => null);
      if (!infoRes || !infoRes.res.ok) {
        await infoRes?.res.body?.cancel().catch(() => {});
        continue;
      }
      const infoJson = (await infoRes.res.json().catch(() => ({}))) as {
        errno?: number;
        uk?: number | string;
        shareid?: number | string;
        sign?: string;
        timestamp?: number | string;
        title?: string;
      };
      if (infoJson.errno === 0) {
        uk = uk || String(infoJson.uk ?? '');
        shareid = shareid || String(infoJson.shareid ?? '');
        sign = sign || String(infoJson.sign ?? '');
        timestamp = timestamp || String(infoJson.timestamp ?? '');
        folderTitle = folderTitle || String(infoJson.title ?? '');
      }
    }

    return {
      origin,
      surl,
      shorturlCandidates,
      jsToken,
      uk,
      shareid,
      sign,
      timestamp,
      cookies: serializeCookieJar(pageRes.jar),
      folderTitle,
    };
  }

  interface TeraboxRawEntry {
    fs_id?: number | string;
    server_filename?: string;
    path?: string;
    size?: number | string;
    isdir?: number | string;
    dlink?: string;
  }

  interface ShareListResponse {
    errno?: number;
    errmsg?: string;
    title?: string;
    uk?: number | string;
    share_id?: number | string;
    shareid?: number | string;
    sign?: string;
    timestamp?: number | string;
    list?: TeraboxRawEntry[];
  }

  async function fetchShareListEntries(
    ctx: ShareContext,
    dirPath?: string,
    page = 1,
  ): Promise<ShareListResponse> {
    const cookieJar = new Map<string, string>();
    for (const pair of ctx.cookies.split(';')) {
      const idx = pair.indexOf('=');
      if (idx > 0) {
        cookieJar.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
      }
    }
    const {ndus} = resolveTeraboxNdus();

    let lastErrMsg = 'TeraBox share link မှ ဖိုင်စာရင်း ရယူ၍ မရပါ။';

    for (const shorturl of ctx.shorturlCandidates) {
      const params = new URLSearchParams({
        app_id: TERABOX_APP_ID,
        web: '1',
        channel: 'dubox',
        clienttype: '0',
        shorturl,
        page: String(page),
        num: '200',
        by: 'name',
        order: 'asc',
      });
      if (ctx.jsToken) params.set('jsToken', ctx.jsToken);
      if (dirPath) {
        params.set('dir', dirPath);
        params.set('root', '0');
      } else {
        params.set('root', '1');
      }

      const listUrl = `${ctx.origin}/share/list?${params.toString()}`;
      const resWrap = await safeTeraboxFetch(listUrl, {
        cookieJar,
        ndus,
      }).catch(() => null);
      if (!resWrap) continue;
      if (!resWrap.res.ok) {
        await resWrap.res.body?.cancel().catch(() => {});
        continue;
      }

      const json = (await resWrap.res.json().catch(() => null)) as ShareListResponse | null;
      if (!json) continue;
      if (json.errno === 0) {
        if (!ctx.uk && json.uk) ctx.uk = String(json.uk);
        if (!ctx.shareid && (json.shareid || json.share_id)) {
          ctx.shareid = String(json.shareid || json.share_id);
        }
        if (!ctx.sign && json.sign) ctx.sign = String(json.sign);
        if (!ctx.timestamp && json.timestamp) ctx.timestamp = String(json.timestamp);
        if (!ctx.folderTitle && json.title) ctx.folderTitle = String(json.title);
        return json;
      }
      if (json.errno === -9 || json.errno === -62) {
        lastErrMsg =
          'ဤ TeraBox Share Link သည် Passcode လိုအပ်နေပါသည် (သို့) သက်တမ်းကုန်နေပါသည်။';
      } else if (json.errno === 400141 || json.errno === -12) {
        lastErrMsg =
          'TeraBox စစ်ဆေးမှု (Verification) လိုအပ်နေပါသည်။ Admin Panel ထဲတွင် TeraBox `ndus` session cookie ထည့်သွင်းပြီး ထပ်မံစမ်းသပ်ပါ။';
      } else if (json.errmsg) {
        lastErrMsg = `TeraBox error (${json.errno}): ${json.errmsg}`;
      }
    }

    throw Object.assign(new Error(lastErrMsg), {statusCode: 422});
  }

  async function scanShareAudioFiles(
    shareUrl: string,
    passcode?: string,
  ): Promise<{ctx: ShareContext; items: ScannedTeraboxAudio[]}> {
    const ctx = await initShareContext(shareUrl, passcode);
    const items: ScannedTeraboxAudio[] = [];
    const seenFsIds = new Set<string>();
    const dirsToScan: Array<{dir?: string; depth: number}> = [{depth: 0}];
    const visitedDirs = new Set<string>();

    while (dirsToScan.length > 0 && items.length < 300) {
      const next = dirsToScan.shift()!;
      const dirKey = next.dir ?? '__ROOT__';
      if (visitedDirs.has(dirKey)) continue;
      visitedDirs.add(dirKey);

      const listData = await fetchShareListEntries(ctx, next.dir, 1);
      const entries = Array.isArray(listData.list) ? listData.list : [];

      for (const entry of entries) {
        const isDir = String(entry.isdir ?? '0') === '1';
        const fileName = String(entry.server_filename || '').trim();
        const entryPath = String(entry.path || fileName).trim();
        const fsId = String(entry.fs_id ?? '').trim();

        if (isDir) {
          if (next.depth < 3 && entryPath && dirsToScan.length < 30) {
            dirsToScan.push({dir: entryPath, depth: next.depth + 1});
          }
          continue;
        }

        const extMatch = fileName.match(AUDIO_FILE_EXT_REGEX);
        if (!extMatch || !fsId || seenFsIds.has(fsId)) continue;
        seenFsIds.add(fsId);

        const sizeBytes = Math.max(0, Number(entry.size) || 0);
        const ext = extMatch[1].toLowerCase();
        items.push({
          fsId,
          fileName,
          path: entryPath,
          sizeBytes,
          sizeLabel: formatAudioBytes(sizeBytes),
          extension: ext,
          dlinkAvailable: Boolean(entry.dlink),
        });
      }
    }

    return {ctx, items};
  }

  async function scanAccountAudioFiles(
    rawDirPath: string,
  ): Promise<{dirPath: string; items: ScannedTeraboxAudio[]}> {
    const {ndus} = resolveTeraboxNdus();
    if (!ndus) {
      throw Object.assign(
        new Error(
          'TeraBox Account Folder Scan ပြုလုပ်ရန် TeraBox `ndus` cookie ကို အရင်သိမ်းဆည်းပါ (သို့မဟုတ် TeraBox Share Link Mode ကို ရွေးချယ်ပါ)။',
        ),
        {statusCode: 400},
      );
    }

    const normalizedStart = rawDirPath.trim().startsWith('/')
      ? rawDirPath.trim()
      : `/${rawDirPath.trim()}`;
    const startDir = normalizedStart.replace(/\/+/g, '/') || '/';

    const items: ScannedTeraboxAudio[] = [];
    const seenFsIds = new Set<string>();
    const dirsToScan: Array<{dir: string; depth: number}> = [
      {dir: startDir, depth: 0},
    ];
    const visited = new Set<string>();

    const accountOrigin = await resolveAccountOrigin(ndus);

    while (dirsToScan.length > 0 && items.length < 300) {
      const next = dirsToScan.shift()!;
      if (visited.has(next.dir)) continue;
      visited.add(next.dir);

      const url = `${accountOrigin}/api/list?app_id=${TERABOX_APP_ID}&web=1&channel=dubox&clienttype=0&dir=${encodeURIComponent(
        next.dir,
      )}&order=name&num=200&page=1`;
      const resWrap = await safeTeraboxFetch(url, {ndus});
      if (!resWrap.res.ok) {
        await resWrap.res.body?.cancel().catch(() => {});
        throw Object.assign(
          new Error(
            `TeraBox Account API returned HTTP ${resWrap.res.status}.`,
          ),
          {statusCode: 502},
        );
      }
      const json = (await resWrap.res.json().catch(() => null)) as {
        errno?: number;
        list?: TeraboxRawEntry[];
      } | null;

      if (!json || (json.errno !== 0 && json.errno !== undefined)) {
        cachedAccountOrigin = '';
        cachedAccountOriginExpiresAt = 0;
        throw Object.assign(
          new Error(
            `TeraBox Account session မမှန်ကန်ပါ (errno: ${json?.errno ?? 'unknown'})။ ndus cookie အသစ် ပြန်ထည့်ပါ။`,
          ),
          {statusCode: 401},
        );
      }

      const entries = Array.isArray(json.list) ? json.list : [];
      for (const entry of entries) {
        const isDir = String(entry.isdir ?? '0') === '1';
        const fileName = String(entry.server_filename || '').trim();
        const entryPath = String(entry.path || fileName).trim();
        const fsId = String(entry.fs_id ?? '').trim();

        if (isDir) {
          if (next.depth < 2 && entryPath && dirsToScan.length < 25) {
            dirsToScan.push({dir: entryPath, depth: next.depth + 1});
          }
          continue;
        }

        const extMatch = fileName.match(AUDIO_FILE_EXT_REGEX);
        if (!extMatch || !fsId || seenFsIds.has(fsId)) continue;
        seenFsIds.add(fsId);

        const sizeBytes = Math.max(0, Number(entry.size) || 0);
        items.push({
          fsId,
          fileName,
          path: entryPath,
          sizeBytes,
          sizeLabel: formatAudioBytes(sizeBytes),
          extension: extMatch[1].toLowerCase(),
          dlinkAvailable: true,
        });
      }
    }

    return {dirPath: startDir, items};
  }

  async function resolveShareDlink(
    rawShareUrl: string,
    fsId: string,
    explicitPasscode?: string,
  ): Promise<{dlink: string; filename: string}> {
    const parsedShare = parseTeraboxShareInput(rawShareUrl, explicitPasscode);
    const shareUrl = parsedShare.shareUrl;
    const passcode = parsedShare.passcode;
    const cacheKey = `share|${shareUrl}|${fsId}`;
    const cached = dlinkCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {dlink: cached.dlink, filename: cached.filename};
    }

    const ctx = await initShareContext(shareUrl, passcode);
    const {ndus} = resolveTeraboxNdus();
    const cookieJar = new Map<string, string>();
    for (const pair of ctx.cookies.split(';')) {
      const idx = pair.indexOf('=');
      if (idx > 0) {
        cookieJar.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
      }
    }

    // Walk share folders briefly to find target entry (and direct dlink if already present)
    let matchedEntry: TeraboxRawEntry | null = null;
    const dirsToSearch: Array<{dir?: string; depth: number}> = [{depth: 0}];
    const visitedDirs = new Set<string>();

    while (dirsToSearch.length > 0 && !matchedEntry) {
      const next = dirsToSearch.shift()!;
      const key = next.dir ?? '__ROOT__';
      if (visitedDirs.has(key)) continue;
      visitedDirs.add(key);

      const listData = await fetchShareListEntries(ctx, next.dir, 1);
      const entries = Array.isArray(listData.list) ? listData.list : [];
      for (const entry of entries) {
        if (String(entry.fs_id ?? '').trim() === fsId) {
          matchedEntry = entry;
          break;
        }
        if (
          String(entry.isdir ?? '0') === '1' &&
          next.depth < 3 &&
          entry.path &&
          dirsToSearch.length < 30
        ) {
          dirsToSearch.push({dir: String(entry.path), depth: next.depth + 1});
        }
      }
    }

    const resolvedName = String(
      matchedEntry?.server_filename || `Bayan_${fsId}.mp3`,
    ).trim();

    if (matchedEntry?.dlink) {
      await deps.assertSafeExternalUrl(matchedEntry.dlink, isAllowedTeraboxHost);
      dlinkCache.set(cacheKey, {
        dlink: matchedEntry.dlink,
        filename: resolvedName,
        expiresAt: Date.now() + 8 * 60_000,
      });
      return {dlink: matchedEntry.dlink, filename: resolvedName};
    }

    if (ctx.shareid && ctx.uk && ctx.sign && ctx.timestamp) {
      const dlParams = new URLSearchParams({
        app_id: TERABOX_APP_ID,
        web: '1',
        channel: 'dubox',
        clienttype: '0',
        uk: ctx.uk,
        shareid: ctx.shareid,
        sign: ctx.sign,
        timestamp: ctx.timestamp,
        fid_list: `[${fsId}]`,
        primaryid: ctx.shareid,
      });
      if (ctx.jsToken) dlParams.set('jsToken', ctx.jsToken);

      const dlUrl = `${ctx.origin}/share/download?${dlParams.toString()}`;
      const dlRes = await safeTeraboxFetch(dlUrl, {
        cookieJar,
        ndus,
      });
      const dlJson = (await dlRes.res.json().catch(() => null)) as {
        errno?: number;
        dlink?: string;
        list?: Array<{dlink?: string}>;
      } | null;

      const candidateDlink =
        dlJson?.dlink || dlJson?.list?.[0]?.dlink || '';
      if (dlJson?.errno === 0 && candidateDlink) {
        await deps.assertSafeExternalUrl(candidateDlink, isAllowedTeraboxHost);
        dlinkCache.set(cacheKey, {
          dlink: candidateDlink,
          filename: resolvedName,
          expiresAt: Date.now() + 8 * 60_000,
        });
        return {dlink: candidateDlink, filename: resolvedName};
      }
    }

    throw Object.assign(
      new Error(
        'TeraBox မှ MP3 Audio stream link ရယူ၍ မရနိုင်ပါ (Share link သို့မဟုတ် TeraBox ndus session cookie ကို စစ်ဆေးပါ)။',
      ),
      {statusCode: 502},
    );
  }

  async function isAuthorizedAccountFsId(
    req: Request,
    fsId: string,
  ): Promise<boolean> {
    // Allow authenticated Admins immediately
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      try {
        await deps.verifyAdminRequest(req);
        return true;
      } catch {
        // Fall through to published check
      }
    }

    // Verify via Firestore REST that a published Bayan actually references this fsId
    const cfg = deps.getFirebaseConfig();
    if (!cfg.projectId || !cfg.firestoreDatabaseId) return false;
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId,
    )}/databases/${encodeURIComponent(
      cfg.firestoreDatabaseId,
    )}/documents:runQuery`;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          structuredQuery: {
            from: [{collectionId: 'bayans'}],
            where: {
              compositeFilter: {
                op: 'AND',
                filters: [
                  {
                    fieldFilter: {
                      field: {fieldPath: 'published'},
                      op: 'EQUAL',
                      value: {booleanValue: true},
                    },
                  },
                  {
                    fieldFilter: {
                      field: {fieldPath: 'teraboxFsId'},
                      op: 'EQUAL',
                      value: {stringValue: fsId},
                    },
                  },
                ],
              },
            },
            limit: 1,
          },
        }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) return false;
      const rows = (await res.json()) as Array<{document?: {name?: string}}>;
      return rows.some((r) => Boolean(r.document?.name));
    } catch {
      return false;
    }
  }

  async function resolveAccountDlink(
    fsId: string,
  ): Promise<{dlink: string; filename: string}> {
    const cacheKey = `acct|${fsId}`;
    const cached = dlinkCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {dlink: cached.dlink, filename: cached.filename};
    }

    const {ndus} = resolveTeraboxNdus();
    if (!ndus) {
      throw Object.assign(
        new Error('TeraBox session cookie မရှိသေးပါ။'),
        {statusCode: 503},
      );
    }

    const preferredOrigin = await resolveAccountOrigin(ndus);
    const originsToTry = Array.from(
      new Set([preferredOrigin, ...TERABOX_ACCOUNT_ORIGINS]),
    );

    for (const origin of originsToTry) {
      try {
        const metaUrl = `${origin}/api/filemetas?app_id=${TERABOX_APP_ID}&web=1&channel=dubox&clienttype=0&dlink=1&fsids=${encodeURIComponent(
          `[${fsId}]`,
        )}`;
        const metaRes = await safeTeraboxFetch(metaUrl, {
          ndus,
          timeoutMs: 12_000,
        });
        if (!metaRes.res.ok) {
          await metaRes.res.body?.cancel().catch(() => {});
          continue;
        }
        const metaJson = (await metaRes.res.json().catch(() => null)) as {
          errno?: number;
          info?: Array<{
            dlink?: string;
            filename?: string;
            server_filename?: string;
          }>;
        } | null;

        const info = metaJson?.info?.[0];
        if (metaJson?.errno === 0 && info?.dlink) {
          await deps.assertSafeExternalUrl(info.dlink, isAllowedTeraboxHost);
          cachedAccountOrigin = origin;
          cachedAccountOriginExpiresAt = Date.now() + 30 * 60_000;
          const filename = String(
            info.server_filename || info.filename || `Bayan_${fsId}.mp3`,
          ).trim();
          dlinkCache.set(cacheKey, {
            dlink: info.dlink,
            filename,
            expiresAt: Date.now() + 8 * 60_000,
          });
          return {dlink: info.dlink, filename};
        }
      } catch {
        // Try next regional TeraBox shard
      }
    }

    throw Object.assign(
      new Error('TeraBox Account မှ MP3 Audio ဖိုင်ကို ရယူ၍ မရပါ။'),
      {statusCode: 502},
    );
  }

  // ---------- Express Routes ----------

  app.get(
    '/api/terabox/status',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        await deps.verifyAdminRequest(req);
        const {ndus, source} = resolveTeraboxNdus();
        res.json({
          ndusConfigured: Boolean(ndus),
          ndusSource: source,
          maskedNdus: maskCookieValue(ndus),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  app.post(
    '/api/terabox/config',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        await deps.verifyAdminRequest(req);
        const rawNdus =
          typeof req.body?.ndus === 'string' ? req.body.ndus : '';
        const cleanNdus = sanitizeNdusInput(rawNdus);
        if (!cleanNdus) {
          throw Object.assign(
            new Error('TeraBox ndus cookie တန်ဖိုး ထည့်သွင်းပါ။'),
            {statusCode: 400},
          );
        }

        writeStoredSession({ndus: cleanNdus});
        clearAccountCaches();

        res.json({
          ndusConfigured: true,
          ndusSource: 'saved',
          maskedNdus: maskCookieValue(cleanNdus),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  app.delete(
    '/api/terabox/config',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        await deps.verifyAdminRequest(req);
        writeStoredSession({ndus: ''});
        clearAccountCaches();
        const {ndus, source} = resolveTeraboxNdus();
        res.json({
          ndusConfigured: Boolean(ndus),
          ndusSource: source,
          maskedNdus: maskCookieValue(ndus),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  app.post(
    '/api/terabox/scan',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        await deps.verifyAdminRequest(req);
        const mode = req.body?.mode === 'account' ? 'account' : 'share';

        if (mode === 'account') {
          const dirPath =
            typeof req.body?.dirPath === 'string' ? req.body.dirPath : '/';
          const scanned = await scanAccountAudioFiles(dirPath);
          res.json({
            ok: true,
            mode: 'account',
            dirPath: scanned.dirPath,
            folderTitle: scanned.dirPath,
            count: scanned.items.length,
            items: scanned.items,
          });
          return;
        }

        const rawShareInput =
          typeof req.body?.shareUrl === 'string'
            ? req.body.shareUrl.trim()
            : '';
        const explicitPasscode =
          typeof req.body?.passcode === 'string'
            ? req.body.passcode.trim().slice(0, 16)
            : '';
        const parsedShare = parseTeraboxShareInput(
          rawShareInput,
          explicitPasscode,
        );

        if (!parsedShare.shareUrl) {
          throw Object.assign(
            new Error('TeraBox Share Link URL ထည့်သွင်းပါ။'),
            {statusCode: 400},
          );
        }

        const scanned = await scanShareAudioFiles(
          parsedShare.shareUrl,
          parsedShare.passcode,
        );
        res.json({
          ok: true,
          mode: 'share',
          shareUrl: parsedShare.shareUrl,
          shareId: scanned.ctx.shareid,
          uk: scanned.ctx.uk,
          folderTitle: scanned.ctx.folderTitle || 'TeraBox Shared Audio Folder',
          count: scanned.items.length,
          items: scanned.items,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  app.get(
    '/api/terabox/stream',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const fsId =
          typeof req.query.fsId === 'string' ? req.query.fsId.trim() : '';
        const rawShareUrl =
          typeof req.query.shareUrl === 'string'
            ? req.query.shareUrl.trim()
            : '';
        const rawTitle =
          typeof req.query.title === 'string' ? req.query.title.trim() : '';
        const isDownload = req.query.download === '1';

        if (!/^[0-9]{1,64}$/.test(fsId)) {
          throw Object.assign(
            new Error('Invalid TeraBox fsId parameter.'),
            {statusCode: 400},
          );
        }

        const parsedShare = rawShareUrl
          ? parseTeraboxShareInput(rawShareUrl)
          : {shareUrl: '', passcode: ''};
        const shareUrl = parsedShare.shareUrl;
        const {ndus} = resolveTeraboxNdus();

        const isAuthorized = await isAuthorizedAccountFsId(req, fsId);
        let resolved: {dlink: string; filename: string};
        let usedAccountMode = false;

        // Prefer authenticated filemetas for published Bayans (or Admin) to avoid TeraBox verify_v2 on share downloads
        if (isAuthorized && ndus) {
          try {
            resolved = await resolveAccountDlink(fsId);
            usedAccountMode = true;
          } catch (acctErr) {
            if (!shareUrl) {
              throw acctErr;
            }
            await deps.assertSafeExternalUrl(shareUrl, isAllowedTeraboxHost);
            resolved = await resolveShareDlink(
              shareUrl,
              fsId,
              parsedShare.passcode,
            );
          }
        } else if (shareUrl) {
          await deps.assertSafeExternalUrl(shareUrl, isAllowedTeraboxHost);
          resolved = await resolveShareDlink(
            shareUrl,
            fsId,
            parsedShare.passcode,
          );
        } else {
          if (!isAuthorized) {
            throw Object.assign(
              new Error('Forbidden: Track is not published.'),
              {statusCode: 403},
            );
          }
          resolved = await resolveAccountDlink(fsId);
          usedAccountMode = true;
        }

        const cacheKey = usedAccountMode
          ? `acct|${fsId}`
          : `share|${shareUrl}|${fsId}`;

        const rangeHeader =
          typeof req.headers.range === 'string' &&
          /^bytes=\d*-\d*$/i.test(req.headers.range.trim())
            ? req.headers.range.trim()
            : undefined;

        const attemptStream = async (dlinkUrl: string) =>
          safeTeraboxFetch(dlinkUrl, {
            ndus,
            rangeHeader,
            accept: 'audio/*,*/*;q=0.8',
            timeoutMs: 45_000,
          });

        let streamRes: Awaited<ReturnType<typeof attemptStream>>;
        try {
          streamRes = await attemptStream(resolved.dlink);
          if (!streamRes.res.ok && streamRes.res.status !== 206) {
            await streamRes.res.body?.cancel().catch(() => {});
            dlinkCache.delete(cacheKey);
            const fresh = usedAccountMode
              ? await resolveAccountDlink(fsId)
              : await resolveShareDlink(shareUrl, fsId, parsedShare.passcode);
            streamRes = await attemptStream(fresh.dlink);
          }
        } catch (err) {
          dlinkCache.delete(cacheKey);
          throw err;
        }

        if (!streamRes.res.ok && streamRes.res.status !== 206) {
          await streamRes.res.body?.cancel().catch(() => {});
          throw Object.assign(
            new Error(
              `TeraBox audio upstream returned HTTP ${streamRes.res.status}.`,
            ),
            {statusCode: 502},
          );
        }

        const upstreamContentType = (
          streamRes.res.headers.get('content-type') || ''
        )
          .split(';')[0]
          .trim()
          .toLowerCase();
        if (
          upstreamContentType === 'text/html' ||
          upstreamContentType === 'application/json' ||
          upstreamContentType === 'application/xhtml+xml'
        ) {
          await streamRes.res.body?.cancel().catch(() => {});
          dlinkCache.delete(cacheKey);
          throw Object.assign(
            new Error(
              'TeraBox stream returned an error page instead of audio bytes.',
            ),
            {statusCode: 502},
          );
        }

        const extMatch = resolved.filename.match(/\.([a-z0-9]{2,5})$/i);
        const ext = extMatch?.[1]?.toLowerCase() || 'mp3';
        const fallbackMime = AUDIO_EXTENSION_MIME_MAP[ext] || 'audio/mpeg';
        const contentType = upstreamContentType.startsWith('audio/')
          ? upstreamContentType
          : fallbackMime;

        const cleanTitle = (
          rawTitle || resolved.filename || `Bayan_${fsId}.${ext}`
        )
          .replace(/[\\/:*?"<>|\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 120);
        const downloadFilename = cleanTitle.toLowerCase().endsWith(`.${ext}`)
          ? cleanTitle
          : `${cleanTitle}.${ext}`;
        const asciiStem = cleanTitle
          .replace(/[^\x20-\x7E]/g, '')
          .replace(/["\\]/g, '')
          .replace(/\.+$/, '')
          .trim();
        const asciiFilename = asciiStem
          ? asciiStem.toLowerCase().endsWith(`.${ext}`)
            ? asciiStem
            : `${asciiStem}.${ext}`
          : `MML_Bayan_${fsId.slice(0, 8)}.${ext}`;

        res.status(streamRes.res.status === 206 ? 206 : 200);
        res.setHeader('Content-Type', contentType);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.setHeader(
          'Access-Control-Expose-Headers',
          'Content-Range, Content-Length, Accept-Ranges',
        );

        const contentRange = streamRes.res.headers.get('content-range');
        if (contentRange) {
          res.setHeader('Content-Range', contentRange);
        }
        const contentLength = streamRes.res.headers.get('content-length');
        if (contentLength && /^\d+$/.test(contentLength)) {
          res.setHeader('Content-Length', contentLength);
        }
        if (isDownload) {
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(downloadFilename)}`,
          );
        }

        if (req.method === 'HEAD' || !streamRes.res.body) {
          await streamRes.res.body?.cancel().catch(() => {});
          res.end();
          return;
        }

        const nodeStream = Readable.fromWeb(
          streamRes.res.body as unknown as NodeWebReadableStream<Uint8Array>,
        );
        nodeStream.on('error', () => {
          if (!res.headersSent) {
            res.status(502).end();
          } else if (!res.writableEnded) {
            res.end();
          }
        });
        res.on('close', () => {
          if (!res.writableEnded) {
            nodeStream.destroy();
          }
        });
        nodeStream.pipe(res);
      } catch (err) {
        next(err);
      }
    },
  );
}
