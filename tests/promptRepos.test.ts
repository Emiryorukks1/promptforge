import { describe, expect, it } from 'vitest';
import {
  embedReposIntoOutput,
  fetchAndSummarizeReadme,
  recommendReposForPrompt,
  type PromptRepoRecommendation,
} from '../src/core/promptRepos.js';
import type { FetchLike } from '../src/core/registry.js';
import type { GeneratedOutput } from '../src/core/schema.js';

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('prompt-driven modular GitHub repo recommender & README summary', () => {
  it('recommends verified modular repos tailored to the prompt content', async () => {
    const mockFetch: FetchLike = async () =>
      jsonRes({
        stargazers_count: 64000,
        pushed_at: new Date().toISOString(),
        archived: false,
        html_url: 'https://github.com/shadcn-ui/ui',
        license: { spdx_id: 'MIT' },
      });

    const repos = await recommendReposForPrompt(
      'Build a responsive Next.js dashboard with modern UI components, charts, and authentication.',
      { provider: 'demo', config: {}, fetchFn: mockFetch, limit: 4 }
    );

    expect(repos.length).toBeGreaterThanOrEqual(2);
    expect(repos[0].url).toContain('https://github.com/');
    expect(repos[0].verified).toBe(true);
  });

  it('fetches and decodes base64 GitHub README cleanly', async () => {
    const sampleReadme = '# Recharts\nA composable charting library built on React components.';
    const mockFetch: FetchLike = async () =>
      jsonRes({
        encoding: 'base64',
        content: Buffer.from(sampleReadme, 'utf-8').toString('base64'),
      });

    const summary = await fetchAndSummarizeReadme(
      'recharts/recharts',
      'Analytics dashboard',
      { provider: 'demo', config: {}, fetchFn: mockFetch }
    );

    expect(summary).toContain('Recharts');
    expect(summary).toContain('https://github.com/recharts/recharts');
  });

  it('embeds selected repos into active stage, merges npm install commands, and updates Turkish summary', () => {
    const baseOutput: GeneratedOutput = {
      mode: 'multi-ai',
      turkishSummary: 'Özet.',
      stages: [
        {
          filename: '01-arch.md',
          stageTitle: '1. Mimari',
          recommendedAi: 'Claude',
          whyThisAi: 'Planlama',
          turkishSummary: 'Mimari özet.',
          prompt: '# Stage 1',
        },
        {
          filename: '02-ui.md',
          stageTitle: '2. Arayüz',
          recommendedAi: 'v0.dev',
          whyThisAi: 'Hızlı UI',
          turkishSummary: 'Arayüz özet.',
          prompt: '# Stage 2 UI Prompt',
        },
      ],
      installCommands: ['npm install next react'],
      envTemplate: '',
      rulesContent: '',
    };

    const chosen: PromptRepoRecommendation[] = [
      {
        id: 'r1',
        repo: 'shadcn-ui/ui',
        layer: '🎨 Tasarım',
        whereUsedInPrompt: 'Kartlar ve modallar için',
        recommended: true,
        stars: 85000,
        url: 'https://github.com/shadcn-ui/ui',
        verified: true,
      },
      {
        id: 'r2',
        repo: 'recharts/recharts',
        layer: '📊 Grafik',
        npm: 'recharts',
        whereUsedInPrompt: 'Dashboard grafikleri için',
        recommended: true,
        stars: 25000,
        url: 'https://github.com/recharts/recharts',
        verified: true,
      },
    ];

    const updated = embedReposIntoOutput(baseOutput, chosen, 1);

    expect(updated.stages?.[0].prompt).toBe('# Stage 1');
    expect(updated.stages?.[1].prompt).toContain('https://github.com/shadcn-ui/ui');
    expect(updated.stages?.[1].prompt).toContain('https://github.com/recharts/recharts');
    expect(updated.stages?.[1].turkishSummary).toContain('shadcn-ui/ui');
    expect(updated.installCommands[0]).toContain('recharts');

    // Running embed a second time cleanly replaces instead of duplicating
    const updatedTwice = embedReposIntoOutput(updated, [chosen[0]], 1);
    const occurrences =
      updatedTwice.stages?.[1].prompt.split('## Selected Modular GitHub Repositories').length ?? 0;
    expect(occurrences).toBe(2); // exactly 1 header section
  });
});
