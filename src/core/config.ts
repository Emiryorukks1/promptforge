import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { OutputLang, OutputMode, ProviderType, TargetTool } from './schema.js';

export interface PromptForgeConfig {
  geminiApiKey?: string;
  geminiModel?: string;
  ollamaHost?: string;
  ollamaModel?: string;
  githubToken?: string;
  defaultLang?: OutputLang;
  defaultTargetTool?: TargetTool;
  defaultOutputMode?: OutputMode;
}

export function getConfigDir(): string {
  return path.join(os.homedir(), '.promptforge');
}

export function getConfigPath(): string {
  return path.join(getConfigDir(), 'config.json');
}

export function getCachePath(): string {
  return path.join(getConfigDir(), 'cache.json');
}

function parseDotEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const result: Record<string, string> = {};
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && val) {
        result[key] = val;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function loadSavedConfig(): PromptForgeConfig {
  const cfgPath = getConfigPath();
  if (!fs.existsSync(cfgPath)) return {};
  try {
    const raw = fs.readFileSync(cfgPath, 'utf-8');
    const parsed = JSON.parse(raw) as PromptForgeConfig;
    return parsed ?? {};
  } catch {
    return {};
  }
}

export function saveConfig(partial: Partial<PromptForgeConfig>): PromptForgeConfig {
  const current = loadSavedConfig();
  const next: PromptForgeConfig = { ...current, ...partial };
  const dir = getConfigDir();
  fs.mkdirSync(dir, { recursive: true });
  const cfgPath = getConfigPath();
  fs.writeFileSync(cfgPath, JSON.stringify(next, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  return next;
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export function loadEffectiveConfig(cwd: string = process.cwd()): PromptForgeConfig {
  const saved = loadSavedConfig();
  const dotEnv = {
    ...parseDotEnvFile(path.join(cwd, '.env')),
    ...parseDotEnvFile(path.join(cwd, '.env.local')),
  };

  const envVal = (key: string): string | undefined => {
    const v = process.env[key] ?? dotEnv[key];
    return v && v.trim().length > 0 ? v.trim() : undefined;
  };

  // Auto-upgrade legacy deprecated default if saved in old config
  const rawSavedModel = saved.geminiModel === 'gemini-2.5-flash' ? undefined : saved.geminiModel;

  return {
    geminiApiKey: envVal('GEMINI_API_KEY') ?? saved.geminiApiKey,
    geminiModel: envVal('GEMINI_MODEL') ?? rawSavedModel ?? DEFAULT_GEMINI_MODEL,
    ollamaHost: envVal('OLLAMA_HOST') ?? saved.ollamaHost ?? 'http://localhost:11434',
    ollamaModel: envVal('OLLAMA_MODEL') ?? saved.ollamaModel,
    githubToken: envVal('GITHUB_TOKEN') ?? saved.githubToken,
    defaultLang: saved.defaultLang ?? 'en',
    defaultTargetTool: saved.defaultTargetTool ?? 'antigravity',
    defaultOutputMode: saved.defaultOutputMode ?? 'multi-ai',
  };
}

export function resolveProvider(
  config: PromptForgeConfig,
  forceDemo: boolean = false
): ProviderType {
  if (forceDemo) return 'demo';
  if (config.geminiApiKey && config.geminiApiKey.length > 0) return 'gemini';
  if (config.ollamaModel && config.ollamaModel.length > 0) return 'ollama';
  return 'demo';
}

export function maskSecret(secret?: string): string {
  if (!secret) return '(ayarlanmadı)';
  if (secret.length <= 8) return '****';
  return `${secret.slice(0, 4)}...${secret.slice(-4)}`;
}
