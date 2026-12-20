import { describe, expect, it } from 'vitest';
import {
  analyzeIdea,
  extractJsonFromText,
  generatePromptOutput,
  refinePromptOutput,
} from '../src/core/llm.js';
import { AnalysisResultSchema } from '../src/core/schema.js';

describe('LLM pipeline & JSON parsing', () => {
  it('extracts JSON wrapped in markdown code fences', () => {
    const raw = 'Here is the plan:\n```json\n{"hello": "world", "count": 4}\n```\nDone!';
    expect(extractJsonFromText(raw)).toEqual({ hello: 'world', count: 4 });
  });

  it('runs demo analysis end-to-end and validates against AnalysisResultSchema', async () => {
    const analysis = await analyzeIdea('Kuaförler için online randevu uygulaması', {
      provider: 'demo',
      config: {},
      skipRegistryVerify: true,
    });

    const parsed = AnalysisResultSchema.parse(analysis);
    expect(parsed.questions.length).toBeGreaterThanOrEqual(2);
    expect(parsed.suggestions.length).toBeGreaterThanOrEqual(8);
  });

  it('generates both single Master Prompt and 4-stage Multi-AI Playbook in demo mode', async () => {
    const analysis = await analyzeIdea('AI destekli not uygulaması', {
      provider: 'demo',
      config: {},
      skipRegistryVerify: true,
    });

    const selected = analysis.suggestions.filter((s) => s.recommended);

    const multi = await generatePromptOutput(
      {
        idea: 'AI destekli not uygulaması',
        projectTitle: analysis.projectTitle,
        summary: analysis.summary,
        selectedSuggestions: selected,
        answers: { Hedef: 'CV Portfolyo' },
        targetTool: 'antigravity',
        outputMode: 'multi-ai',
        outputLang: 'en',
      },
      { provider: 'demo', config: {} }
    );

    expect(multi.mode).toBe('multi-ai');
    expect(multi.stages?.length).toBe(4);
    expect(multi.stages?.[0].recommendedAi).toBeTruthy();
    expect(multi.stages?.[0].turkishSummary).toBeTruthy();
    expect(multi.turkishSummary).toContain('Dahil edilenler');
    expect(multi.installCommands.length).toBeGreaterThan(0);

    const single = await generatePromptOutput(
      {
        idea: 'AI destekli not uygulaması',
        projectTitle: analysis.projectTitle,
        summary: analysis.summary,
        selectedSuggestions: selected,
        answers: {},
        targetTool: 'cursor',
        outputMode: 'single',
        outputLang: 'tr',
      },
      { provider: 'demo', config: {} }
    );

    expect(single.mode).toBe('single');
    expect(single.masterPrompt).toContain('Cursor IDE');

    const refined = await refinePromptOutput(
      multi,
      'Google ile giriş ve karanlık mod desteği ekle',
      1,
      { provider: 'demo', config: {} }
    );

    expect(refined.stages?.[1].prompt).toContain('Google ile giriş ve karanlık mod desteği ekle');
    expect(refined.stages?.[0].prompt).toBe(multi.stages?.[0].prompt);
  });
});
