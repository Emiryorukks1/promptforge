import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { DEFAULT_GEMINI_MODEL, type PromptForgeConfig } from './config.js';
import { callGemini, extractJsonFromText, formatFriendlyLlmError } from './llm.js';
import {
  buildGithubSearchQuery,
  findModularRepos,
  formatNumberCompact,
  searchGithubRepos,
  type GithubRepoSearchResult,
} from './registry.js';
import type { ProviderType } from './schema.js';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export type SlashCommand =
  | { name: 'questions' }
  | { name: 'stack' }
  | { name: 'prompt' }
  | { name: 'repos'; query: string }
  | { name: 'verify'; target: string }
  | { name: 'compare'; pkgA: string; pkgB: string }
  | { name: 'scan' }
  | { name: 'resume' }
  | { name: 'clear' }
  | { name: 'help' }
  | { name: 'exit' }
  | { name: 'unknown'; raw: string };

export const SLASH_COMMAND_LIST: Array<{
  cmd: string;
  usage: string;
  desc: string;
}> = [
  { cmd: '/ileri', usage: '/ileri', desc: '2. Adım: Sorular → Stack → Prompt' },
  { cmd: '/stack', usage: '/stack', desc: '3. Adım: Teknoloji & Repo Seç' },
  { cmd: '/prompt', usage: '/prompt', desc: '4. Adım: Direkt Prompt Üret' },
  { cmd: '/repos', usage: '/repos <konu>', desc: 'Modüler GitHub repo ara' },
  { cmd: '/verify', usage: '/verify <paket>', desc: 'npm/GitHub paket doğrula' },
  { cmd: '/compare', usage: '/compare <p1> <p2>', desc: 'İki paketi kıyasla' },
  { cmd: '/resume', usage: '/resume', desc: 'Mevcut projeye devam et' },
  { cmd: '/scan', usage: '/scan', desc: 'package.json tara' },
  { cmd: '/clear', usage: '/clear', desc: 'Sohbeti temizle' },
  { cmd: '/yardim', usage: '/yardim', desc: 'Tüm komut örnekleri' },
  { cmd: '/cikis', usage: '/cikis', desc: 'Uygulamadan çık' },
];

