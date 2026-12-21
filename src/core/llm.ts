import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { DEFAULT_GEMINI_MODEL, type PromptForgeConfig } from './config.js';
import { buildDemoAnalysis, buildDemoMultiAiStages, buildDemoSinglePrompt } from './demo.js';
import {
  buildEnvTemplate,
  buildInstallCommands,
  buildProjectPlanFile,
  buildRulesFile,
} from './generators.js';
import {
  buildAnalysisSystemPrompt,
  buildMultiAiSystemInstruction,
  buildSinglePromptSystemInstruction,
  serializeGenerateContext,
} from './prompts.js';
import {
  findModularRepos,
  githubReposToSuggestions,
  verifySuggestions,
} from './registry.js';
import {
  AnalysisResultSchema,
  MultiAiStageSchema,
  type AnalysisResult,
  type GeneratedOutput,
  type GenerateRequest,
  type ProviderType,
} from './schema.js';

export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Model yanıtından geçerli JSON ayrıştırılamadı.');
  }
}

const GEMINI_FALLBACK_MODELS = [
  DEFAULT_GEMINI_MODEL,
  'gemini-3.5-flash',
  'gemini-flash-latest',
];

const GEMINI_TIMEOUT_MS = 18_000;
const REGISTRY_TOTAL_CAP_MS = 5_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`TIMEOUT: ${label} (${Math.round(ms / 1000)}sn içinde yanıt vermedi)`));
    }, ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

export function formatFriendlyLlmError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/TIMEOUT/i.test(msg)) {
    return 'Gemini API zaman aşımına uğradı (sunucu yanıt vermedi). Birkaç saniye sonra tekrar deneyebilir veya `pf --demo` kullanabilirsin.';
  }
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(msg)) {
    return 'Google Gemini sunucuları şu an geçici olarak çok yoğun (503). Yedek modeller de denendi — birkaç saniye sonra tekrar deneyebilirsin.';
  }
  if (/429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    return 'Gemini API ücretsiz dakika/gün kotasına ulaşıldı (429). ~1 dakika bekleyip tekrar deneyebilir veya `pf --demo` kullanabilirsin.';
  }
  if (/401|403|API_KEY_INVALID|permission/i.test(msg)) {
    return 'Gemini API anahtarı geçersiz veya yetkisiz. `pf config` ile anahtarını kontrol edebilirsin.';
  }
  return msg;
}

export async function callGemini(
  config: PromptForgeConfig,
  systemInstruction: string,
  userPrompt: string,
  jsonMode: boolean
): Promise<string> {
  if (!config.geminiApiKey) {
    throw new Error('GEMINI_API_KEY ayarlanmamış.');
  }
  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
  const preferred = config.geminiModel || DEFAULT_GEMINI_MODEL;
  const candidates = [preferred, ...GEMINI_FALLBACK_MODELS.filter((m) => m !== preferred)];

  let lastErr: unknown;
  for (const model of candidates) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: userPrompt,
          config: {
            systemInstruction,
            temperature: 0.3,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
        GEMINI_TIMEOUT_MS,
        `Gemini (${model})`
      );

      const text = response.text;
      if (!text) {
        throw new Error('Gemini API boş yanıt döndürdü.');
      }
      return text;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const canFallback =
        /TIMEOUT|404|NOT_FOUND|no longer available|not found|503|UNAVAILABLE|high demand|overloaded|429|RESOURCE_EXHAUSTED/i.test(
          msg
        );

      if (canFallback) {
        await sleep(300);
        continue; // immediately try next fallback model without double-stalling
      }
      throw new Error(formatFriendlyLlmError(err));
    }
  }

  throw new Error(formatFriendlyLlmError(lastErr));
}

async function callOllama(
  config: PromptForgeConfig,
  systemInstruction: string,
  userPrompt: string,
  jsonMode: boolean
): Promise<string> {
  const host = (config.ollamaHost || 'http://localhost:11434').replace(/\/$/, '');
  const model = config.ollamaModel || 'llama3.2';

  const res = await fetch(`${host}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      model,
      stream: false,
      ...(jsonMode ? { format: 'json' } : {}),
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Ollama yanıt hatası (${res.status}): Ollama servisinin çalıştığından emin olun.`);
  }

  const data = (await res.json()) as { message?: { content?: string } };
  const text = data.message?.content;
  if (!text) {
    throw new Error('Ollama boş yanıt döndürdü.');
  }
  return text;
}

export interface AnalyzeOptions {
  provider: ProviderType;
  config: PromptForgeConfig;
  skipRegistryVerify?: boolean;
}

const VALID_CATEGORIES = new Set([
  'platform',
  'language',
  'framework',
  'database',
  'library',
  'github-repo',
  'service',
  'feature',
]);

function normalizeCategory(raw: unknown): string {
  const val = String(raw ?? '').toLowerCase().trim();
  if (VALID_CATEGORIES.has(val)) return val;
  if (/front|back|web|mobile|ui|css|ssr/.test(val)) return 'framework';
  if (/db|sql|orm|mongo|redis|storage/.test(val)) return 'database';
  if (/lang|ts|js|py|go|rust/.test(val)) return 'language';
  if (/repo|github|template|starter/.test(val)) return 'github-repo';
  if (/auth|pay|mail|cloud|api|host|deploy/.test(val)) return 'service';
  if (/feat|mod|screen/.test(val)) return 'feature';
  return 'library';
}

