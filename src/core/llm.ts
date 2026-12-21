import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { DEFAULT_GEMINI_MODEL, type PromptForgeConfig } from './config.js';
import { buildDemoAnalysis, buildDemoMultiAiStages, buildDemoSinglePrompt } from './demo.js';
import { buildEnvTemplate, buildInstallCommands, buildRulesFile } from './generators.js';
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
      const response = await ai.models.generateContent({
        model,
        contents: userPrompt,
        config: {
          systemInstruction,
          temperature: 0.3,
          ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      });

      const text = response.text;
      if (!text) {
        throw new Error('Gemini API boş yanıt döndürdü.');
      }
      return text;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isModelNotFound = /404|NOT_FOUND|no longer available|not found/i.test(msg);
      if (!isModelNotFound) {
        throw err;
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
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

export async function analyzeIdea(
  idea: string,
  options: AnalyzeOptions
): Promise<AnalysisResult> {
  const { provider, config, skipRegistryVerify = false } = options;

  let rawAnalysis: AnalysisResult;

  if (provider === 'demo') {
    rawAnalysis = buildDemoAnalysis(idea);
  } else {
    const sys = buildAnalysisSystemPrompt();
    const userMsg = `Uygulama Fikri:\n${idea.slice(0, 2000)}`;
    const rawText =
      provider === 'gemini'
        ? await callGemini(config, sys, userMsg, true)
        : await callOllama(config, sys, userMsg, true);

    const parsed = extractJsonFromText(rawText);
    rawAnalysis = AnalysisResultSchema.parse(parsed);
  }

  if (skipRegistryVerify) {
    return rawAnalysis;
  }

  const [verifiedSuggestions, liveRepos] = await Promise.all([
    verifySuggestions(rawAnalysis.suggestions, {
      githubToken: config.githubToken,
    }),
    findModularRepos(idea, {
      githubToken: config.githubToken,
      limit: 4,
    }),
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