export function parseSlashCommand(input: string): SlashCommand | null {
  // Strip accidental markdown wrappers like **/prompt**, `/stack`, or "/repos veri"
  const trimmed = input
    .trim()
    .replace(/^[*`"']+/, '')
    .replace(/[*`"']+$/, '')
    .trim();
  if (!trimmed.startsWith('/')) return null;

  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase().replace(/[*`"']+$/g, '');
  const rest = parts.slice(1).join(' ').trim();

  switch (cmd) {
    case '/ileri':
    case '/sorular':
    case '/sonraki':
    case '/next':
      return { name: 'questions' };
    case '/stack':
    case '/sec':
      return { name: 'stack' };
    case '/prompt':
    case '/uret':
    case '/build':
      return { name: 'prompt' };
    case '/repos':
    case '/repo':
    case '/github':
      return { name: 'repos', query: rest };
    case '/verify':
    case '/dogrula':
      return { name: 'verify', target: rest };
    case '/compare':
    case '/kiyasla':
      return {
        name: 'compare',
        pkgA: parts[1] ?? '',
        pkgB: parts[2] ?? '',
      };
    case '/scan':
    case '/tara':
      return { name: 'scan' };
    case '/resume':
    case '/devam':
      return { name: 'resume' };
    case '/clear':
    case '/temizle':
      return { name: 'clear' };
    case '/yardim':
    case '/yardım':
    case '/help':
    case '/komutlar':
      return { name: 'help' };
    case '/cikis':
    case '/çıkış':
    case '/exit':
    case '/quit':
      return { name: 'exit' };
    default:
      return { name: 'unknown', raw: trimmed };
  }
}

const CHAT_SYSTEM_INSTRUCTION = `You are PromptForge AI, a Principal Software Architect & Open-Source Advisor inside a developer's terminal.
Your job is to have a natural, helpful, interactive engineering conversation in TURKISH (unless the user writes in English) to help the developer brainstorm, clarify, and refine their software/app idea before generating code prompts.

RULES:
1. Be concise, practical, and direct — format cleanly for a terminal screen (short paragraphs and bullet points, no giant walls of text).
2. Ask smart architectural follow-up questions naturally when details are missing (platform, scale, auth, payment, data model, deployment).
3. Recommend real, actively maintained MODULAR building-block open-source repos piece by piece (e.g. UI/Design layer: shadcn-ui/ui + motion; Data/Charts layer: TanStack/table + recharts + drizzle-orm; Auth layer: better-auth) — NEVER suggest cloning a monolithic full-app template when modular building blocks are cleaner.
4. Remember every constraint, chosen repo, or preference the user stated earlier in the conversation.
5. When the idea feels mature enough (or when the user asks how to move to the next step), remind them using PLAIN text (NEVER wrap commands in ** or backticks because this terminal displays asterisks literally): write plain /ileri (Sorulara geç), /stack (Teknoloji seç), or /prompt (Direkt prompt üret).`;

const GEMINI_FALLBACK_MODELS = [
  DEFAULT_GEMINI_MODEL,
  'gemini-3.5-flash',
  'gemini-flash-latest',
];

async function callGeminiMultiTurn(
  config: PromptForgeConfig,
  history: ChatMessage[]
): Promise<string> {
  if (!config.geminiApiKey) {
    throw new Error('GEMINI_API_KEY ayarlanmamış.');
  }

  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
  const preferred = config.geminiModel || DEFAULT_GEMINI_MODEL;
  const candidates = [preferred, ...GEMINI_FALLBACK_MODELS.filter((m) => m !== preferred)];

  const contents = history
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-24)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

  let lastErr: unknown;
  for (const model of candidates) {
    try {
      const response = await new Promise<{ text?: string }>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`TIMEOUT: Gemini (${model})`)),
          18_000
        );
        ai.models
          .generateContent({
            model,
            contents,
            config: {
              systemInstruction: CHAT_SYSTEM_INSTRUCTION,
              temperature: 0.45,
            },
          })
          .then(
            (r) => {
              clearTimeout(timer);
              resolve(r);
            },
            (e) => {
              clearTimeout(timer);
              reject(e);
            }
          );
      });
      if (response.text) return response.text.trim();
      throw new Error('Gemini API boş yanıt döndürdü.');
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const canFallback =
        /TIMEOUT|404|NOT_FOUND|no longer available|not found|503|UNAVAILABLE|high demand|overloaded|429|RESOURCE_EXHAUSTED/i.test(
          msg
        );
      if (canFallback) {
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }
      throw new Error(formatFriendlyLlmError(err));
    }
  }

  throw new Error(formatFriendlyLlmError(lastErr));
}

async function callOllamaMultiTurn(
  config: PromptForgeConfig,
  history: ChatMessage[]
): Promise<string> {
  const host = (config.ollamaHost || 'http://localhost:11434').replace(/\/$/, '');
  const model = config.ollamaModel || 'llama3.2';

  const messages = [
    { role: 'system', content: CHAT_SYSTEM_INSTRUCTION },
    ...history
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-24)
      .map((m) => ({ role: m.role, content: m.content })),
  ];

  const res = await fetch(`${host}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({ model, stream: false, messages }),
  });

  if (!res.ok) {
    throw new Error(`Ollama yanıt hatası (${res.status}).`);
  }

  const data = (await res.json()) as { message?: { content?: string } };
  return (data.message?.content ?? '').trim() || 'Yanıt alınamadı.';
}

function buildDemoChatReply(history: ChatMessage[], userMsg: string): string {
  const turnCount = history.filter((m) => m.role === 'user').length;
  const lower = userMsg.toLowerCase();

  if (/maliyet|ücretsiz|bedava|bütçe/.test(lower)) {
    return `Sıfır maliyetle başlamak için en güçlü ücretsiz katman kombinasyonu:
• Hosting: Vercel veya Cloudflare Pages (ücretsiz)
• Veritabanı + Auth: Supabase Free Tier (PostgreSQL)
• E-posta: Resend (günde 100 ücretsiz e-posta)

Bu tercihi not aldım! Başka eklemek istediğin özellik var mı, yoksa \`/stack\` yazıp doğrulanmış teknoloji seçimine geçelim mi?`;
  }

  if (/mobil|ios|android|telefon/.test(lower)) {
    return `Mobil destek için 2 ana seçeneğimiz var:
1. Responsive Web + PWA (Next.js): Tek kod tabanı, mağaza onayı beklemeden hemen telefonlarda çalışır.
2. React Native (Expo): Gerçek mobil uygulama ve push bildirim gerekiyorsa en hızlı yol.

Hangisi senin hedefine daha yakın? İstersen \`/repos react native starter\` yazıp hazır GitHub şablonlarına da bakabiliriz.`;
  }

  if (/ödeme|stripe|iyzico|abonelik/.test(lower)) {
    return `Ödeme tarafında hedef kitlene göre seçim yapabiliriz:
• Türkiye odaklıysa: Iyzico veya PayTR
• Global SaaS / abonelikse: Stripe veya LemonSqueezy

Bunu mimariye dahil ettim. Hazır hissettiğinde \`/stack\` yazıp kütüphaneleri seçebilir veya konuşmaya devam edebilirsin.`;
  }

  if (turnCount <= 1) {
    return `Harika fikir! "${userMsg}" üzerine birlikte mimariyi netleştirelim.

Birkaç hızlı nokta üzerine konuşabiliriz:
1. Hedef kullanıcılar bunu Web'den mi, mobilden mi, yoksa her ikisinden mi kullanacak?
2. Kullanıcı girişi, admin paneli veya online ödeme gibi kritik modüller olacak mı?
3. Ücretsiz altyapıyla MVP olarak mı başlayalım?

İstediğin kadar sohbet edip detay ekleyebilirsin. Hazır olduğunda \`/stack\` (teknoloji/repo seç) veya \`/prompt\` (direkt prompt üret) yazman yeterli!
(Not: Şu an Demo Modundasın — tam canlı yapay zeka sohbeti için \`pf config\` ile ücretsiz Gemini anahtarı bağlayabilirsin.)`;
  }

  return `Not aldım ("${userMsg}"). Bunu projenin gereksinimlerine işledim (${turnCount}. sohbet turu).

Sohbete devam edip yeni özellikler tartışabilir, \`/repos <konu>\` ile canlı GitHub repoları arayabilir veya hazır olduğunda \`/stack\` yazarak şu ana kadar konuştuklarımızın tamamıyla teknoloji seçimi ve Çoklu-YZ prompt paketine geçebilirsin.`;
}

export async function sendChatTurn(
  history: ChatMessage[],
  userMessage: string,
  options: { provider: ProviderType; config: PromptForgeConfig }
): Promise<string> {
  const { provider, config } = options;
  const fullHistory: ChatMessage[] = [
    ...history,
    { id: `u-${Date.now()}`, role: 'user', content: userMessage },
  ];

  if (provider === 'demo') {
    return buildDemoChatReply(fullHistory, userMessage);
  }

  if (provider === 'gemini') {
    return callGeminiMultiTurn(config, fullHistory);
  }

  return callOllamaMultiTurn(config, fullHistory);
}

/**
 * Compiles the full multi-turn conversation into a single rich specification string
 * so /ileri, /stack, and /prompt preserve every detail discussed across all chat turns.
 * Returns empty string if the user has not sent any messages yet (ignores welcome/cleared greetings).
 */
export function buildIdeaSummaryFromChat(history: ChatMessage[]): string {
  const userMessages = history.filter(
    (m) => m.role === 'user' && m.content.trim().length > 0
  );
  if (userMessages.length === 0) return '';

  if (userMessages.length === 1) {
    return userMessages[0].content.trim();
  }

  const relevant = history
    .filter(
      (m) =>
        (m.role === 'user' || m.role === 'assistant') &&
        m.id !== 'welcome' &&
        m.id !== 'cleared'
    )
    .slice(-14);

  const lines = relevant.map((m) => {
    const label = m.role === 'user' ? 'Kullanıcı' : 'Mimar';
    const compact = m.content.replace(/\s+/g, ' ').trim().slice(0, 320);
    return `${label}: ${compact}`;
  });

  return `Sohbet boyunca netleştirilen proje fikri ve kararlar:\n${lines.join('\n')}`;
}

export interface ExplainedGithubRepo extends GithubRepoSearchResult {
  turkishWhatItDoes: string;
  bestFor: string;
  recommended: boolean;
}

export interface SmartRepoSearchResult {
  originalTopic: string;
  englishQuery: string;
  repos: ExplainedGithubRepo[];
  overallAdvice: string;
}

const RepoExplainSchema = z.object({
  overallAdvice: z.string(),
  items: z.array(
    z.object({
      fullName: z.string(),
      turkishWhatItDoes: z.string(),
      bestFor: z.string(),
      recommended: z.boolean(),
    })
  ),
});

async function translateTopicToGithubQuery(
  topic: string,
  options: { provider: ProviderType; config: PromptForgeConfig }
): Promise<string> {
  const localQuery = buildGithubSearchQuery(topic);
  if (options.provider !== 'gemini' || !options.config.geminiApiKey) {
    return localQuery;
  }

  try {
    const raw = await callGemini(
      options.config,
      'Convert the user topic (often Turkish) into ONLY 1 or 2 broad, high-recall ENGLISH keywords for GitHub repository search (example: "veri" -> "data analytics", "kuaför randevu" -> "booking calendar", "e-ticaret" -> "ecommerce"). Output ONLY 1-2 plain English words, no quotes, no punctuation.',
      `Topic: ${topic}`,
      false
    );
    const clean = raw
      .replace(/[^a-zA-Z0-9\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .slice(0, 2)
      .join(' ');
    return clean.length >= 3 ? clean : localQuery;
  } catch {
    return localQuery;
  }
}

/**
 * Smart GitHub Repo Advisor:
 * 1. Translates Turkish/English topics accurately into English GitHub search queries (avoiding false matches like "veri" -> "verilator")
 * 2. Fetches active, high-star, clean repos live from GitHub API
 * 3. Explains each repo in plain Turkish ("Ne yapar?", "Kimler seçmeli?", "En iyi seçim hangisi?")
 */
export async function smartSearchAndExplainRepos(
  topic: string,
  options: { provider: ProviderType; config: PromptForgeConfig; limit?: number }
): Promise<SmartRepoSearchResult> {
  const limit = options.limit ?? 4;

  // 1) Try modular layer-by-layer building-block repos first (UI, Data/Charts, Auth, Forms, AI, Payments)
  const modularRepos = await findModularRepos(topic, {
    githubToken: options.config.githubToken,
    limit,
  });

  const hasLayerPresets = modularRepos.some((r) => Boolean(r.layer));
  let englishQuery = buildGithubSearchQuery(topic);
  let rawRepos: Array<GithubRepoSearchResult & { bestFor?: string }> = modularRepos;

  if (!hasLayerPresets) {
    englishQuery = await translateTopicToGithubQuery(topic, options);
    const liveSearch = await searchGithubRepos(englishQuery, {
      githubToken: options.config.githubToken,
      limit,
      rawEnglishQuery: true,
    });
    if (liveSearch.length > 0) {
      rawRepos = liveSearch;
    }
  } else {
    englishQuery = 'modüler parça katmanları';
  }

  if (rawRepos.length === 0) {
    return {
      originalTopic: topic,
      englishQuery,
      repos: [],
      overallAdvice: `"${topic}" için uygun GitHub reposu bulunamadı. Örnekler: "/repos tasarım", "/repos veri", "/repos giriş", "/repos tasarım ve veri".`,
    };
  }

  // Default clean Turkish explanation (uses modular layer Turkish descriptions directly!)
  const fallbackResult = (): SmartRepoSearchResult => ({
    originalTopic: topic,
    englishQuery,
    repos: rawRepos.map((r, idx) => ({
      ...r,
      turkishWhatItDoes: r.description,
      bestFor:
        r.bestFor ??
        (idx === 0
          ? 'En yaygın topluluğa sahip güvenli başlangıç parçası.'
          : `${r.language ?? 'Açık kaynak'} katmanında güçlü alternatif.`),
      recommended: idx === 0,
    })),
    overallAdvice: hasLayerPresets
      ? `Bunlar uygulamanın sadece ilgili parçası için en iyi modüler repolar. Beğendiklerini numarayla sohbete yaz (ör. "1 ve 2'yi kullanalım") — prompt yazarken her birini kendi katmanına yerleştireceğim!`
      : `Kararsızsan [1] numaralı ${rawRepos[0].fullName} en güvenli başlangıç parçasıdır. Beğendiğini sohbete yazıp prompt'a dahil edebilirsin.`,
  });

  // Modular presets already have crisp, hand-crafted Turkish explanations + live GitHub stars!
  if (hasLayerPresets || options.provider !== 'gemini' || !options.config.geminiApiKey) {
    return fallbackResult();
  }

  try {
    const repoListText = rawRepos
      .map(
        (r, i) =>
          `${i + 1}. ${r.fullName} | stars: ${r.stars} | lang: ${r.language ?? 'unknown'} | desc: ${r.description}`
      )
      .join('\n');

    const sys = `You are a friendly Turkish Senior Developer helping a beginner/intermediate developer choose between GitHub repositories.
Given the user's topic and a list of real GitHub repos, return STRICT JSON (no markdown fences) in simple, crystal-clear TURKISH:
{
  "overallAdvice": "1-2 simple Turkish sentences directly telling the user which # to pick and why",
  "items": [
    {
      "fullName": "exact owner/repo from list",
      "turkishWhatItDoes": "1 plain, jargon-free Turkish sentence explaining what this repo actually does",
      "bestFor": "1 short Turkish phrase explaining who should pick this one",
      "recommended": true
    }
  ]
}
Mark ONLY ONE item as "recommended": true (the easiest/best match for the user's topic).`;

    const rawJson = await callGemini(
      options.config,
      sys,
      `USER TOPIC: "${topic}" (GitHub query: "${englishQuery}")\n\nREPOS:\n${repoListText}`,
      true
    );

    const parsed = RepoExplainSchema.parse(extractJsonFromText(rawJson));
    const explained: ExplainedGithubRepo[] = rawRepos.map((r, idx) => {
      const match = parsed.items.find(
        (it) => it.fullName.toLowerCase() === r.fullName.toLowerCase()
      );
      return {
        ...r,
        turkishWhatItDoes: match?.turkishWhatItDoes ?? r.description,
        bestFor: match?.bestFor ?? 'Genel kullanım için uygun.',
        recommended: match ? match.recommended : idx === 0,
      };
    });

    // Put recommended pick first for clarity
    explained.sort((a, b) => Number(b.recommended) - Number(a.recommended));

    return {
      originalTopic: topic,
      englishQuery,
      repos: explained,
      overallAdvice: parsed.overallAdvice,
    };
  } catch {
    return fallbackResult();
  }
}

export function formatSmartReposForChat(result: SmartRepoSearchResult): string {
  if (result.repos.length === 0) return result.overallAdvice;

  const lines: string[] = [
    `🐙 GitHub Önerileri ("${result.originalTopic}" → aranan: ${result.englishQuery}):`,
    '',
  ];

  result.repos.forEach((r, idx) => {
    const badge = r.recommended ? ' ⭐ [ÖNERİLEN]' : '';
    const layerTag = r.layer ? `[${r.layer}] ` : '';
    lines.push(
      `[${idx + 1}] ${layerTag}${r.fullName}${badge} (${
        r.stars > 0 ? `★ ${formatNumberCompact(r.stars)}` : 'GitHub'
      }${r.language ? ` • ${r.language}` : ''})`
    );
    lines.push(`    Ne yapar? : ${r.turkishWhatItDoes}`);
    lines.push(`    Kime uygun: ${r.bestFor}`);
    lines.push(`    Link      : ${r.url}`);
    lines.push('');
  });

  lines.push(`💡 Tavsiye: ${result.overallAdvice}`);
  lines.push('👉 Örnek: "Tasarım için 1 numarayı, veri için 2 numarayı kullanalım" yaz veya /stack ile devam et.');
  return lines.join('\n');
}
