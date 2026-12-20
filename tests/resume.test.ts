import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  analyzeResumeProject,
  collectProjectSnapshot,
  generateResumePromptOutput,
} from '../src/core/resume.js';

describe('project context recovery & continuation (pf resume)', () => {
  it('collects project stack, file tree, and TODO/FIXME markers cleanly', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptforge-resume-'));
    try {
      fs.writeFileSync(
        path.join(tmpDir, 'package.json'),
        JSON.stringify({
          name: 'barber-booking',
          dependencies: { next: '^15.0.0', prisma: '^6.0.0' },
          devDependencies: { typescript: '^5.7.0' },
        }),
        'utf-8'
      );
      fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, 'src', 'booking.ts'),
        `export function createBooking() {\n  // TODO: add SMS reminder integration\n  // FIXME: prevent overlapping time slots\n  return true;\n}\n`,
        'utf-8'
      );

      const snapshot = collectProjectSnapshot(tmpDir);
      expect(snapshot.projectName).toBe('barber-booking');
      expect(snapshot.detectedStack).toContain('Next.js');
      expect(snapshot.detectedStack).toContain('Prisma ORM');
      expect(snapshot.hasTests).toBe(false);
      expect(snapshot.todos.length).toBe(2);
      expect(snapshot.todos[0].file).toBe('src/booking.ts');
      expect(snapshot.todos[0].text).toContain('SMS reminder');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('produces actionable resume tasks and a continuation prompt with custom user goal', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptforge-resume-gen-'));
    try {
      fs.writeFileSync(
        path.join(tmpDir, 'package.json'),
        JSON.stringify({
          name: 'study-ai',
          dependencies: { react: '^18.3.0', zod: '^3.24.0' },
        }),
        'utf-8'
      );
      fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, 'src', 'pdf.ts'),
        `// TODO: parse multi-column PDF pages\nexport const ok = true;\n`,
        'utf-8'
      );

      const snapshot = collectProjectSnapshot(tmpDir);
      const analysis = await analyzeResumeProject(snapshot, {
        provider: 'demo',
        config: {},
      });

      expect(analysis.whereYouLeftOff).toContain('study-ai');
      expect(analysis.nextTasks.some((t) => t.category === 'fix-todo')).toBe(true);
      expect(analysis.nextTasks.some((t) => t.id === 'add-tests')).toBe(true);

      const selected = analysis.nextTasks.filter((t) => t.recommended);
      const out = await generateResumePromptOutput(
        snapshot,
        analysis,
        selected,
        'Karanlık mod ve PDF özetini Markdown dışa aktarma ekle',
        { provider: 'demo', config: {}, outputLang: 'tr' }
      );

      expect(out.mode).toBe('single');
      expect(out.masterPrompt).toContain('study-ai');
      expect(out.masterPrompt).toContain('parse multi-column PDF pages');
      expect(out.masterPrompt).toContain('Markdown dışa aktarma ekle');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