/**
 * Sanitizes slightly imperfect LLM JSON outputs (missing IDs, synonym category names,
 * single-option questions) before strict Zod validation so minor model quirks never crash the app.
 */
export function sanitizeRawAnalysis(raw: unknown, fallbackIdea: string): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const obj = raw as Record<string, unknown>;

  const rawQuestions = Array.isArray(obj.questions) ? obj.questions : [];
  const questions = rawQuestions
    .map((q, idx) => {
      if (!q || typeof q !== 'object') return null;
      const qo = q as Record<string, unknown>;
      const opts = Array.isArray(qo.options)
        ? qo.options.map((o) => String(o ?? '').trim()).filter(Boolean)
        : [];
      const text = String(qo.question ?? '').trim();
      if (!text || opts.length < 2) return null;
      return {
        id: String(qo.id ?? `q-${idx + 1}`).trim() || `q-${idx + 1}`,
        question: text,
        options: opts,
      };
    })
    .filter(Boolean);

  const rawSuggestions = Array.isArray(obj.suggestions) ? obj.suggestions : [];
  const suggestions = rawSuggestions
    .map((s, idx) => {
      if (!s || typeof s !== 'object') return null;
      const so = s as Record<string, unknown>;
      const name = String(so.name ?? '').trim();
      if (!name) return null;
      return {
        id: String(so.id ?? `s-${idx + 1}`).trim() || `s-${idx + 1}`,
        name,
        category: normalizeCategory(so.category),
        reason: String(so.reason ?? `${name} bu proje için önerilen teknoloji.`).trim(),
        recommended: Boolean(so.recommended),
        npm: typeof so.npm === 'string' && so.npm.trim() ? so.npm.trim() : undefined,
        repo: typeof so.repo === 'string' && so.repo.trim() ? so.repo.trim() : undefined,
        envVars: Array.isArray(so.envVars)
          ? so.envVars.map((v) => String(v ?? '').trim()).filter(Boolean)
          : undefined,
      };
    })
    .filter(Boolean);

  return {
    projectTitle: String(obj.projectTitle ?? fallbackIdea.slice(0, 48)).trim() || 'Yeni Proje',
    summary: String(obj.summary ?? fallbackIdea.slice(0, 200)).trim() || fallbackIdea,
    questions,
    suggestions,
  };
}

export async function analyzeIdea(
  idea: string,
  options: AnalyzeOptions
): Promise<AnalysisResult> {
  const { provider, config, skipRegistryVerify = false } = options;
  const cleanIdea = idea.trim() || 'Modern web uygulaması';

  let rawAnalysis: AnalysisResult;

  if (provider === 'demo') {
    rawAnalysis = buildDemoAnalysis(cleanIdea);
  } else {
    const sys = buildAnalysisSystemPrompt();
    const userMsg = `Uygulama Fikri:\n${cleanIdea.slice(0, 2500)}`;
    const rawText =
      provider === 'gemini'
        ? await callGemini(config, sys, userMsg, true)
        : await callOllama(config, sys, userMsg, true);

    const parsed = extractJsonFromText(rawText);
    const sanitized = sanitizeRawAnalysis(parsed, cleanIdea);
    rawAnalysis = AnalysisResultSchema.parse(sanitized);
  }

  if (skipRegistryVerify) {
    return rawAnalysis;
  }

  // Hard 5-second cap on npm/GitHub registry enrichment so slow networks NEVER freeze the TUI
  const [verifiedSuggestions, liveRepos] = await Promise.race([
    Promise.all([
      verifySuggestions(rawAnalysis.suggestions, {
        githubToken: config.githubToken,
      }),
      findModularRepos(cleanIdea, {
        githubToken: config.githubToken,
        limit: 4,
      }),
    ]),
    sleep(REGISTRY_TOTAL_CAP_MS).then(
      () => [rawAnalysis.suggestions, []] as [typeof rawAnalysis.suggestions, Awaited<ReturnType<typeof findModularRepos>>]
    ),
  ]);

  const baseList =
    verifiedSuggestions.length > 0 ? verifiedSuggestions : rawAnalysis.suggestions;

  // Merge live GitHub Search API repos without duplicating repos already listed
  const existingRepos = new Set(
    baseList.map((s) => s.repo?.toLowerCase()).filter(Boolean)
  );
  const newRepoSuggestions = githubReposToSuggestions(liveRepos).filter(
    (r) => !r.repo || !existingRepos.has(r.repo.toLowerCase())
  );

  return {
    ...rawAnalysis,
    suggestions: [...baseList, ...newRepoSuggestions],
  };
}

const MultiAiResponseSchema = z.object({
  stages: z.array(MultiAiStageSchema).min(2),
});

