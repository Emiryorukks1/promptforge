import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildGithubSearchQuery,
  clearRegistryCache,
  extractGithubSlug,
  findModularRepos,
  formatNumberCompact,
  isReadableLatinDescription,
  searchGithubRepos,
  verifyPackageOrRepo,
  verifySuggestions,
  type FetchLike,
} from '../src/core/registry.js';
import type { Suggestion } from '../src/core/schema.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('registry verification & anti-hallucination', () => {
  beforeEach(() => {
    clearRegistryCache();
  });

  it('extracts GitHub owner/repo slug from various URL formats', () => {
    expect(extractGithubSlug('git+https://github.com/vercel/next.js.git')).toBe('vercel/next.js');
    expect(extractGithubSlug('git@github.com:colinhacks/zod.git')).toBe('colinhacks/zod');
    expect(extractGithubSlug('prisma/prisma')).toBe('prisma/prisma');
    expect(extractGithubSlug('https://gitlab.com/foo/bar')).toBeUndefined();
  });

  it('formats large star and download counts cleanly', () => {
    expect(formatNumberCompact(850)).toBe('850');
    expect(formatNumberCompact(12400)).toBe('12.4k');
    expect(formatNumberCompact(5200000)).toBe('5.2M');
  });

  it('verifies a real npm package and GitHub repository', async () => {
    const mockFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('registry.npmjs.org/zod/latest')) {
        return jsonResponse({
          version: '3.24.2',
          description: 'TypeScript-first schema validation',
          license: 'MIT',
          repository: { url: 'git+https://github.com/colinhacks/zod.git' },
        });
      }
      if (url.includes('api.npmjs.org/downloads/point/last-week/zod')) {
        return jsonResponse({ downloads: 18500000 });
      }
      if (url.includes('api.github.com/repos/colinhacks/zod')) {
        return jsonResponse({
          stargazers_count: 35000,
          pushed_at: new Date().toISOString(),
          archived: false,
          html_url: 'https://github.com/colinhacks/zod',
          license: { spdx_id: 'MIT' },
        });
      }
      return jsonResponse({}, 404);
    };

    const meta = await verifyPackageOrRepo(
      { npm: 'zod' },
      { fetchFn: mockFetch, bypassCache: true }
    );

    expect(meta.status).toBe('verified');
    expect(meta.npmVersion).toBe('3.24.2');
    expect(meta.npmWeeklyDownloads).toBe(18500000);
    expect(meta.githubStars).toBe(35000);
    expect(meta.githubLicense).toBe('MIT');
  });

  it('flags archived GitHub repositories with warning', async () => {
    const mockFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('api.github.com/repos/old/archived-lib')) {
        return jsonResponse({
          stargazers_count: 1200,
          pushed_at: '2021-01-01T00:00:00Z',
          archived: true,
          html_url: 'https://github.com/old/archived-lib',
          license: { spdx_id: 'MIT' },
        });
      }
      return jsonResponse({}, 404);
    };

    const meta = await verifyPackageOrRepo(
      { repo: 'old/archived-lib' },
      { fetchFn: mockFetch, bypassCache: true }
    );

    expect(meta.status).toBe('warning');
    expect(meta.warning).toContain('arşivlenmiş');
  });

  it('filters out hallucinated 404 packages in verifySuggestions', async () => {
    const mockFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('real-pkg')) {
        return jsonResponse({ version: '1.0.0', license: 'MIT' });
      }
      return jsonResponse({}, 404);
    };

    const suggestions: Suggestion[] = [
      {
        id: 'real',
        name: 'Real Package',
        category: 'library',
        reason: 'Exists on npm',
        recommended: true,
        npm: 'real-pkg',
      },
      {
        id: 'fake',
        name: 'Hallucinated AI Package',
        category: 'library',
        reason: 'Does not exist',
        recommended: true,
        npm: 'non-existent-ai-hallucination-pkg',
        repo: 'ghost/non-existent-repo',
      },
      {
        id: 'concept',
        name: 'Web Platform',
        category: 'platform',
        reason: 'Conceptual choice without npm/repo',
        recommended: true,
      },
    ];

    const result = await verifySuggestions(suggestions, {
      fetchFn: mockFetch,
      bypassCache: true,
    });

    expect(result.map((s) => s.id)).toEqual(['real', 'concept']);
  });

  it('builds English GitHub search queries from Turkish ideas and filters unreadable noise', async () => {
    expect(buildGithubSearchQuery('veri')).toContain('data');
    expect(buildGithubSearchQuery('Kuaförler için online randevu sistemi')).toContain('booking');
    expect(buildGithubSearchQuery('Öğrenciler için PDF notlarından soru çıkaran AI')).toContain('pdf');

    expect(isReadableLatinDescription('Modern open-source data analytics platform')).toBe(true);
    expect(isReadableLatinDescription('一个基于 Python Telegram Bot 的自动化认证工具')).toBe(false);

    const mockFetch: FetchLike = async () =>
      jsonResponse({
        items: [
          {
            full_name: 'spam/cjk-bot',
            description: '一个基于 Python Telegram Bot 的自动化认证工具',
            stargazers_count: 99000,
            language: 'Python',
            pushed_at: new Date().toISOString(),
            html_url: 'https://github.com/spam/cjk-bot',
            archived: false,
          },
          {
            full_name: 'calcom/cal.com',
            description: 'Scheduling infrastructure for absolutely everyone.',
            stargazers_count: 34000,
            language: 'TypeScript',
            pushed_at: new Date().toISOString(),
            html_url: 'https://github.com/calcom/cal.com',
            archived: false,
            license: { spdx_id: 'AGPL-3.0' },
          },
        ],
      });

    const repos = await searchGithubRepos('Kuaför randevu uygulaması', {
      fetchFn: mockFetch,
      limit: 3,
    });

    expect(repos.length).toBe(1);
    expect(repos[0].fullName).toBe('calcom/cal.com');
    expect(repos[0].stars).toBe(34000);
  });

  it('returns modular building-block repos by layer (design, data, and combined)', async () => {
    const mockFetch: FetchLike = async () =>
      jsonResponse({
        stargazers_count: 50000,
        pushed_at: new Date().toISOString(),
        archived: false,
        html_url: 'https://github.com/shadcn-ui/ui',
        license: { spdx_id: 'MIT' },
      });

    const uiRepos = await findModularRepos('web sitesi tasarım', { fetchFn: mockFetch, limit: 3 });
    expect(uiRepos.map((r) => r.fullName)).toContain('shadcn-ui/ui');
    expect(uiRepos[0].layer).toContain('Tasarım');

    const dataRepos = await findModularRepos('veri', { fetchFn: mockFetch, limit: 4 });
    expect(dataRepos.map((r) => r.fullName)).toContain('TanStack/table');
    expect(dataRepos.map((r) => r.fullName)).toContain('recharts/recharts');

    const mixed = await findModularRepos('tasarım ve veri', { fetchFn: mockFetch, limit: 4 });
    expect(mixed.some((r) => r.layer?.includes('Tasarım'))).toBe(true);
    expect(mixed.some((r) => r.layer?.includes('Veri'))).toBe(true);
  });
});
