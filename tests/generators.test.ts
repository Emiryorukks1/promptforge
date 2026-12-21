import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildEnvTemplate,
  buildInstallCommands,
  buildProjectPlanFile,
  buildRulesFile,
  saveOutputToDisk,
} from '../src/core/generators.js';
import type { GeneratedOutput, Suggestion } from '../src/core/schema.js';

const SAMPLE_SUGGESTIONS: Suggestion[] = [
  {
    id: 'fw-next',
    name: 'Next.js',
    category: 'framework',
    reason: 'Full-stack React framework',
    recommended: true,
    npm: 'next',
    meta: { status: 'verified', npmVersion: '15.2.0', githubStars: 130000 },
  },
  {
    id: 'db-supabase',
    name: 'Supabase',
    category: 'database',
    reason: 'Postgres + Auth',
    recommended: true,
    npm: '@supabase/supabase-js',
  },
  {
    id: 'srv-stripe',
    name: 'Stripe',
    category: 'service',
    reason: 'Payments',
    recommended: true,
    npm: 'stripe',
  },
  {
    id: 'feat-auth',
    name: 'Role Based Access',
    category: 'feature',
    reason: 'Security',
    recommended: true,
  },
];

describe('generators (install commands, env, AGENTS.md, multi-AI disk export)', () => {
  it('builds deduplicated npm install commands', () => {
    const cmds = buildInstallCommands([
      ...SAMPLE_SUGGESTIONS,
      { ...SAMPLE_SUGGESTIONS[0], id: 'dup' },
    ]);
    expect(cmds).toEqual(['npm install next @supabase/supabase-js stripe']);
  });

  it('generates .env.example with known service keys and docs URLs', () => {
    const env = buildEnvTemplate(SAMPLE_SUGGESTIONS);
    expect(env).toContain('NEXT_PUBLIC_SUPABASE_URL=');
    expect(env).toContain('STRIPE_SECRET_KEY=');
    expect(env).toContain('https://dashboard.stripe.com/apikeys');
  });

  it('generates AGENTS.md rule file containing approved stack', () => {
    const rules = buildRulesFile('Randevu App', 'Kuaför randevu sistemi', SAMPLE_SUGGESTIONS);
    expect(rules).toContain('# AGENTS.md — Randevu App');
    expect(rules).toContain('**Next.js** (`next`) v15.2.0');
    expect(rules).toContain('No Hallucinated Dependencies');
  });

  it('saves Multi-AI playbook folder, .env.example, and AGENTS.md to disk', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptforge-test-'));
    try {
      const output: GeneratedOutput = {
        mode: 'multi-ai',
        stages: [
          {
            filename: '01-architecture-prd.md',
            stageTitle: '1. Mimari',
            recommendedAi: 'Claude / Gemini Pro',
            whyThisAi: 'Derin planlama',
            prompt: '# Stage 1 Content',
          },
          {
            filename: '02-ui-frontend.md',
            stageTitle: '2. Arayüz',
            recommendedAi: 'v0.dev / Lovable',
            whyThisAi: 'Hızlı UI',
            prompt: '# Stage 2 Content',
          },
        ],
        installCommands: ['npm install next'],
        envTemplate: 'STRIPE_SECRET_KEY=\n',
        rulesContent: '# AGENTS.md\n',
        projectPlanContent: buildProjectPlanFile(
          'Randevu App',
          'Kuaför randevu',
          'Özet',
          SAMPLE_SUGGESTIONS,
          { Hedef: 'MVP' },
          ['npm install next']
        ),
      };

      const written = saveOutputToDisk(tmpDir, output, {
        includeEnv: true,
        includeRules: true,
        includePlan: true,
      });

      expect(written.length).toBe(6);
      expect(fs.existsSync(path.join(tmpDir, 'prompts', '00-PLAYBOOK.md'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'prompts', '01-architecture-prd.md'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'prompts', '02-ui-frontend.md'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'PROJECT_PLAN.md'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, '.env.example'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'AGENTS.md'))).toBe(true);

      // Prompt files remain 100% tool-neutral (no AI recommendation comment injected inside)
      const stage1File = fs.readFileSync(
        path.join(tmpDir, 'prompts', '01-architecture-prd.md'),
        'utf-8'
      );
      expect(stage1File).not.toContain('Önerilen YZ');

      const planFile = fs.readFileSync(path.join(tmpDir, 'PROJECT_PLAN.md'), 'utf-8');
      expect(planFile).toContain('Ürün Kapsamı (PRD)');
      expect(planFile).toContain('Faz Bazlı Yol Haritası');

      const playbook = fs.readFileSync(path.join(tmpDir, 'prompts', '00-PLAYBOOK.md'), 'utf-8');
      expect(playbook).toContain('Claude / Gemini Pro');
      expect(playbook).toContain('v0.dev / Lovable');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
