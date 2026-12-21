import fs from 'node:fs';
import { getCachePath, getConfigDir } from './config.js';
import type { Suggestion, VerificationMeta } from './schema.js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const STALE_DAYS_THRESHOLD = 730; // ~2 years
const FETCH_TIMEOUT_MS = 4000;

export type FetchLike = (
  input: string | URL,
  init?: RequestInit
) => Promise<Response>;

interface CacheEntry {
  timestamp: number;
  data: VerificationMeta;
}

type CacheStore = Record<string, CacheEntry>;

let memoryCache: CacheStore | null = null;

function loadCache(): CacheStore {
  if (memoryCache) return memoryCache;
  try {
    const cachePath = getCachePath();
    if (fs.existsSync(cachePath)) {
      const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf-8')) as CacheStore;
      memoryCache = parsed ?? {};
      return memoryCache;
    }
  } catch {
    // Ignore unreadable cache
  }
  memoryCache = {};
  return memoryCache;
}

function persistCache(store: CacheStore): void {
  memoryCache = store;
  try {
    fs.mkdirSync(getConfigDir(), { recursive: true });
    fs.writeFileSync(getCachePath(), JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // Cache persistence is best-effort
  }
}

export function clearRegistryCache(): void {
  memoryCache = {};
}

export function extractGithubSlug(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  const cleaned = rawUrl
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/^ssh:\/\/git@github\.com\//, 'https://github.com/')
    .replace(/^git@github\.com:/, 'https://github.com/')
    .replace(/\.git$/, '');

  const match = cleaned.match(/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/i);
  if (match && match[1]) {
    return match[1];
  }

  // Already owner/repo format
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(rawUrl.trim())) {
    return rawUrl.trim();
  }
  return undefined;
}

interface NpmResult {
  found: boolean;
  networkError?: boolean;
  version?: string;
  description?: string;
  license?: string;
  repoSlug?: string;
  weeklyDownloads?: number;
}

export async function fetchNpmInfo(
  pkgName: string,
  fetchFn: FetchLike = fetch
): Promise<NpmResult> {
  const encoded = encodeURIComponent(pkgName);
  try {
    const [pkgRes, dlRes] = await Promise.all([
      fetchFn(`https://registry.npmjs.org/${encoded}/latest`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { Accept: 'application/json' },
      }),
      fetchFn(`https://api.npmjs.org/downloads/point/last-week/${encoded}`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { Accept: 'application/json' },
      }).catch(() => null),
    ]);

    if (pkgRes.status === 404) {
      return { found: false };
    }
    if (!pkgRes.ok) {
      return { found: false, networkError: true };
    }

    const pkgData = (await pkgRes.json()) as {
      version?: string;
      description?: string;
      license?: string | { type?: string };
      repository?: string | { url?: string };
    };

    let weeklyDownloads: number | undefined;
    if (dlRes && dlRes.ok) {
      const dlData = (await dlRes.json()) as { downloads?: number };
      if (typeof dlData.downloads === 'number') {
        weeklyDownloads = dlData.downloads;
      }
    }

    const repoUrl =
      typeof pkgData.repository === 'string'
        ? pkgData.repository
        : pkgData.repository?.url;

    const license =
      typeof pkgData.license === 'string'
        ? pkgData.license
        : pkgData.license?.type;

    return {
      found: true,
      version: pkgData.version,
      description: pkgData.description,
      license,
      repoSlug: extractGithubSlug(repoUrl),
      weeklyDownloads,
    };
  } catch {
    return { found: false, networkError: true };
  }
}

interface GithubResult {
  found: boolean;
  networkError?: boolean;
  stars?: number;
  license?: string;
  lastPush?: string;
  archived?: boolean;
  url?: string;
  description?: string;
}

