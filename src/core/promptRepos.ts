import { z } from 'zod';
import type { PromptForgeConfig } from './config.js';
import { callGemini, extractJsonFromText } from './llm.js';
import {
  fetchGithubInfo,
  findModularRepos,
  formatNumberCompact,
  type FetchLike,
} from './registry.js';
import type { GeneratedOutput, ProviderType } from './schema.js';

export interface PromptRepoRecommendation {
  id: string;
  repo: string; // owner/name
  layer: string; // e.g. "🎨 Tasarım & Arayüz", "📊 Veri & Grafik"
  npm?: string;
  whereUsedInPrompt: string; // Plain Turkish: where in THIS prompt it fits
  recommended: boolean;
  stars?: number;
  license?: string;
  lastPush?: string;
  url: string;
  verified: boolean;
  warning?: string;
}

const LlmPromptRepoSchema = z.object({
  repos: z.array(
    z.object({
      repo: z.string().min(3),
      layer: z.string().min(2),
      npm: z.string().optional(),
      whereUsedInPrompt: z.string().min(5),
      recommended: z.boolean(),
    })
  ),
});

/**
 * Analyzes an already-generated prompt text and recommends modular, piece-by-piece
 * open-source GitHub repositories tailored specifically to THAT prompt's language,
 * framework, screens, and features — verified live against the GitHub API.
 */
