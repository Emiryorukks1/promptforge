import { describe, expect, it } from 'vitest';
import {
  normalizeSpokenPackage,
  routeVoiceTranscript,
} from '../src/core/voiceRouter.js';

describe('voice command router & Turkish spoken package aliases', () => {
  it('normalizes Turkish suffixes and spoken library aliases', () => {
    expect(normalizeSpokenPackage("drizzle'ı")).toBe('drizzle-orm');
    expect(normalizeSpokenPackage("prisma'yı")).toBe('prisma');
    expect(normalizeSpokenPackage("supabase'i")).toBe('@supabase/supabase-js');
    expect(normalizeSpokenPackage('next js')).toBe('next');
    expect(normalizeSpokenPackage('zod paketini')).toBe('zod');
    expect(normalizeSpokenPackage('tailwind css')).toBe('tailwindcss');
  });

  it('routes Turkish and English compare commands', () => {
    expect(routeVoiceTranscript("Prisma ile Drizzle'ı karşılaştır")).toEqual({
      action: 'compare',
      pkgA: 'prisma',
      pkgB: 'drizzle-orm',
      raw: "Prisma ile Drizzle'ı karşılaştır",
    });

    expect(routeVoiceTranscript('compare react and vue')).toEqual({
      action: 'compare',
      pkgA: 'react',
      pkgB: 'vue',
      raw: 'compare react and vue',
    });
  });

  it('routes verify commands in Turkish and English', () => {
    expect(routeVoiceTranscript('Zod paketini doğrula')).toEqual({
      action: 'verify',
      target: 'zod',
      raw: 'Zod paketini doğrula',
    });

    expect(routeVoiceTranscript('Stripe güvenilir mi?')).toEqual({
      action: 'verify',
      target: 'stripe',
      raw: 'Stripe güvenilir mi?',
    });

    expect(routeVoiceTranscript('verify axios')).toEqual({
      action: 'verify',
      target: 'axios',
      raw: 'verify axios',
    });
  });

  it('routes scan, resume, rules, and config voice commands', () => {
    expect(routeVoiceTranscript('Projeyi tara').action).toBe('scan');
    expect(routeVoiceTranscript('Bağımlılıkları kontrol et').action).toBe('scan');
    expect(routeVoiceTranscript('Kaldığım yerden devam et').action).toBe('resume');
    expect(routeVoiceTranscript('Nerede kaldım?').action).toBe('resume');
    expect(routeVoiceTranscript('resume project').action).toBe('resume');
    expect(routeVoiceTranscript('Kural dosyası oluştur').action).toBe('rules');
    expect(routeVoiceTranscript('AGENTS dosyası yap').action).toBe('rules');

    const showCfg = routeVoiceTranscript('Ayarları göster');
    expect(showCfg).toEqual({
      action: 'config',
      showOnly: true,
      raw: 'Ayarları göster',
    });

    const openCfg = routeVoiceTranscript('Ayarları aç');
    expect(openCfg).toEqual({
      action: 'config',
      showOnly: false,
      raw: 'Ayarları aç',
    });
  });

  it('routes freeform app descriptions to the TUI idea wizard', () => {
    const res = routeVoiceTranscript(
      'Kuaförler için online randevu ve e-posta hatırlatma uygulaması yapmak istiyorum'
    );
    expect(res.action).toBe('idea');
    if (res.action === 'idea') {
      expect(res.idea).toContain('Kuaförler');
    }
  });
});