export async function fetchGithubInfo(
  repoSlug: string,
  githubToken?: string,
  fetchFn: FetchLike = fetch
): Promise<GithubResult> {
  const slug = extractGithubSlug(repoSlug);
  if (!slug) return { found: false };

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'promptforge-cli',
  };
  if (githubToken) {
    headers.Authorization = `Bearer ${githubToken}`;
  }

  try {
    const res = await fetchFn(`https://api.github.com/repos/${slug}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers,
    });

    if (res.status === 404) {
      return { found: false };
    }
    if (!res.ok) {
      return { found: false, networkError: true };
    }

    const data = (await res.json()) as {
      stargazers_count?: number;
      pushed_at?: string;
      archived?: boolean;
      html_url?: string;
      description?: string;
      license?: { spdx_id?: string } | null;
    };

    return {
      found: true,
      stars: data.stargazers_count,
      lastPush: data.pushed_at,
      archived: Boolean(data.archived),
      url: data.html_url,
      description: data.description,
      license:
        data.license?.spdx_id && data.license.spdx_id !== 'NOASSERTION'
          ? data.license.spdx_id
          : undefined,
    };
  } catch {
    return { found: false, networkError: true };
  }
}

export interface VerifyOptions {
  githubToken?: string;
  fetchFn?: FetchLike;
  bypassCache?: boolean;
}

export async function verifyPackageOrRepo(
  input: { npm?: string; repo?: string },
  options: VerifyOptions = {}
): Promise<VerificationMeta> {
  const { githubToken, fetchFn = fetch, bypassCache = false } = options;

  if (!input.npm && !input.repo) {
    return { status: 'skipped' };
  }

  const cacheKey = `${input.npm ?? ''}|${input.repo ?? ''}`;
  const store = loadCache();
  if (!bypassCache && store[cacheKey]) {
    const age = Date.now() - store[cacheKey].timestamp;
    if (age < CACHE_TTL_MS) {
      return store[cacheKey].data;
    }
  }

  let npmRes: NpmResult | null = null;
  if (input.npm) {
    npmRes = await fetchNpmInfo(input.npm, fetchFn);
  }

  const targetRepo = input.repo ?? npmRes?.repoSlug;
  let ghRes: GithubResult | null = null;
  if (targetRepo) {
    ghRes = await fetchGithubInfo(targetRepo, githubToken, fetchFn);
  }

  const anyFound = Boolean(npmRes?.found || ghRes?.found);
  const anyNetworkError = Boolean(npmRes?.networkError || ghRes?.networkError);

  if (!anyFound) {
    if (anyNetworkError) {
      return {
        status: 'skipped',
        warning: 'Ağ bağlantısı veya API limiti nedeniyle doğrulanamadı',
      };
    }
    return {
      status: 'unverified',
      warning: 'npm veya GitHub üzerinde bulunamadı (olası AI halüsinasyonu)',
    };
  }

  let warning: string | undefined;
  if (ghRes?.archived) {
    warning = 'Bu GitHub reposu arşivlenmiş (bakımı durdurulmuş)';
  } else if (ghRes?.lastPush) {
    const daysSincePush =
      (Date.now() - new Date(ghRes.lastPush).getTime()) / (1000 * 60 * 60 * 24);
    if (daysSincePush > STALE_DAYS_THRESHOLD) {
      warning = '2 yıldan uzun süredir güncellenmemiş';
    }
  }

  const meta: VerificationMeta = {
    status: warning ? 'warning' : 'verified',
    npmVersion: npmRes?.version,
    npmWeeklyDownloads: npmRes?.weeklyDownloads,
    npmDescription: npmRes?.description ?? ghRes?.description,
    githubStars: ghRes?.stars,
    githubLicense: ghRes?.license ?? npmRes?.license,
    githubLastPush: ghRes?.lastPush,
    githubArchived: ghRes?.archived,
    githubUrl: ghRes?.url ?? (targetRepo ? `https://github.com/${targetRepo}` : undefined),
    warning,
  };

  store[cacheKey] = { timestamp: Date.now(), data: meta };
  persistCache(store);
  return meta;
}

export async function verifySuggestions(
  suggestions: Suggestion[],
  options: VerifyOptions = {}
): Promise<Suggestion[]> {
  const verified = await Promise.all(
    suggestions.map(async (item) => {
      if (item.meta && item.meta.status === 'verified' && !options.bypassCache) {
        return item;
      }
      if (!item.npm && !item.repo) {
        return { ...item, meta: { status: 'skipped' as const } };
      }
      const meta = await verifyPackageOrRepo(
        { npm: item.npm, repo: item.repo },
        options
      );
      return { ...item, meta };
    })
  );

  // Filter out confirmed non-existent (404) packages so hallucinations never pollute choices
  return verified.filter((s) => s.meta?.status !== 'unverified');
}

export function formatNumberCompact(num?: number): string {
  if (num === undefined || num === null) return '-';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
  return String(num);
}