export async function recommendReposForPrompt(
  promptText: string,
  options: {
    provider: ProviderType;
    config: PromptForgeConfig;
    fetchFn?: FetchLike;
    limit?: number;
  }
): Promise<PromptRepoRecommendation[]> {
  const { provider, config, fetchFn = fetch, limit = 6 } = options;

  let rawCandidates: Array<{
    repo: string;
    layer: string;
    npm?: string;
    whereUsedInPrompt: string;
    recommended: boolean;
  }> = [];

  if (provider === 'gemini' && config.geminiApiKey) {
    const sys = `You are a Principal Open-Source Architect.
Read the user's finished AI build prompt carefully. Identify the EXACT programming language, framework, screens, and modules described inside THAT prompt.
Recommend ${limit} REAL, actively maintained, MODULAR building-block GitHub repositories (piece by piece: e.g. UI/Components, Animation, Tables/Charts, Forms/Calendar, Auth, ORM/DB, PDF/AI, Testing — matching the prompt's ACTUAL language/ecosystem, whether TypeScript, Python, Flutter, Go, etc.).
NEVER suggest monolithic full-app clone templates. NEVER invent non-existent repositories (our runtime verifies every single repo against api.github.com and removes 404s).

Return STRICT JSON (no markdown fences):
{
  "repos": [
    {
      "repo": "owner/repo",
      "layer": "Emoji + short Turkish layer name (e.g. 🎨 Tasarım, 📊 Grafik, 🔐 Giriş, 🗄️ Veritabanı)",
      "npm": "optional-exact-npm-package-if-js-ts",
      "whereUsedInPrompt": "1 clear, jargon-free Turkish sentence explaining EXACTLY which part of this prompt this repo solves",
      "recommended": true
    }
  ]
}`;

    try {
      const raw = await callGemini(
        config,
        sys,
        `PROMPT TO ANALYZE:\n${promptText.slice(0, 4500)}`,
        true
      );
      const parsed = LlmPromptRepoSchema.parse(extractJsonFromText(raw));
      rawCandidates = parsed.repos.slice(0, limit);
    } catch {
      rawCandidates = [];
    }
  } else if (provider === 'ollama' && config.ollamaModel) {
    try {
      const host = (config.ollamaHost || 'http://localhost:11434').replace(/\/$/, '');
      const res = await fetchFn(`${host}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({
          model: config.ollamaModel,
          stream: false,
          format: 'json',
          messages: [
            {
              role: 'system',
              content:
                'Read the prompt and return JSON {"repos":[{"repo":"owner/name","layer":"Turkish layer","npm":"optional","whereUsedInPrompt":"Turkish explanation","recommended":true}]} with 5 real modular open-source GitHub repos matching the prompt.',
            },
            { role: 'user', content: promptText.slice(0, 3500) },
          ],
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { message?: { content?: string } };
        if (data.message?.content) {
          const parsed = LlmPromptRepoSchema.parse(extractJsonFromText(data.message.content));
          rawCandidates = parsed.repos.slice(0, limit);
        }
      }
    } catch {
      rawCandidates = [];
    }
  }

  // Fallback or Demo mode: derive modular repos directly from prompt content
  if (rawCandidates.length === 0) {
    const fallbackHint = `${promptText.slice(0, 800)} tasarım veri giriş`;
    const modular = await findModularRepos(fallbackHint, {
      githubToken: config.githubToken,
      fetchFn,
      limit,
    });
    return modular.map((r, idx) => ({
      id: `pr-${r.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      repo: r.fullName,
      layer: r.layer ?? '🧩 Modüler Parça',
      whereUsedInPrompt: r.description,
      recommended: idx < 3,
      stars: r.stars > 0 ? r.stars : undefined,
      license: r.license,
      lastPush: r.lastPush,
      url: r.url,
      verified: r.stars > 0,
    }));
  }

  // Live GitHub verification of every LLM-recommended repo (anti-hallucination!)
  const verifiedList = await Promise.all(
    rawCandidates.map(async (c) => {
      const gh = await fetchGithubInfo(c.repo, config.githubToken, fetchFn);
      if (!gh.found && !gh.networkError) {
        return null; // Confirmed 404 hallucination -> strip out!
      }
      return {
        id: `pr-${c.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        repo: c.repo,
        layer: c.layer,
        npm: c.npm,
        whereUsedInPrompt: c.whereUsedInPrompt,
        recommended: c.recommended,
        stars: gh.stars,
        license: gh.license,
        lastPush: gh.lastPush,
        url: gh.url ?? `https://github.com/${c.repo}`,
        verified: Boolean(gh.found),
        warning: gh.archived ? 'Bu repo arşivlenmiş (bakımı durdurulmuş)' : undefined,
      } satisfies PromptRepoRecommendation;
    })
  );

  const clean = verifiedList.filter(Boolean) as PromptRepoRecommendation[];
  if (clean.length > 0) return clean;

  // If all failed verification, fall back cleanly to verified modular presets
  const fallback = await findModularRepos('tasarım veri giriş', {
    githubToken: config.githubToken,
    fetchFn,
    limit: 4,
  });
  return fallback.map((r, idx) => ({
    id: `pr-${r.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    repo: r.fullName,
    layer: r.layer ?? '🧩 Modüler Parça',
    whereUsedInPrompt: r.description,
    recommended: idx < 2,
    stars: r.stars > 0 ? r.stars : undefined,
    license: r.license,
    lastPush: r.lastPush,
    url: r.url,
    verified: r.stars > 0,
  }));
}

/**
 * Fetches a repository's real GitHub README and summarizes it in 3 plain Turkish bullets.
 */
export async function fetchAndSummarizeReadme(
  repoSlug: string,
  promptContext: string,
  options: {
    provider: ProviderType;
    config: PromptForgeConfig;
    fetchFn?: FetchLike;
  }
): Promise<string> {
  const { provider, config, fetchFn = fetch } = options;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'promptforge-cli',
  };
  if (config.githubToken) {
    headers.Authorization = `Bearer ${config.githubToken}`;
  }

  let readmeText = '';
  try {
    const res = await fetchFn(`https://api.github.com/repos/${repoSlug}/readme`, {
      signal: AbortSignal.timeout(6000),
      headers,
    });
    if (res.ok) {
      const data = (await res.json()) as { content?: string; encoding?: string };
      if (data.content && data.encoding === 'base64') {
        readmeText = Buffer.from(data.content.replace(/\n/g, ''), 'base64')
          .toString('utf-8')
          .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // strip badge images
          .replace(/<[^>]+>/g, ' ') // strip raw HTML tags
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 2800);
      }
    }
  } catch {
    readmeText = '';
  }

  if (!readmeText) {
    return `• GitHub README dosyasına şu an ulaşılamadı (${repoSlug}).\n• Link: https://github.com/${repoSlug}\n• İpucu: Yine de [Space] ile seçip prompt'a dahil edebilirsin.`;
  }

  if (provider === 'gemini' && config.geminiApiKey) {
    try {
      const summary = await callGemini(
        config,
        `Summarize the GitHub repository README in EXACTLY 3 ultra-concise Turkish bullets (plain language, no jargon):
• Ne yapar?: ...
• Kurulum / Zorluk: ...
• Bu projede nasıl kullanılır?: ...`,
        `REPO: ${repoSlug}\nREADME EXCERPT:\n${readmeText}\n\nPROJECT PROMPT EXCERPT:\n${promptContext.slice(0, 800)}`,
        false
      );
      return summary.trim();
    } catch {
      // fall through to clean local snippet
    }
  }

  return `• README Özeti (${repoSlug}): ${readmeText.slice(0, 260)}...\n• Link: https://github.com/${repoSlug}`;
}

