export type VoiceIntent =
  | { action: 'compare'; pkgA: string; pkgB: string; raw: string }
  | { action: 'verify'; target: string; raw: string }
  | { action: 'scan'; raw: string }
  | { action: 'resume'; raw: string }
  | { action: 'rules'; raw: string }
  | { action: 'config'; showOnly: boolean; raw: string }
  | { action: 'help'; raw: string }
  | { action: 'idea'; idea: string; raw: string };

/**
 * Maps common spoken library/framework names (Turkish/English pronunciation)
 * to their exact npm package names.
 */
const SPOKEN_PACKAGE_ALIASES: Record<string, string> = {
  next: 'next',
  nextjs: 'next',
  'next js': 'next',
  'next.js': 'next',
  react: 'react',
  reactjs: 'react',
  'react js': 'react',
  vue: 'vue',
  vuejs: 'vue',
  svelte: 'svelte',
  angular: '@angular/core',
  astro: 'astro',
  vite: 'vite',
  express: 'express',
  expressjs: 'express',
  fastify: 'fastify',
  hono: 'hono',
  nestjs: '@nestjs/core',
  'nest js': '@nestjs/core',
  prisma: 'prisma',
  drizzle: 'drizzle-orm',
  'drizzle orm': 'drizzle-orm',
  'drizzle-orm': 'drizzle-orm',
  supabase: '@supabase/supabase-js',
  firebase: 'firebase',
  mongoose: 'mongoose',
  sequelize: 'sequelize',
  typeorm: 'typeorm',
  zod: 'zod',
  yup: 'yup',
  valibot: 'valibot',
  tailwind: 'tailwindcss',
  tailwindcss: 'tailwindcss',
  'tailwind css': 'tailwindcss',
  stripe: 'stripe',
  resend: 'resend',
  clerk: '@clerk/nextjs',
  nextauth: 'next-auth',
  'next auth': 'next-auth',
  zustand: 'zustand',
  redux: '@reduxjs/toolkit',
  axios: 'axios',
  vitest: 'vitest',
  jest: 'jest',
  playwright: '@playwright/test',
  typescript: 'typescript',
  lucide: 'lucide-react',
  'lucide react': 'lucide-react',
  shadcn: 'shadcn',
  openai: 'openai',
  gemini: '@google/genai',
  langchain: 'langchain',
};

/**
 * Strips common Turkish possessive/accusative suffixes from a spoken package token
 * (e.g. "drizzle'ı", "prisma'yı", "zod'u", "stripe'ı", "react'i").
 */