export function formatRelativeTime(isoDate?: string): string {
  if (!isoDate) return '-';
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (days < 1) return 'bugün';
  if (days === 1) return 'dün';
  if (days < 30) return `${days} gün önce`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} ay önce`;
  const years = Math.floor(months / 12);
  return `${years} yıl önce`;
}

const TR_TO_EN_TOPIC_MAP: Array<[RegExp, string]> = [
  [/veritaban[ıi]|database|sql/i, 'database orm'],
  [/veri\s*görsel|grafik|chart/i, 'data visualization'],
  [/veri\s*analiz|veri|data|analitik|istatistik|dashboard/i, 'data analytics'],
  [/randevu|kuaför|berber|klinik|takvim/i, 'booking calendar'],
  [/pdf|not|öğrenci|özet|sınav|eğitim|kurs/i, 'pdf ai'],
  [/e-?ticaret|mağaza|sepet|ürün|satış/i, 'ecommerce'],
  [/stok|fatura|muhasebe|saas|işletme/i, 'invoice inventory'],
  [/sohbet|mesaj|chat/i, 'realtime chat'],
  [/yapay\s*zeka|ai|llm|ajan|prompt/i, 'ai agent'],
  [/mobil|ios|android/i, 'react-native'],
  [/harita|konum|teslimat/i, 'maps geolocation'],
  [/ödeme|abonelik|finans|bütçe/i, 'stripe payment'],
  [/giriş|üyelik|yetki|auth|kimlik/i, 'authentication'],
  [/arayüz|tasarım|bileşen|ui|tema/i, 'ui components'],
  [/görev|todo|kanban|proje\s*yönetim/i, 'task management'],
  [/dosya|yükle|medya|resim/i, 'file upload'],
  [/oyun|game/i, 'game engine'],
  [/bot|otomasyon|telegram|discord/i, 'automation bot'],
  [/blog|içerik|cms/i, 'cms blog'],
];

/**
 * Checks whether a GitHub description is readable Latin/Turkish text (filters CJK/noise spam).
 */
export function isReadableLatinDescription(desc?: string | null): boolean {
  if (!desc || desc.trim().length < 8) return false;
  // Reject descriptions dominated by CJK/non-Latin characters
  const cjkMatches = desc.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g);
  if (cjkMatches && cjkMatches.length > 4) return false;
  return true;
}

/**
 * Converts a Turkish or English app idea into a concise English GitHub search query.
 */
export function buildGithubSearchQuery(idea: string): string {
  const matchedTopics: string[] = [];
  for (const [pattern, enTerms] of TR_TO_EN_TOPIC_MAP) {
    if (pattern.test(idea)) {
      matchedTopics.push(enTerms);
      if (matchedTopics.length >= 2) break;
    }
  }

  if (matchedTopics.length > 0) {
    // Keep max 2 concise words so GitHub Search AND logic stays broad and high-recall
    return matchedTopics[0].split(/\s+/).slice(0, 2).join(' ');
  }

  // Fallback: keep meaningful ASCII/alphanumeric words
  const words = idea
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 3 &&
        ![
          'icin',
          'ile',
          'bir',
          'veya',
          'gibi',
          'yapmak',
          'istiyorum',
          'uygulama',
          'app',
          'for',
          'the',
          'and',
          'with',
        ].includes(w)
    );

  return words.slice(0, 3).join(' ') || 'nextjs starter template';
}

export interface GithubRepoSearchResult {
  fullName: string;
  description: string;
  stars: number;
  language?: string;
  license?: string;
  lastPush?: string;
  url: string;
  archived: boolean;
  layer?: string; // e.g. "🎨 Tasarım & Arayüz", "📊 Veri & Grafik", "🔐 Giriş & Yetki"
}

export interface ModularRepoCandidate {
  repo: string;
  npm?: string;
  layer: string;
  fallbackDesc: string;
  bestFor: string;
}

const MODULAR_LAYER_PRESETS: Array<{
  pattern: RegExp;
  layerLabel: string;
  candidates: ModularRepoCandidate[];
}> = [
  {
    pattern: /tasar[ıi]m|aray[üu]z|ui|css|bile[şs]en|animasyon|frontend|tema|web\s*site/i,
    layerLabel: '🎨 Tasarım & Arayüz',
    candidates: [
      {
        repo: 'shadcn-ui/ui',
        layer: '🎨 Tasarım & Arayüz',
        fallbackDesc: 'Erişilebilir, modern ve kodu doğrudan projene kopyalanan React + Tailwind UI bileşen seti.',
        bestFor: 'Modern, profesyonel web arayüzü kurarken AI araçlarının en temiz kod ürettiği bileşen sistemi.',
      },
      {
        repo: 'motiondivision/motion',
        npm: 'motion',
        layer: '🎨 Tasarım & Arayüz',
        fallbackDesc: 'React ve web arayüzleri için akıcı geçişler ve mikro animasyonlar sağlayan animasyon kütüphanesi.',
        bestFor: 'Sayfa geçişleri, kart animasyonları ve göz alıcı etkileşimler eklemek istediğinde.',
      },
      {
        repo: 'lucide-icons/lucide',
        npm: 'lucide-react',
        layer: '🎨 Tasarım & Arayüz',
        fallbackDesc: 'Hafif, tutarlı ve binlerce vektör ikona sahip açık kaynak ikon kütüphanesi.',
        bestFor: 'Menü, buton ve panel ikonlarını sıfırdan çizmeden hızlıca eklemek için.',
      },
      {
        repo: 'radix-ui/primitives',
        layer: '🎨 Tasarım & Arayüz',
        fallbackDesc: 'Modal, açılır menü, sekme ve tooltip gibi erişilebilir temel UI bileşenleri.',
        bestFor: 'Kendi özel tasarım sistemini sıfırdan ama klavye/erişilebilirlik uyumlu yapmak istediğinde.',
      },
    ],
  },
  {
    pattern: /veri|data|grafik|chart|tablo|analiz|dashboard|veritaban[ıi]|orm|sql/i,
    layerLabel: '📊 Veri, Tablo & Grafik',
    candidates: [
      {
        repo: 'TanStack/table',
        npm: '@tanstack/react-table',
        layer: '📊 Veri & Tablo',
        fallbackDesc: 'Sıralama, filtreleme, sayfalama ve arama destekli esnek veri tablosu motoru.',
        bestFor: 'Kullanıcıya büyük veri listeleri, filtreli tablolar veya admin paneli göstereceksen.',
      },
      {
        repo: 'recharts/recharts',
        npm: 'recharts',
        layer: '📊 Veri & Grafik',
        fallbackDesc: 'React için kolay kullanımlı çizgi, sütun, pasta ve alan grafikleri kütüphanesi.',
        bestFor: 'Dashboard ekranlarına hızlıca temiz ve responsive grafikler eklemek istediğinde.',
      },
      {
        repo: 'drizzle-team/drizzle-orm',
        npm: 'drizzle-orm',
        layer: '🗄️ Veri & Veritabanı',
        fallbackDesc: 'Tip güvenli, hafif ve SQL benzeri sözdizimine sahip modern TypeScript ORM.',
        bestFor: 'Veritabanı sorgularını hatasız, hızlı ve tam TypeScript desteğiyle yönetmek için.',
      },
      {
        repo: 'colinhacks/zod',
        npm: 'zod',
        layer: '🛡️ Veri Doğrulama',
        fallbackDesc: 'Form, API ve veritabanı verilerini çalışma zamanında doğrulayan şema kütüphanesi.',
        bestFor: 'Hatalı veri girişlerini ve tip uyumsuzluklarını daha en başta engellemek için.',
      },
    ],
  },
  {
    pattern: /giri[şs]|auth|kimlik|üyelik|yetki|oturum/i,
    layerLabel: '🔐 Giriş & Yetkilendirme',
    candidates: [
      {
        repo: 'better-auth/better-auth',
        npm: 'better-auth',
        layer: '🔐 Giriş & Yetki',
        fallbackDesc: 'E-posta, Google/GitHub girişi, 2FA ve rol yönetimini tek pakette sunan modern TypeScript auth kütüphanesi.',
        bestFor: 'Kendi veritabanında tam kontrolle hızlı ve güvenli kullanıcı girişi kurmak için.',
      },
      {
        repo: 'nextauthjs/next-auth',
        npm: 'next-auth',
        layer: '🔐 Giriş & Yetki',
        fallbackDesc: 'Next.js ve web uygulamaları için yaygın OAuth ve oturum yönetimi kütüphanesi.',
        bestFor: 'Google, GitHub veya e-posta girişini standart bir yapıyla hızla eklemek için.',
      },
    ],
  },
  {
    pattern: /form|girdi|input|takvim|randevu/i,
    layerLabel: '📝 Form & Takvim',
    candidates: [
      {
        repo: 'react-hook-form/react-hook-form',
        npm: 'react-hook-form',
        layer: '📝 Form Yönetimi',
        fallbackDesc: 'Yüksek performanslı, az yeniden çizimli ve Zod uyumlu form yönetim kütüphanesi.',
        bestFor: 'Kayıt, randevu, ödeme gibi doğrulamalı formları temiz şekilde yönetmek için.',
      },
      {
        repo: 'gpbl/react-day-picker',
        npm: 'react-day-picker',
        layer: '📅 Takvim Bileşeni',
        fallbackDesc: 'Tarih ve aralık seçimi için özelleştirilebilir, erişilebilir React takvim bileşeni.',
        bestFor: 'Randevu, rezervasyon veya tarih filtreleme ekranları için.',
      },
    ],
  },
  {
    pattern: /yapay\s*zeka|ai|llm|pdf|sohbet|chat|ajan/i,
    layerLabel: '🤖 Yapay Zeka & Doküman',
    candidates: [
      {
        repo: 'vercel/ai',
        npm: 'ai',
        layer: '🤖 Yapay Zeka SDK',
        fallbackDesc: 'Gemini, OpenAI, Claude ve Ollama modellerinden akışlı (streaming) yanıt ve sohbet arayüzü üretme SDK\'sı.',
        bestFor: 'Uygulamana canlı yazan AI sohbet, özetleme veya araç çağırma eklemek için.',
      },
      {
        repo: 'unjs/unpdf',
        npm: 'unpdf',
        layer: '📄 PDF İşleme',
        fallbackDesc: 'Sunucuda ve tarayıcıda PDF dosyalarından temiz metin çıkaran modern hafif kütüphane.',
        bestFor: 'Kullanıcının yüklediği PDF notlarını veya belgeleri okuyup AI\'a vermek için.',
      },
    ],
  },
  {
    pattern: /[öo]deme|stripe|fatura|bildirim|mail|e-?posta/i,
    layerLabel: '💳 Ödeme & Bildirim',
    candidates: [
      {
        repo: 'stripe/stripe-node',
        npm: 'stripe',
        layer: '💳 Ödeme Altyapısı',
        fallbackDesc: 'Abonelik ve tek seferlik kart ödemeleri için resmi Node.js/TypeScript SDK.',
        bestFor: 'Global SaaS aboneliği veya online ödeme almak istediğinde.',
      },
      {
        repo: 'resend/resend-node',
        npm: 'resend',
        layer: '✉️ E-posta Bildirimi',
        fallbackDesc: 'Hoş geldin, doğrulama ve hatırlatma e-postalarını modern API ile gönderen kütüphane.',
        bestFor: 'Randevu hatırlatma veya şifre sıfırlama e-postaları göndermek için.',
      },
    ],
  },
];

/**
 * Returns modular, piece-by-piece building-block repos (UI, Data/Charts, Auth, AI, Forms)
 * verified live against GitHub API — avoiding monolithic full-app clones.
 */
export async function findModularRepos(
  topic: string,
  options: VerifyOptions & { limit?: number } = {}
): Promise<Array<GithubRepoSearchResult & { bestFor?: string }>> {
  const { githubToken, fetchFn = fetch, limit = 4 } = options;

  // Match all relevant architectural layers in the user's request
  const matchedPresets = MODULAR_LAYER_PRESETS.filter((p) => p.pattern.test(topic));

  let candidates: ModularRepoCandidate[] = [];
  if (matchedPresets.length === 1) {
    // Specific single layer (e.g. "tasarım" or "veri") -> return top repos for that exact piece
    candidates = matchedPresets[0].candidates.slice(0, limit);
  } else if (matchedPresets.length > 1) {
    // Multi-layer request (e.g. "web sitesi tasarım ve veri") -> pick 1-2 best pieces per layer!
    const perLayer = Math.max(1, Math.floor(limit / matchedPresets.length));
    for (const preset of matchedPresets) {
      candidates.push(...preset.candidates.slice(0, perLayer));
    }
    candidates = candidates.slice(0, limit);
  }

  if (candidates.length > 0) {
    const verified = await Promise.all(
      candidates.map(async (c) => {
        const gh = await fetchGithubInfo(c.repo, githubToken, fetchFn);
        return {
          fullName: c.repo,
          description: c.fallbackDesc,
          bestFor: c.bestFor,
          stars: gh.stars ?? 0,
          language: undefined,
          license: gh.license,
          lastPush: gh.lastPush,
          url: gh.url ?? `https://github.com/${c.repo}`,
          archived: Boolean(gh.archived),
          layer: c.layer,
        };
      })
    );
    return verified;
  }

  // Fallback for custom niche topics: search GitHub specifically biased toward libraries/components
  return searchGithubRepos(`${topic} library`, { githubToken, fetchFn, limit });
}

