import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type { PromptForgeConfig } from './config.js';
import { buildDemoAnalysis, buildDemoMultiAiStages, buildDemoSinglePrompt } from './demo.js';
import { buildEnvTemplate, buildInstallCommands, buildRulesFile } from './generators.js';
import {
  buildAnalysisSystemPrompt,
  buildMultiAiSystemInstruction,
  buildSinglePromptSystemInstruction,
  serializeGenerateContext,
} from './prompts.js';
import { verifySuggestions } from './registry.js';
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

async function callGemini(
  config: PromptForgeConfig,
  systemInstruction: string,
  userPrompt: string,
  jsonMode: boolean
): Promise<string> {
  if (!config.geminiApiKey) {
    throw new Error('GEMINI_API_KEY ayarlanmamış.');
  }
  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
  const response = await ai.models.generateContent({
    model: config.geminiModel || 'gemini-2.5-flash',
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

  const verifiedSuggestions = await verifySuggestions(rawAnalysis.suggestions, {
    githubToken: config.githubToken,
  });

  return {
    ...rawAnalysis,
    suggestions:
      verifiedSuggestions.length > 0 ? verifiedSuggestions : rawAnalysis.suggestions,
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
    stages,
    installCommands,
    envTemplate,
    rulesContent,
  };
}