export async function generatePromptOutput(
  req: GenerateRequest,
  options: { provider: ProviderType; config: PromptForgeConfig }
): Promise<GeneratedOutput> {
  const { provider, config } = options;
  const installCommands = buildInstallCommands(req.selectedSuggestions);
  const envTemplate = buildEnvTemplate(req.selectedSuggestions);
  const rulesContent = buildRulesFile(
    req.projectTitle,
    req.summary,
    req.selectedSuggestions
  );
  const projectPlanContent = buildProjectPlanFile(
    req.projectTitle,
    req.idea,
    req.summary,
    req.selectedSuggestions,
    req.answers,
    installCommands
  );

  const selectedNames = req.selectedSuggestions
    .slice(0, 8)
    .map((s) => s.name)
    .join(', ');
  const answerSummary = Object.values(req.answers).slice(0, 3).join(' • ');
  const turkishSummary = `İstek: "${req.projectTitle}"${
    answerSummary ? ` (${answerSummary})` : ''
  }. Dahil edilenler (${req.selectedSuggestions.length}): ${selectedNames}${
    req.selectedSuggestions.length > 8 ? ' vb.' : ''
  }. Bu prompt, yapay zekadan seçtiğin teknolojilerin dışına çıkmadan mimariyi, kodu ve doğrulama testlerini adım adım kurmasını ister.`;

  if (req.outputMode === 'single') {
    let masterPrompt: string;
    if (provider === 'demo') {
      masterPrompt = buildDemoSinglePrompt(req);
    } else {
      const sys = buildSinglePromptSystemInstruction(req);
      const userMsg = serializeGenerateContext(req);
      masterPrompt =
        provider === 'gemini'
          ? await callGemini(config, sys, userMsg, false)
          : await callOllama(config, sys, userMsg, false);
    }

    return {
      mode: 'single',
      turkishSummary,
      masterPrompt: masterPrompt.trim() + '\n',
      installCommands,
      envTemplate,
      rulesContent,
      projectPlanContent,
    };
  }

  // Multi-AI Stage-by-Stage Playbook Mode
  let stages;
  if (provider === 'demo') {
    stages = buildDemoMultiAiStages(req);
  } else {
    const sys = buildMultiAiSystemInstruction(req);
    const userMsg = serializeGenerateContext(req);
    const rawText =
      provider === 'gemini'
        ? await callGemini(config, sys, userMsg, true)
        : await callOllama(config, sys, userMsg, true);
    const parsed = extractJsonFromText(rawText);
    stages = MultiAiResponseSchema.parse(parsed).stages;
  }

  return {
    mode: 'multi-ai',
    turkishSummary,
    stages,
    installCommands,
    envTemplate,
    rulesContent,
    projectPlanContent,
  };
}

/**
 * Iteratively refines an already-generated prompt (or a specific Multi-AI stage)
 * based on a follow-up chat instruction from the user.
 */
export async function refinePromptOutput(
  currentOutput: GeneratedOutput,
  instruction: string,
  activeStageIndex: number,
  options: { provider: ProviderType; config: PromptForgeConfig }
): Promise<GeneratedOutput> {
  const { provider, config } = options;
  const trimmed = instruction.trim();
  if (!trimmed) return currentOutput;

  const isMulti =
    currentOutput.mode === 'multi-ai' &&
    currentOutput.stages &&
    currentOutput.stages.length > 0;

  const targetPrompt = isMulti
    ? currentOutput.stages![activeStageIndex]?.prompt ?? ''
    : currentOutput.masterPrompt ?? '';

  let revisedPrompt: string;

  if (provider === 'demo') {
    revisedPrompt = `${targetPrompt.trimEnd()}\n\n## Follow-up Refinement (User Request)\n- **Requested Change:** ${trimmed}\n- **Action:** Incorporate this requirement cleanly into the architecture, UI/API contracts, and verification checklist above without removing any previously approved dependencies.\n`;
  } else {
    const sys = `You are a Staff Software Engineer refining an existing AI build prompt based on the user's follow-up request.
Keep all existing verified tech-stack constraints and clean structure, seamlessly integrate the user's requested changes/additions, and return ONLY the complete updated Markdown prompt (no chatter).`;
    const userMsg = `CURRENT PROMPT:\n${targetPrompt}\n\nUSER FOLLOW-UP INSTRUCTION:\n${trimmed}`;

    revisedPrompt =
      provider === 'gemini'
        ? await callGemini(config, sys, userMsg, false)
        : await callOllama(config, sys, userMsg, false);
    revisedPrompt = revisedPrompt.trim() + '\n';
  }

  if (isMulti && currentOutput.stages) {
    const updatedStages = currentOutput.stages.map((st, idx) =>
      idx === activeStageIndex
        ? {
            ...st,
            prompt: revisedPrompt,
            turkishSummary: `${st.turkishSummary ?? ''} Ek revizyon: "${trimmed}" dahil edildi.`.trim(),
          }
        : st
    );
    return { ...currentOutput, stages: updatedStages };
  }

  return {
    ...currentOutput,
    masterPrompt: revisedPrompt,
    turkishSummary: `${currentOutput.turkishSummary ?? ''} Ek revizyon: "${trimmed}" dahil edildi.`.trim(),
  };
}
