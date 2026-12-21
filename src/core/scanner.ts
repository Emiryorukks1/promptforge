import fs from 'node:fs';
import path from 'node:path';
import { verifyPackageOrRepo, type VerifyOptions } from './registry.js';
import type { Suggestion, VerificationMeta } from './schema.js';

export interface ScannedPackage {
  name: string;
  declaredVersion: string;
  isDev: boolean;
  meta: VerificationMeta;
}

export interface ProjectScanReport {
  projectName: string;
  packageJsonPath: string;
  totalDeps: number;
  detectedStack: string[];
  flaggedPackages: ScannedPackage[];
  recommendedAdditions: Suggestion[];
}

export async function scanProject(
  cwd: string,
  options: VerifyOptions & { maxVerify?: number } = {}
): Promise<ProjectScanReport> {
  const pkgPath = path.join(cwd, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    throw new Error(`Bu klasörde package.json bulunamadı: ${cwd}`);
  }

  let pkg: {
    name?: string;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  } catch {
    throw new Error(`package.json dosyası geçerli JSON formatında değil: ${pkgPath}`);
  }

  const deps = pkg.dependencies ?? {};
  const devDeps = pkg.devDependencies ?? {};
  const allDepNames = new Set([...Object.keys(deps), ...Object.keys(devDeps)]);

  const detectedStack: string[] = [];
  const stackChecks: Array<[string, string]> = [
    ['next', 'Next.js'],
    ['react', 'React'],
    ['vue', 'Vue'],
    ['svelte', 'Svelte'],
    ['express', 'Express'],
    ['fastify', 'Fastify'],
    ['hono', 'Hono'],
    ['typescript', 'TypeScript'],
    ['tailwindcss', 'Tailwind CSS'],
    ['prisma', 'Prisma ORM'],
    ['drizzle-orm', 'Drizzle ORM'],
    ['@supabase/supabase-js', 'Supabase'],
    ['ink', 'Ink (Terminal UI)'],
    ['vitest', 'Vitest'],
    ['jest', 'Jest'],
  ];

  for (const [dep, label] of stackChecks) {
    if (allDepNames.has(dep)) detectedStack.push(label);
  }

  // Verify top N production dependencies (skip @types/*)
  const maxVerify = options.maxVerify ?? 10;
  const targets = [
    ...Object.entries(deps).map(([name, ver]) => ({ name, ver, isDev: false })),
    ...Object.entries(devDeps)
      .filter(([name]) => !name.startsWith('@types/'))
      .map(([name, ver]) => ({ name, ver, isDev: true })),
  ].slice(0, maxVerify);

  const verifiedList: ScannedPackage[] = await Promise.all(
    targets.map(async (t) => ({
      name: t.name,
      declaredVersion: t.ver,
      isDev: t.isDev,
      meta: await verifyPackageOrRepo({ npm: t.name }, options),
    }))
  );

  const flaggedPackages = verifiedList.filter(
    (item) => item.meta.status === 'warning' || item.meta.status === 'unverified'
  );

  // Recommend missing high-value ecosystem companions
  const recommendedAdditions: Suggestion[] = [];

  if (!allDepNames.has('zod') && !allDepNames.has('valibot') && !allDepNames.has('yup')) {
    recommendedAdditions.push({
      id: 'add-zod',
      name: 'Zod',
      category: 'library',
      reason: 'Projede çalışma zamanı şema/veri doğrulama kütüphanesi tespit edilmedi.',
      recommended: true,
      npm: 'zod',
      repo: 'colinhacks/zod',
    });
  }

  if (!allDepNames.has('vitest') && !allDepNames.has('jest') && !allDepNames.has('playwright')) {
    recommendedAdditions.push({
      id: 'add-vitest',
      name: 'Vitest',
      category: 'library',
      reason: 'Projede otomatik test altyapısı görünmüyor; modern TS projeleri için Vitest önerilir.',
      recommended: true,
      npm: 'vitest',
      repo: 'vitest-dev/vitest',
    });
  }

  if (
    (allDepNames.has('next') || (allDepNames.has('react') && !allDepNames.has('ink'))) &&
    !allDepNames.has('lucide-react')
  ) {
    recommendedAdditions.push({
      id: 'add-lucide',
      name: 'Lucide React',
      category: 'library',
      reason: 'React/Next.js arayüzleri için hafif ve modern açık kaynak ikon paketi.',
      recommended: false,
      npm: 'lucide-react',
      repo: 'lucide-icons/lucide',
    });
  }

  if (
    (allDepNames.has('express') || allDepNames.has('next')) &&
    !allDepNames.has('@upstash/ratelimit') &&
    !allDepNames.has('express-rate-limit')
  ) {
    recommendedAdditions.push({
      id: 'add-ratelimit',
      name: 'Rate Limiting (Upstash / Express)',
      category: 'library',
      reason: 'API uçlarını aşırı isteklerden korumak için hız sınırlayıcı eklenmesi önerilir.',
      recommended: false,
      npm: allDepNames.has('express') ? 'express-rate-limit' : '@upstash/ratelimit',
    });
  }

  return {
    projectName: pkg.name ?? path.basename(cwd),
    packageJsonPath: pkgPath,
    totalDeps: allDepNames.size,
    detectedStack,
    flaggedPackages,
    recommendedAdditions,
  };
}
