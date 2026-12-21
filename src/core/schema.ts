import { z } from 'zod';

export const CategorySchema = z.enum([
  'platform',
  'language',
  'framework',
  'database',
  'library',
  'github-repo',
  'service',
  'feature',
]);

export type Category = z.infer<typeof CategorySchema>;

export const CATEGORY_LABELS: Record<Category, string> = {
  platform: 'Platform',
  language: 'Programlama Dili',
  framework: 'Framework',
  database: 'Veritabanı & ORM',
  library: 'Kütüphane / Eklenti',
  'github-repo': 'GitHub Repo / Şablon',
  service: 'Servis & API',
  feature: 'Temel Özellik',
};

export const VerificationStatusSchema = z.enum([
  'verified',
  'warning',
  'unverified',
  'skipped',
]);

export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const VerificationMetaSchema = z.object({
  status: VerificationStatusSchema,
  npmVersion: z.string().optional(),
  npmWeeklyDownloads: z.number().optional(),
  npmDescription: z.string().optional(),
  githubStars: z.number().optional(),
  githubLicense: z.string().optional(),
  githubLastPush: z.string().optional(),
  githubArchived: z.boolean().optional(),
  githubUrl: z.string().optional(),
  warning: z.string().optional(),
});

export type VerificationMeta = z.infer<typeof VerificationMetaSchema>;

export const SuggestionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: CategorySchema,
  reason: z.string().min(1),
  recommended: z.boolean(),
  npm: z.string().optional(),
  repo: z.string().optional(),
  envVars: z.array(z.string()).optional(),
  meta: VerificationMetaSchema.optional(),
});

export type Suggestion = z.infer<typeof SuggestionSchema>;

export const ClarifyQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  options: z.array(z.string().min(1)).min(2),
});

export type ClarifyQuestion = z.infer<typeof ClarifyQuestionSchema>;

export const AnalysisResultSchema = z.object({
  projectTitle: z.string().min(1),
  summary: z.string().min(1),
  questions: z.array(ClarifyQuestionSchema),
  suggestions: z.array(SuggestionSchema).min(1),
});

export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

export const TargetToolSchema = z.enum([
  'antigravity',
  'cursor',
  'claude-code',
  'lovable',
  'general',
]);

export type TargetTool = z.infer<typeof TargetToolSchema>;

export const TARGET_TOOL_LABELS: Record<TargetTool, string> = {
  antigravity: 'Antigravity (Google)',
  cursor: 'Cursor IDE',
  'claude-code': 'Claude Code CLI',
  lovable: 'Lovable / Bolt / v0',
  general: 'Genel (Her YZ için)',
};

export const OutputModeSchema = z.enum(['single', 'multi-ai']);
export type OutputMode = z.infer<typeof OutputModeSchema>;

export const OutputLangSchema = z.enum(['en', 'tr']);
export type OutputLang = z.infer<typeof OutputLangSchema>;

export const MultiAiStageSchema = z.object({
  filename: z.string().min(1),
  stageTitle: z.string().min(1),
  recommendedAi: z.string().min(1),
  whyThisAi: z.string().min(1),
  turkishSummary: z.string().optional(),
  prompt: z.string().min(1),
});

export type MultiAiStage = z.infer<typeof MultiAiStageSchema>;

export const GeneratedOutputSchema = z.object({
  mode: OutputModeSchema,
  turkishSummary: z.string().optional(),
  masterPrompt: z.string().optional(),
  stages: z.array(MultiAiStageSchema).optional(),
  installCommands: z.array(z.string()),
  envTemplate: z.string(),
  rulesContent: z.string(),
  projectPlanContent: z.string().optional(),
});

export type GeneratedOutput = z.infer<typeof GeneratedOutputSchema>;

export type ProviderType = 'gemini' | 'ollama' | 'demo';

export interface GenerateRequest {
  idea: string;
  projectTitle: string;
  summary: string;
  selectedSuggestions: Suggestion[];
  answers: Record<string, string>;
  targetTool: TargetTool;
  outputMode: OutputMode;
  outputLang: OutputLang;
}