const SEARCH_TIMEOUT_MS = 10_000;

/**
 * Searches GitHub REST API live for high-star, active open-source repos / plugins matching an idea.
 * Automatically relaxes overly-narrow queries (e.g. 3+ words -> 2 words -> 1 word) so searches stay reliable.
 */
export async function searchGithubRepos(
  ideaOrQuery: string,
  options: VerifyOptions & { limit?: number; rawEnglishQuery?: boolean } = {}
): Promise<GithubRepoSearchResult[]> {
  const { githubToken, fetchFn = fetch, limit = 4, rawEnglishQuery = false } = options;
  const baseQuery = (rawEnglishQuery ? ideaOrQuery.trim() : buildGithubSearchQuery(ideaOrQuery))
    .replace(/\s+/g, ' ')
    .trim();

  const words = baseQuery.split(' ').filter(Boolean);
  const attempts: string[] = [];
  if (words.length >= 2) {
    attempts.push(`${words.slice(0, 2).join(' ')} archived:false stars:>200`);
    attempts.push(`${words.slice(0, 2).join(' ')} archived:false stars:>50`);
  }
  if (words.length >= 1) {
    attempts.push(`${words[0]} archived:false stars:>200`);
  }
  if (attempts.length === 0) {
    attempts.push('nextjs starter archived:false stars:>200');
  }

  const fetchCount = Math.min(12, limit * 2 + 2);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'promptforge-cli',
  };
  if (githubToken) {
    headers.Authorization = `Bearer ${githubToken}`;
  }

  for (const fullQuery of attempts) {
    try {
      const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(fullQuery)}&per_page=${fetchCount}`;
      const res = await fetchFn(url, {
        signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
        headers,
      });
      if (!res.ok) {
        // Rate limit (403/429) — no point retrying immediately
        if (res.status === 403 || res.status === 429) return [];
        continue;
      }

      const data = (await res.json()) as {
        items?: Array<{
          full_name?: string;
          description?: string | null;
          stargazers_count?: number;
          language?: string | null;
          pushed_at?: string;
          html_url?: string;
          archived?: boolean;
          license?: { spdx_id?: string } | null;
        }>;
      };

      const cleaned = (data.items ?? [])
        .filter(
          (item) =>
            Boolean(item.full_name && !item.archived && isReadableLatinDescription(item.description))
        )
        .slice(0, limit)
        .map((item) => ({
          fullName: item.full_name!,
          description: item.description!.trim(),
          stars: item.stargazers_count ?? 0,
          language: item.language ?? undefined,
          license:
            item.license?.spdx_id && item.license.spdx_id !== 'NOASSERTION'
              ? item.license.spdx_id
              : undefined,
          lastPush: item.pushed_at,
          url: item.html_url ?? `https://github.com/${item.full_name}`,
          archived: Boolean(item.archived),
        }));

      if (cleaned.length > 0) {
        return cleaned;
      }
    } catch {
      continue;
    }
  }

  return [];
}

export function githubReposToSuggestions(repos: GithubRepoSearchResult[]): Suggestion[] {
  return repos.map((repo, idx) => ({
    id: `gh-${repo.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: repo.fullName,
    category: 'github-repo',
    reason: `${repo.layer ? `[${repo.layer}] ` : ''}${repo.description}${repo.language ? ` (${repo.language})` : ''}`,
    recommended: idx < 2,
    repo: repo.fullName,
    meta: {
      status: 'verified',
      githubStars: repo.stars,
      githubLicense: repo.license,
      githubLastPush: repo.lastPush,
      githubArchived: repo.archived,
      githubUrl: repo.url,
      npmDescription: repo.description,
    },
  }));
}