const EMBED_START_MARKER = '## Selected Modular GitHub Repositories (Piece-by-Piece)';

/**
 * Cleanly embeds (or replaces) the user's selected modular GitHub repositories directly
 * into the active prompt, updates installCommands, and updates the Turkish summary card.
 */
export function embedReposIntoOutput(
  currentOutput: GeneratedOutput,
  selectedRepos: PromptRepoRecommendation[],
  activeStageIndex: number
): GeneratedOutput {
  if (selectedRepos.length === 0) return currentOutput;

  const isMulti =
    currentOutput.mode === 'multi-ai' &&
    currentOutput.stages &&
    currentOutput.stages.length > 0;

  const existingPrompt = isMulti
    ? currentOutput.stages![activeStageIndex]?.prompt ?? ''
    : currentOutput.masterPrompt ?? '';

  // Remove previous embedded repo section if user runs [G] a second time
  const markerIdx = existingPrompt.indexOf(EMBED_START_MARKER);
  const cleanBase =
    markerIdx !== -1 ? existingPrompt.slice(0, markerIdx).trimEnd() : existingPrompt.trimEnd();

  const repoLines = selectedRepos.map((r) => {
    const npmPart = r.npm ? ` (npm: \`${r.npm}\`)` : '';
    const starPart = r.stars ? ` [★ ${formatNumberCompact(r.stars)}]` : '';
    return `- **[${r.layer}] \`${r.repo}\`**${npmPart}${starPart} — ${r.url}\n  - Role: ${r.whereUsedInPrompt}`;
  });

  const embeddedBlock = `\n\n${EMBED_START_MARKER}\n> Use these verified open-source building-block repositories for their assigned layers instead of reinventing them from scratch:\n${repoLines.join('\n')}\n`;
  const updatedPrompt = `${cleanBase}${embeddedBlock}`;

  // Merge any new npm packages into installCommands
  const newNpmPkgs = selectedRepos
    .map((r) => r.npm?.trim())
    .filter((p): p is string => Boolean(p && p.length > 0));

  let nextInstallCommands = [...currentOutput.installCommands];
  if (newNpmPkgs.length > 0) {
    if (nextInstallCommands.length > 0 && nextInstallCommands[0].startsWith('npm install ')) {
      const existingPkgs = new Set(
        nextInstallCommands[0].replace(/^npm install\s+/, '').split(/\s+/).filter(Boolean)
      );
      for (const pkg of newNpmPkgs) existingPkgs.add(pkg);
      nextInstallCommands[0] = `npm install ${[...existingPkgs].join(' ')}`;
    } else {
      nextInstallCommands = [`npm install ${[...new Set(newNpmPkgs)].join(' ')}`];
    }
  }

  const turkishRepoSummary = `Eklenen GitHub repoları: ${selectedRepos
    .map((r) => `${r.repo} (${r.layer})`)
    .join(', ')}.`;

  if (isMulti && currentOutput.stages) {
    const updatedStages = currentOutput.stages.map((st, idx) =>
      idx === activeStageIndex
        ? {
            ...st,
            prompt: updatedPrompt,
            turkishSummary: `${st.turkishSummary ?? ''} ${turkishRepoSummary}`.trim(),
          }
        : st
    );
    return {
      ...currentOutput,
      stages: updatedStages,
      installCommands: nextInstallCommands,
    };
  }

  return {
    ...currentOutput,
    masterPrompt: updatedPrompt,
    turkishSummary: `${currentOutput.turkishSummary ?? ''} ${turkishRepoSummary}`.trim(),
    installCommands: nextInstallCommands,
  };
}
