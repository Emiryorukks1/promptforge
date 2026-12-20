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
  [/randevu|kuaför|berber|klinik/i, 'booking appointment scheduler'],
  [/pdf|not|öğrenci|özet|sınav/i, 'pdf ai study notes'],
  [/e-?ticaret|mağaza|sepet|ürün|satış/i, 'ecommerce storefront'],
  [/stok|fatura|muhasebe|saas|işletme/i, 'saas dashboard invoice inventory'],
  [/sohbet|mesaj|chat/i, 'realtime chat messaging'],
  [/yapay\s*zeka|ai|llm|ajan|prompt/i, 'ai agent llm'],
  [/mobil|ios|android/i, 'react-native mobile starter'],
  [/harita|konum|teslimat/i, 'maps geolocation'],
  [/ödeme|abonelik/i, 'stripe subscription saas'],
  [/oyun|game/i, 'game engine web'],
  [/bot|otomasyon|telegram|discord/i, 'automation bot'],
  [/blog|içerik|cms/i, 'cms blog'],
];

/**
 * Converts a Turkish or English app idea into a concise GitHub search query.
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
    return matchedTopics.join(' ').split(/\s+/).slice(0, 4).join(' ');
  }

  // Fallback: keep meaningful ASCII/alphanumeric words
  const words = idea
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['icin', 'ile', 'bir', 'veya', 'gibi', 'yapmak', 'istiyorum', 'uygulama', 'app', 'for', 'the', 'and', 'with'].includes(w));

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
}

/**
 * Searches GitHub REST API live for high-star, active open-source repos / plugins matching an idea.
 */
export async function searchGithubRepos(
  ideaOrQuery: string,
  options: VerifyOptions & { limit?: number } = {}
): Promise<GithubRepoSearchResult[]> {
  const { githubToken, fetchFn = fetch, limit = 4 } = options;
  const query = buildGithubSearchQuery(ideaOrQuery);
  const fullQuery = `${query} archived:false stars:>200`;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'promptforge-cli',
  };
  if (githubToken) {
    headers.Authorization = `Bearer ${githubToken}`;
  }

  try {
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(fullQuery)}&sort=stars&order=desc&per_page=${limit}`;
    const res = await fetchFn(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers,
    });
    if (!res.ok) return [];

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

    return (data.items ?? [])
      .filter((item) => Boolean(item.full_name && !item.archived))
      .map((item) => ({
        fullName: item.full_name!,
        description: item.description?.trim() || 'Açık kaynak GitHub projesi / eklentisi',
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
  } catch {
    return [];
  }
}

export function githubReposToSuggestions(repos: GithubRepoSearchResult[]): Suggestion[] {
  return repos.map((repo, idx) => ({
    id: `gh-${repo.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: repo.fullName,
    category: 'github-repo',
    reason: `${repo.description}${repo.language ? ` (${repo.language})` : ''}`,
    recommended: idx === 0,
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