export function normalizeSpokenPackage(rawToken: string): string {
  let cleaned = rawToken
    .toLowerCase()
    .trim()
    // Strip trailing punctuation
    .replace(/[.,!?;:"`]+$/g, '')
    .replace(/^[.,!?;:"`]+/g, '')
    // Strip apostrophe + Turkish suffixes (drizzle'ı, prisma'yı, react'i, zod'u, vue'yu)
    .replace(/['’ʼ](?:y?[ıiuü]|n?[ıiuü]|d[ae]n?|t[ae]n?|l[ae]|n[ıiuü]n)$/i, '')
    // Strip trailing filler words like "paketini", "kütüphanesini", "paketi"
    .replace(/\s+(?:paketini|paketi|kütüphanesini|kütüphanesi|eklentisini|eklentisi|reposunu|reposu|library|package)$/i, '')
    .trim();

  // Handle glued Turkish suffix without apostrophe for known aliases (e.g. "prismayı", "zodu", "drizzleı")
  if (SPOKEN_PACKAGE_ALIASES[cleaned]) {
    return SPOKEN_PACKAGE_ALIASES[cleaned];
  }

  const strippedGlued = cleaned.replace(/(?:y[ıiuü]|[ıiuü])$/i, '');
  if (strippedGlued.length >= 2 && SPOKEN_PACKAGE_ALIASES[strippedGlued]) {
    return SPOKEN_PACKAGE_ALIASES[strippedGlued];
  }

  return cleaned.replace(/\s+/g, '-');
}

/**
 * Routes a transcribed Turkish or English voice utterance into a structured PromptForge command.
 */
export function routeVoiceTranscript(rawTranscript: string): VoiceIntent {
  const raw = rawTranscript.trim();
  const normalized = raw
    .toLowerCase()
    .replace(/[?!.,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // 1. Compare two packages
  // e.g. "prisma ile drizzle'ı karşılaştır", "react ve vue kıyasla", "compare prisma and drizzle"
  const compareTr = normalized.match(
    /^(.+?)\s+(?:ile|ve|vs\.?|versus)\s+(.+?)\s+(?:karşılaştır|kıyasla|farkı\s+ne|hangisi\s+(?:daha\s+)?iyi)/i
  );
  if (compareTr) {
    const pkgA = normalizeSpokenPackage(compareTr[1]);
    const pkgB = normalizeSpokenPackage(compareTr[2]);
    if (pkgA && pkgB) {
      return { action: 'compare', pkgA, pkgB, raw };
    }
  }

  const compareEn = normalized.match(
    /^(?:compare|diff)\s+(.+?)\s+(?:and|with|vs\.?|versus)\s+(.+)$/i
  );
  if (compareEn) {
    const pkgA = normalizeSpokenPackage(compareEn[1]);
    const pkgB = normalizeSpokenPackage(compareEn[2]);
    if (pkgA && pkgB) {
      return { action: 'compare', pkgA, pkgB, raw };
    }
  }

  // 2. Verify a single package or repo
  // e.g. "zod paketini doğrula", "stripe güvenilir mi", "verify axios"
  const verifyTr = normalized.match(
    /^(.+?)\s+(?:paketini|paketi|kütüphanesini|eklentisini|reposunu)?\s*(?:doğrula|kontrol\s+et|güvenilir\s+mi|güncel\s+mi|var\s+mı)$/i
  );
  if (verifyTr && !/proje|paketleri|bağımlılık/.test(verifyTr[1])) {
    const target = normalizeSpokenPackage(verifyTr[1]);
    if (target) {
      return { action: 'verify', target, raw };
    }
  }

  const verifyEn = normalized.match(/^(?:verify|check)\s+(.+)$/i);
  if (verifyEn && !/project|dependencies/.test(verifyEn[1])) {
    const target = normalizeSpokenPackage(verifyEn[1]);
    if (target) {
      return { action: 'verify', target, raw };
    }
  }

  // 3. Resume existing project ("kaldığım yerden devam et", "projeye devam et", "nerede kaldım", "resume project")
  if (
    /(?:kaldığım\s+yerden|projeye\s+devam|nerede\s+kaldı[mk]|devam\s+promptu)|^resume(?:\s+project)?$|^pf\s+resume$/i.test(
      normalized
    )
  ) {
    return { action: 'resume', raw };
  }

  // 4. Scan existing project
  if (
    /(?:projeyi|klasörü|paketleri|bağımlılıkları)\s*(?:tara|kontrol\s+et|analiz\s+et)|^scan(?:\s+project)?$|^pf\s+scan$/i.test(
      normalized
    )
  ) {
    return { action: 'scan', raw };
  }

  // 4. Generate AGENTS.md rules file
  if (
    /(?:kural\s+dosyası|agents?\s*\.?md|agents?\s+dosyası|ai\s+kuralları).*(?:oluştur|üret|yap|yaz)|^(?:generate|create)\s+rules$/i.test(
      normalized
    )
  ) {
    return { action: 'rules', raw };
  }

  // 5. Config show / interactive setup
  if (
    /(?:ayarları|yapılandırmayı|konfigürasyonu)\s*(?:göster|listele)|^show\s+config$/i.test(
      normalized
    )
  ) {
    return { action: 'config', showOnly: true, raw };
  }
  if (
    /(?:ayarları|yapılandırmayı|konfigürasyonu)\s*(?:aç|düzenle|değiştir|yap)|^open\s+config$|^config$/i.test(
      normalized
    )
  ) {
    return { action: 'config', showOnly: false, raw };
  }

  // 6. Help
  if (/^(?:yardım|komutları\s+göster|neler\s+yapabilirsin|help)$/i.test(normalized)) {
    return { action: 'help', raw };
  }

  // 7. Default: Treat spoken sentence as a new application idea!
  return { action: 'idea', idea: raw, raw };
}
