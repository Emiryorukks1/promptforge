import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanProject } from '../src/core/scanner.js';
import type { FetchLike } from '../src/core/registry.js';

describe('project dependency scanner (pf scan)', () => {
  it('detects project stack and recommends missing zod/vitest packages', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptforge-scan-'));
    try {
      fs.writeFileSync(
        path.join(tmpDir, 'package.json'),
        JSON.stringify({
          name: 'sample-next-app',
          dependencies: {
            next: '^15.0.0',
            react: '^18.3.0',
          },
          devDependencies: {
            typescript: '^5.7.0',
          },
        }),
        'utf-8'
      );

      const mockFetch: FetchLike = async () =>
        new Response(JSON.stringify({ version: '15.0.0', license: 'MIT' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });

      const report = await scanProject(tmpDir, {
        fetchFn: mockFetch,
        bypassCache: true,
      });

      expect(report.projectName).toBe('sample-next-app');
      expect(report.detectedStack).toContain('Next.js');
      expect(report.detectedStack).toContain('TypeScript');
      expect(report.recommendedAdditions.map((r) => r.npm)).toContain('zod');
      expect(report.recommendedAdditions.map((r) => r.npm)).toContain('vitest');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
