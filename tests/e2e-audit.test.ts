import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildIdeaSummaryFromChat,
  formatSmartReposForChat,
  parseSlashCommand,
  sendChatTurn,
  smartSearchAndExplainRepos,
  type ChatMessage,
} from '../src/core/chat.js';
import { saveOutputToDisk } from '../src/core/generators.js';
import {
  analyzeIdea,
  extractJsonFromText,
  formatFriendlyLlmError,
  generatePromptOutput,
  refinePromptOutput,
  sanitizeRawAnalysis,
} from '../src/core/llm.js';
import {
  embedReposIntoOutput,
  fetchAndSummarizeReadme,
  recommendReposForPrompt,
} from '../src/core/promptRepos.js';
import {
  clearRegistryCache,
  findModularRepos,
  searchGithubRepos,
  verifyPackageOrRepo,
  type FetchLike,
} from '../src/core/registry.js';
import {
  analyzeResumeProject,
  collectProjectSnapshot,
  generateResumePromptOutput,
} from '../src/core/resume.js';
import { scanProject } from '../src/core/scanner.js';
import { AnalysisResultSchema } from '../src/core/schema.js';
import { routeVoiceTranscript } from '../src/core/voiceRouter.js';

describe('E2E Full-System Audit & Multi-Scenario Stress Suite', () => {
  it('handles 7 diverse real-world app ideas end-to-end (chat -> analyze -> generate -> refine -> repo embed -> save)', async () => {
    const scenarios = [
      'Kuaförler için online randevu, SMS hatırlatma ve Iyzico ödeme sistemi',
      'Öğrenciler için PDF ders notlarından soru ve özet çıkaran yapay zeka uygulaması',
      'Küçük işletmeler için stok, fatura ve e-ticaret yönetim paneli',
      'Mobil fitness ve kalori takip uygulaması (iOS + Android)',
      'veri',
      '   ',
      `Çok uzun karmaşık kurumsal proje: ${'özellik modül ekran veritabanı analiz '.repeat(80)}`,
    ];

    for (const idea of scenarios) {
      // 1. Multi-turn chat
      const r1 = await sendChatTurn([], idea || 'Web uygulaması', {
        provider: 'demo',
        config: {},
      });
      expect(r1.length).toBeGreaterThan(20);

      const history: ChatMessage[] = [
        { id: 'welcome', role: 'assistant', content: 'Hoş geldin!' },
        { id: 'u1', role: 'user', content: idea || 'Web uygulaması' },
        { id: 'a1', role: 'assistant', content: r1 },
        { id: 'u2', role: 'user', content: 'Maliyeti sıfır olsun ve ödeme ekle' },
      ];
      const compiled = buildIdeaSummaryFromChat(history);
      expect(compiled).not.toContain('Hoş geldin');
      expect(compiled.length).toBeGreaterThan(10);

      // 2. Analyze idea
      const analysis = await analyzeIdea(compiled, {
        provider: 'demo',
        config: {},
        skipRegistryVerify: true,
      });
      expect(AnalysisResultSchema.parse(analysis).suggestions.length).toBeGreaterThanOrEqual(5);

      // 3. Generate both Multi-AI & Single prompts with Turkish summaries
      const selected = analysis.suggestions.filter((s) => s.recommended);
      const multi = await generatePromptOutput(
        {
          idea: compiled,
          projectTitle: analysis.projectTitle,
          summary: analysis.summary,
          selectedSuggestions: selected.length > 0 ? selected : analysis.suggestions.slice(0, 4),
          answers: { Hedef: 'CV Portfolyo' },
          targetTool: 'antigravity',
          outputMode: 'multi-ai',
          outputLang: 'en',
        },
        { provider: 'demo', config: {} }
      );

      expect(multi.stages?.length).toBe(4);
      expect(multi.turkishSummary).toBeTruthy();
      expect(multi.stages?.[1].turkishSummary).toBeTruthy();

      // 4. Follow-up refinement ([R])
      const refined = await refinePromptOutput(
        multi,
        'Google ile giriş ve karanlık mod desteği ekle',
        1,
        { provider: 'demo', config: {} }
      );
      expect(refined.stages?.[1].prompt).toContain('Google ile giriş');
      expect(refined.stages?.[1].turkishSummary).toContain('Google ile giriş');

      // 5. Prompt-driven repo recommendation + embed ([G])
      const mockGh: FetchLike = async () =>
        new Response(
          JSON.stringify({
            stargazers_count: 42000,
            pushed_at: new Date().toISOString(),
            archived: false,
            html_url: 'https://github.com/shadcn-ui/ui',
            license: { spdx_id: 'MIT' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      const recs = await recommendReposForPrompt(refined.stages![1].prompt, {
        provider: 'demo',
        config: {},
        fetchFn: mockGh,
        limit: 4,
      });
      expect(recs.length).toBeGreaterThanOrEqual(2);

      const embedded = embedReposIntoOutput(refined, recs.slice(0, 2), 1);
      expect(embedded.stages?.[1].prompt).toContain('## Selected Modular GitHub Repositories');
      expect(embedded.stages?.[1].prompt).toContain('https://github.com/');
    }
  });

  it('prevents premature /ileri or /prompt when chat only has welcome greeting', () => {
    const onlyWelcome: ChatMessage[] = [
      { id: 'welcome', role: 'assistant', content: 'Hoş geldin! Ben PromptForge.' },
    ];
    expect(buildIdeaSummaryFromChat(onlyWelcome)).toBe('');
  });

  it('handles every messy slash command formatting without failing', () => {
    const cases: Array<[string, string]> = [
      ['**/prompt**', 'prompt'],
      ['  **/stack**  ', 'stack'],
      ['`/ileri`', 'questions'],
      ['"/sorular"', 'questions'],
      ["'/repos tasarım ve veri'", 'repos'],
      ['  /REPOS   veri  ', 'repos'],
      ['/verify', 'verify'],
      ['/compare prisma', 'compare'],
      ['/yardım', 'help'],
      ['/çıkış', 'exit'],
      ['/bilinmeyenkomut', 'unknown'],
    ];

    for (const [raw, expected] of cases) {
      const parsed = parseSlashCommand(raw);
      expect(parsed?.name).toBe(expected);
    }
  });

  it('sanitizes imperfect LLM JSON (synonym categories, missing IDs, 1-option questions)', () => {
    const messyLlmOutput = {
      projectTitle: 'Özel Uygulama',
      summary: 'Test özeti',
      questions: [
        { question: 'Geçersiz tek şıklı soru?', options: ['Sadece 1'] },
        { question: 'Geçerli soru?', options: ['A', 'B'] },
      ],
      suggestions: [
        { name: 'Next.js', category: 'frontend', reason: 'UI + API', recommended: true, npm: 'next' },
        { name: 'Postgres', category: 'db', reason: 'SQL', recommended: true },
        { name: 'Stripe', category: 'payment', reason: 'Ödeme', recommended: false },
        { name: '', category: 'library', reason: 'Boş isim elenmeli', recommended: false },
      ],
    };

    const sanitized = sanitizeRawAnalysis(messyLlmOutput, 'fallback');
    const validated = AnalysisResultSchema.parse(sanitized);

    expect(validated.questions.length).toBe(1);
    expect(validated.suggestions.length).toBe(3);
    expect(validated.suggestions[0].category).toBe('framework');
    expect(validated.suggestions[1].category).toBe('database');
    expect(validated.suggestions[2].category).toBe('service');
  });

  it('formats 503 / 429 / 401 API errors into friendly Turkish guidance (never raw JSON)', () => {
    expect(
      formatFriendlyLlmError(new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}'))
    ).toContain('yoğun (503)');

    expect(
      formatFriendlyLlmError(new Error('429 RESOURCE_EXHAUSTED quota exceeded'))
    ).toContain('kotasına ulaşıldı (429)');

    expect(
      formatFriendlyLlmError(new Error('401 API_KEY_INVALID'))
    ).toContain('geçersiz veya yetkisiz');
  });

  it('survives GitHub 403 rate limits, timeouts, and offline networks gracefully', async () => {
    clearRegistryCache();
    const rateLimitedFetch: FetchLike = async () =>
      new Response(JSON.stringify({ message: 'API rate limit exceeded' }), { status: 403 });

    const offlineFetch: FetchLike = async () => {
      throw new Error('ECONNREFUSED');
    };

    const metaRateLimited = await verifyPackageOrRepo(
      { npm: 'zod', repo: 'colinhacks/zod' },
      { fetchFn: rateLimitedFetch, bypassCache: true }
    );
    expect(metaRateLimited.status).toBe('skipped');

    const reposRateLimited = await searchGithubRepos('data analytics', {
      fetchFn: rateLimitedFetch,
    });
    expect(reposRateLimited).toEqual([]);

    const modularOffline = await findModularRepos('tasarım ve veri', {
      fetchFn: offlineFetch,
      limit: 4,
    });
    expect(modularOffline.length).toBe(4); // Curated modular layer recommendations still work offline!

    const readmeOffline = await fetchAndSummarizeReadme('shadcn-ui/ui', 'test', {
      provider: 'demo',
      config: {},
      fetchFn: offlineFetch,
    });
    expect(readmeOffline).toContain('https://github.com/shadcn-ui/ui');
  });

  it('handles empty / non-git / broken package.json directories safely in scan & resume', async () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-audit-empty-'));
    const brokenDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-audit-broken-'));
    try {
      // Resume on totally empty folder (no git, no package.json) must NOT crash
      const snap = collectProjectSnapshot(emptyDir);
      expect(snap.recentCommits).toEqual([]);
      const analysis = await analyzeResumeProject(snap, { provider: 'demo', config: {} });
      expect(analysis.nextTasks.length).toBeGreaterThan(0);

      const resumeOut = await generateResumePromptOutput(
        snap,
        analysis,
        analysis.nextTasks.slice(0, 2),
        'İlk modülü kur',
        { provider: 'demo', config: {} }
      );
      const written = saveOutputToDisk(emptyDir, resumeOut, {
        singleFilename: 'RESUME_PROMPT.md',
        includeEnv: false,
        includeRules: false,
      });
      expect(written[0]).toContain('RESUME_PROMPT.md');
      expect(fs.existsSync(path.join(emptyDir, 'RESUME_PROMPT.md'))).toBe(true);

      // Scan on missing package.json throws clean Turkish error
      await expect(scanProject(emptyDir)).rejects.toThrow('package.json bulunamadı');

      // Scan on broken JSON package.json throws clean Turkish error (not raw SyntaxError)
      fs.writeFileSync(path.join(brokenDir, 'package.json'), '{ "name": "broken", }', 'utf-8');
      await expect(scanProject(brokenDir)).rejects.toThrow('geçerli JSON formatında değil');
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
      fs.rmSync(brokenDir, { recursive: true, force: true });
    }
  });

  it('routes messy Turkish and English voice utterances accurately across all actions', () => {
    expect(routeVoiceTranscript("React ile Vue'yu karşılaştır!")).toMatchObject({
      action: 'compare',
      pkgA: 'react',
      pkgB: 'vue',
    });
    expect(routeVoiceTranscript("Next.js'i doğrula")).toMatchObject({
      action: 'verify',
      target: 'next',
    });
    expect(routeVoiceTranscript('Kaldığım yerden devam et.')).toMatchObject({ action: 'resume' });
    expect(routeVoiceTranscript('Projeyi tara')).toMatchObject({ action: 'scan' });
    expect(routeVoiceTranscript('Kural dosyası oluştur')).toMatchObject({ action: 'rules' });
    expect(routeVoiceTranscript('Ayarları göster')).toMatchObject({
      action: 'config',
      showOnly: true,
    });
    expect(
      routeVoiceTranscript('Öğrenciler için interaktif tarih haritası uygulaması yapmak istiyorum')
    ).toMatchObject({ action: 'idea' });
  });

  it('extracts JSON even when wrapped in noisy LLM text and formats smart repos cleanly', async () => {
    const noisy = 'Elbette işte JSON çıktısı:\n{"a": 1, "b": "ok"}\nBaşka bir şey ister misin?';
    expect(extractJsonFromText(noisy)).toEqual({ a: 1, b: 'ok' });

    const smart = await smartSearchAndExplainRepos('tasarım ve veri', {
      provider: 'demo',
      config: {},
      limit: 4,
    });
    const formatted = formatSmartReposForChat(smart);
    expect(formatted).toContain('shadcn-ui/ui');
    expect(formatted).toContain('TanStack/table');
    expect(formatted).toContain('💡 Tavsiye:');
  });
});
