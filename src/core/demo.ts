import type { AnalysisResult, GenerateRequest, MultiAiStage, Suggestion } from './schema.js';
import { TARGET_TOOL_LABELS } from './schema.js';

export function buildDemoAnalysis(rawIdea: string): AnalysisResult {
  const idea = rawIdea.trim() || 'Kuaförler için online randevu ve müşteri takip uygulaması';
  const lower = idea.toLowerCase();

  const isMobile = /mobil|ios|android|flutter|react native/.test(lower);
  const isCli = /cli|terminal|komut satırı|bot/.test(lower);
  const isPdfAi = /pdf|not|öğrenci|özet|yapay zeka|ai|llm/.test(lower);
  const isBooking = /randevu|kuaför|berber|takvim|klinik/.test(lower);
  const isCommerce = /e-?ticaret|stok|fatura|ödeme|mağaza|saas/.test(lower);

  const suggestions: Suggestion[] = [
    {
      id: 'platform-web',
      name: 'Web Uygulaması (Responsive)',
      category: 'platform',
      reason: 'Kurulum gerektirmeden tarayıcıdan ve telefondan anında erişim sağlar.',
      recommended: !isMobile && !isCli,
    },
    {
      id: 'platform-mobile',
      name: 'Mobil Uygulama (Cross-Platform)',
      category: 'platform',
      reason: 'Push bildirim ve uygulama mağazası deneyimi gerekiyorsa idealdir.',
      recommended: isMobile,
    },
    {
      id: 'lang-ts',
      name: 'TypeScript',
      category: 'language',
      reason: 'Frontend ve backend arasında ortak tip güvenliği sağlayarak AI hata oranını düşürür.',
      recommended: true,
      npm: 'typescript',
      repo: 'microsoft/TypeScript',
    },
    {
      id: 'lang-py',
      name: 'Python',
      category: 'language',
      reason: 'Yapay zeka, veri işleme veya otomasyon ağırlıklı servislerde çok hızlı geliştirme sunar.',
      recommended: false,
      repo: 'python/cpython',
    },
    {
      id: 'fw-nextjs',
      name: 'Next.js (App Router)',
      category: 'framework',
      reason: 'Hem arayüzü hem API katmanını tek repoda birleştirir, SEO ve Vercel dağıtımı çok kolaydır.',
      recommended: !isCli,
      npm: 'next',
      repo: 'vercel/next.js',
    },
    {
      id: 'fw-vite-react',
      name: 'Vite + React',
      category: 'framework',
      reason: 'SSR/SEO gerekmiyorsa çok hafif ve hızlı bir istemci mimarisi sunar.',
      recommended: false,
      npm: 'vite',
      repo: 'vitejs/vite',
    },
    {
      id: 'db-supabase',
      name: 'Supabase (PostgreSQL + Auth)',
      category: 'database',
      reason: 'Veritabanı, kullanıcı girişi ve gerçek zamanlı güncellemeleri ücretsiz katmanda tek çatı altında verir.',
      recommended: true,
      npm: '@supabase/supabase-js',
      repo: 'supabase/supabase-js',
      envVars: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'],
    },
    {
      id: 'db-prisma',
      name: 'Prisma ORM',
      category: 'database',
      reason: 'Okunabilir şema dosyası ve otomatik migration sistemiyle tip güvenli veritabanı erişimi sağlar.',
      recommended: false,
      npm: 'prisma',
      repo: 'prisma/prisma',
      envVars: ['DATABASE_URL'],
    },
    {
      id: 'db-drizzle',
      name: 'Drizzle ORM',
      category: 'database',
      reason: 'SQL benzeri sözdizimi ve çok düşük çalışma zamanı yüküyle modern TypeScript projelerinde öne çıkar.',
      recommended: true,
      npm: 'drizzle-orm',
      repo: 'drizzle-team/drizzle-orm',
      envVars: ['DATABASE_URL'],
    },
    {
      id: 'lib-zod',
      name: 'Zod',
      category: 'library',
      reason: 'Form ve API verilerini çalışma zamanında doğrulayarak hatalı veri girişini engeller.',
      recommended: true,
      npm: 'zod',
      repo: 'colinhacks/zod',
    },
    {
      id: 'lib-tailwind',
      name: 'Tailwind CSS',
      category: 'library',
      reason: 'Yapay zeka araçlarının en tutarlı ve hızlı arayüz ürettiği CSS yaklaşımıdır.',
      recommended: true,
      npm: 'tailwindcss',
      repo: 'tailwindlabs/tailwindcss',
    },
    {
      id: 'lib-lucide',
      name: 'Lucide Icons',
      category: 'library',
      reason: 'Temiz, hafif ve ağaç-budama (tree-shaking) destekli açık kaynak ikon seti.',
      recommended: true,
      npm: 'lucide-react',
      repo: 'lucide-icons/lucide',
    },
    {
      id: 'srv-resend',
      name: 'Resend (E-posta Bildirimi)',
      category: 'service',
      reason: 'Onay, hatırlatma ve doğrulama e-postalarını dakikalar içinde modern API ile gönderir.',
      recommended: true,
      npm: 'resend',
      repo: 'resend/resend-node',
      envVars: ['RESEND_API_KEY'],
    },
    {
      id: 'srv-stripe',
      name: 'Stripe (Online Ödeme)',
      category: 'service',
      reason: 'Abonelik ve tek seferlik ödeme akışları için sektör standardı güvenli altyapı.',
      recommended: isCommerce,
      npm: 'stripe',
      repo: 'stripe/stripe-node',
      envVars: ['STRIPE_SECRET_KEY', 'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY'],
    },
    ...(isPdfAi
      ? [
          {
            id: 'gh-pdf-ai',
            name: 'vercel/ai',
            category: 'github-repo' as const,
            reason: 'Streaming yapay zeka yanıtları, PDF/doküman özetleme ve çoklu model entegrasyonu için popüler açık kaynak AI SDK reposu.',
            recommended: true,
            npm: 'ai',
            repo: 'vercel/ai',
          },
          {
            id: 'lib-pdf-parse',
            name: 'pdf-parse / unpdf',
            category: 'library' as const,
            reason: 'Yüklenen PDF notlarından hızlı ve güvenilir şekilde metin çıkarmak için hafif açık kaynak kütüphane.',
            recommended: true,
            npm: 'unpdf',
            repo: 'unjs/unpdf',
          },
        ]
      : []),
    ...(isBooking
      ? [
          {
            id: 'gh-calcom',
            name: 'calcom/cal.com',
            category: 'github-repo' as const,
            reason: 'Açık kaynak randevu ve takvim planlama mimarisi için sektör referansı GitHub reposu (veri modeli ve akış ilhamı).',
            recommended: true,
            repo: 'calcom/cal.com',
          },
          {
            id: 'lib-day-picker',
            name: 'React DayPicker',
            category: 'library' as const,
            reason: 'Müsait randevu gün ve saatlerini seçmek için erişilebilir, hafif takvim bileşeni.',
            recommended: true,
            npm: 'react-day-picker',
            repo: 'gpbl/react-day-picker',
          },
        ]
      : []),
    ...(isCommerce
      ? [
          {
            id: 'gh-medusa',
            name: 'medusajs/medusa',
            category: 'github-repo' as const,
            reason: 'Modüler açık kaynak e-ticaret, stok ve sipariş yönetimi için güçlü TypeScript GitHub reposu.',
            recommended: true,
            repo: 'medusajs/medusa',
          },
        ]
      : []),
    {
      id: 'gh-shadcn-ui',
      name: 'shadcn-ui/ui',
      category: 'github-repo',
      reason: 'Kopyala-yapıştır erişilebilir React + Tailwind bileşenleri için en popüler açık kaynak UI GitHub reposu.',
      recommended: true,
      repo: 'shadcn-ui/ui',
    },
    {
      id: 'feat-auth',
      name: 'Rol Tabanlı Giriş (Admin / Kullanıcı)',
      category: 'feature',
      reason: 'Yönetim paneli ile son kullanıcı yetkilerini güvenli şekilde ayırır.',
      recommended: true,
    },
    {
      id: 'feat-dashboard',
      name: 'İstatistik & Özet Paneli',
      category: 'feature',
      reason: 'Günlük aktivite, kullanım metrikleri ve hızlı aksiyonları tek ekranda sunar.',
      recommended: true,
    },
  ];

  const shortTitle =
    idea.length > 48 ? `${idea.slice(0, 48).trim()}...` : idea;

  return {
    projectTitle: shortTitle,
    summary: `"${idea}" fikri için modüler, doğrulanmış açık kaynak kütüphanelerle güçlendirilmiş uçtan uca modern yazılım mimarisi.`,
    questions: [
      {
        id: 'scale',
        question: 'İlk sürümün (MVP) temel hedefi nedir?',
        options: [
          'Hızlı çalışan prototip / CV portfolyo projesi',
          'Gerçek kullanıcıların hemen kullanacağı canlı ürün',
          'İç ekip veya kişisel otomasyon aracı',
        ],
      },
      {
        id: 'auth_payment',
        question: 'Kullanıcı girişi ve ödeme akışı gerekiyor mu?',
        options: [
          'Sadece kullanıcı girişi (ücretsiz kullanım)',
          'Hem kullanıcı girişi hem online ödeme',
          'Giriş gerekmiyor, herkese açık araç',
        ],
      },
      {
        id: 'design_style',
        question: 'Nasıl bir görsel tarz tercih edersin?',
        options: [
          'Modern koyu tema (Developer / SaaS hissi)',
          'Temiz minimalist açık tema',
          'Kullanıcıya açık/koyu tema değiştirme seçeneği',
        ],
      },
    ],
    suggestions,
  };
}

export function buildDemoSinglePrompt(req: GenerateRequest): string {
  const stackList = req.selectedSuggestions
    .map((s) => {
      const pkg = s.npm ? ` (\`${s.npm}\`${s.meta?.npmVersion ? ` v${s.meta.npmVersion}` : ''})` : '';
      const repoLink = s.repo ? ` — GitHub: https://github.com/${s.repo}` : '';
      const stars = s.meta?.githubStars ? ` (⭐ ${s.meta.githubStars})` : '';
      return `- **${s.name}**${pkg}${repoLink}${stars}: ${s.reason}`;
    })
    .join('\n');

  const answersList = Object.entries(req.answers)
    .map(([q, a]) => `- **${q}** → ${a}`)
    .join('\n');

  if (req.outputLang === 'tr') {
    return `# ${req.projectTitle} — Mühendislik Prompt'u (${TARGET_TOOL_LABELS[req.targetTool]})

## 1. Rol ve Amaç
Sen kıdemli bir full-stack yazılım mimarısın. Aşağıda tanımlanan uygulamayı temiz, tip güvenli, test edilebilir ve üretime hazır şekilde sıfırdan inşa et.

## 2. Proje Özeti ve Netleştirilmiş Gereksinimler
- **Ana Fikir:** ${req.idea}
- **Kapsam:** ${req.summary}
${answersList ? `\n### Kullanıcı Tercihleri\n${answersList}` : ''}

## 3. Onaylanmış ve Doğrulanmış Teknoloji Yığını
> Aşağıdaki paketler npm/GitHub üzerinden doğrulanmıştır. Kullanıcı onayı olmadan alternatif kütüphane ekleme.
${stackList}

## 4. Mimari ve Klasör Yapısı
- İş mantığını (\`src/lib\` veya \`src/core\`) arayüz katmanından tamamen ayır.
- Tüm harici girişlerde (formlar, API uçları, ortam değişkenleri) katı doğrulama uygula.
- Hassas anahtarları kesinlikle koda gömme; \`.env.example\` üzerinden yönet.

## 5. Adım Adım İnşa ve Doğrulama Planı
1. Proje iskeletini ve seçilen bağımlılıkları kur.
2. Veri modelini, şemaları ve çekirdek servis katmanını oluştur.
3. Responsive ve erişilebilir arayüz ekranlarını tasarla.
4. Birim testlerini yaz, \`typecheck\`, \`test\` ve \`build\` komutlarının sıfır hatayla geçtiğini doğrula.
`;
  }

  return `# ${req.projectTitle} — Production Build Prompt (${TARGET_TOOL_LABELS[req.targetTool]})

## 1. Role & Mission
You are a Staff Full-Stack Software Engineer. Design and implement the application below with clean architecture, strict type safety, verified open-source dependencies, and automated verification.

## 2. Product Overview & Clarified Requirements
- **Core Idea:** ${req.idea}
- **Scope:** ${req.summary}
${answersList ? `\n### User Decisions\n${answersList}` : ''}

## 3. Approved & Verified Tech Stack
> Every package below was explicitly selected by the user and verified against npm/GitHub. Do NOT substitute or hallucinate unapproved packages.
${stackList}

## 4. Architecture & Engineering Constraints
- Maintain strict separation between domain logic (\`src/core\` or \`src/lib\`) and UI presentation.
- Validate all external payloads, forms, and environment variables at runtime.
- Never hardcode secrets; document all required keys in \`.env.example\`.
- Implement clean error boundaries, loading states, and empty states.

## 5. Step-by-Step Execution & Verification Plan
1. Scaffold the workspace and install the approved packages.
2. Implement schemas, data models, and core business logic.
3. Build responsive UI screens aligned with the chosen visual direction.
4. Add unit tests for critical logic and verify zero errors across typecheck, test suite, and production build.
`;
}

export function buildDemoMultiAiStages(req: GenerateRequest): MultiAiStage[] {
  const stackSummary = req.selectedSuggestions
    .map((s) => {
      const pkg = s.npm ? ` (\`${s.npm}\`)` : '';
      const repoLink = s.repo ? ` — https://github.com/${s.repo}` : '';
      return `- **${s.name}**${pkg}${repoLink}: ${s.reason}`;
    })
    .join('\n');

  const answersSummary = Object.entries(req.answers)
    .map(([q, a]) => `- ${q}: ${a}`)
    .join('\n');

  const isTr = req.outputLang === 'tr';

  return [
    {
      filename: '01-architecture-prd.md',
      stageTitle: '1. Mimari, PRD ve Veri Modeli',
      recommendedAi: 'Claude Opus / Gemini Pro / ChatGPT',
      whyThisAi:
        'Derin akıl yürütme modelleri kod yazmaya geçmeden önce uç durumları, veri ilişkilerini ve güvenlik açıklarını en iyi şekilde planlar.',
      turkishSummary:
        'Bu prompt henüz kod yazmadan; projenin ekran listesini, veritabanı tablolarını, API sözleşmelerini ve güvenlik kontrol listesini çıkarır. Çıkan plan Aşama 2 ve 3 için temel olur.',
      prompt: isTr
        ? `# Aşama 1: Mimari ve Veri Modeli — ${req.projectTitle}

## Görev
"${req.idea}" projesi için kapsamlı bir Teknik Tasarım Dokümanı (PRD + Veri Modeli + API Sözleşmesi) hazırla. Henüz uygulama kodu yazma.

## Netleştirilmiş Tercihler
${answersSummary || '- Standart MVP kapsamı'}

## Onaylı Teknoloji Yığını
${stackSummary}

## Beklenen Çıktı (Sonraki Aşamaya Devir)
1. Kullanıcı akışları ve temel ekran listesi
2. Veritabanı tabloları / şema ilişkileri
3. API endpoint listesi (istek/yanıt tipleriyle)
4. Kenar durumlar ve güvenlik kontrol listesi`
        : `# Stage 1: Architecture, PRD & Data Model — ${req.projectTitle}

## Mission
Create a concise, implementation-ready Technical Specification (PRD, Data Model, and API Contract) for: "${req.idea}". Do NOT generate boilerplate app code yet.

## Clarified Requirements
${answersSummary || '- Standard MVP scope'}

## Approved Tech Stack
${stackSummary}

## Required Handoff Deliverables (for Stage 2 & Stage 3)
1. Core user journeys & screen inventory
2. Normalized database schema / entity relationships
3. API endpoints with request/response contracts
4. Edge cases & security checklist`,
    },
    {
      filename: '02-ui-frontend.md',
      stageTitle: '2. Arayüz Tasarımı ve Bileşen İskeleti',
      recommendedAi: 'v0.dev / Lovable / Bolt / Stitch',
      whyThisAi:
        'Görsel UI üreticileri gerçek zamanlı önizleme ile responsive ekranları, tasarım sistemini ve bileşen hiyerarşisini dakikalar içinde çıkarır.',
      turkishSummary:
        'Aşama 1\'deki ekran listesini alıp gerçekçi örnek verilerle mobil uyumlu arayüz, yükleniyor iskeletleri ve form doğrulama bileşenlerini üretir.',
      prompt: isTr
        ? `# Aşama 2: Arayüz ve Tasarım Sistemi — ${req.projectTitle}

## Önceki Aşamadan Devir (Handoff)
Aşama 1'de üretilen ekran listesini ve veri yapısını temel al.

## Görev
"${req.idea}" için modern, erişilebilir ve mobil uyumlu arayüz bileşenlerini gerçekçi örnek verilerle oluştur.

## Onaylı Arayüz Teknolojileri
${stackSummary}

## Kurallar
- Boş durumlar (empty state), yükleniyor iskeletleri (skeleton) ve hata mesajları dahil olsun.
- Bileşenleri yeniden kullanılabilir modüllere bölerek Aşama 3'teki backend bağlantısına hazır bırak.`
        : `# Stage 2: UI Design System & Component Scaffolding — ${req.projectTitle}

## Handoff Context
Use the Screen Inventory and Data Contracts produced in Stage 1 (\`01-architecture-prd.md\`).

## Mission
Design and generate polished, responsive, accessible frontend screens for "${req.idea}" using realistic mock data so visual UX can be reviewed immediately.

## Approved Stack Constraints
${stackSummary}

## Requirements
- Include loading skeletons, empty states, form validation feedback, and mobile breakpoints.
- Keep data-fetching hooks cleanly decoupled so Stage 3 can wire real APIs without rewriting UI.`,
    },
    {
      filename: '03-backend-integration.md',
      stageTitle: '3. Backend, API ve Eklenti Entegrasyonu',
      recommendedAi: 'Antigravity / Cursor / Claude Code',
      whyThisAi:
        'Ajan tabanlı IDE ve terminal araçları dosya sistemine, terminale ve gerçek npm/GitHub paketlerine erişerek tam entegrasyonu hatasız yapar.',
      turkishSummary:
        'Seçtiğin doğrulanmış paketleri kurar, gerçek veritabanı ve API uçlarını yazar, arayüzdeki örnek verileri canlı verilere bağlayıp build doğrulaması yapar.',
      prompt: isTr
        ? `# Aşama 3: Backend ve Doğrulanmış Eklenti Entegrasyonu — ${req.projectTitle}

## Önceki Aşamalardan Devir (Handoff)
Aşama 1'deki veri şemasını ve Aşama 2'deki arayüz bileşenlerini gerçek backend, veritabanı ve servislerle birleştir.

## Onaylı Paketler (Dışına Çıkma)
${stackSummary}

## Görevler
1. Onaylı paketleri kur ve \`.env.example\` değişkenlerini bağla.
2. Veritabanı şemasını, CRUD uçlarını ve giriş doğrulamalarını uygula.
3. Arayüzdeki örnek verileri gerçek API çağrılarıyla değiştir.
4. \`typecheck\` ve \`build\` komutlarını çalıştırıp sıfır hatayla geçtiğini doğrula.`
        : `# Stage 3: Backend, Database & Verified Library Integration — ${req.projectTitle}

## Handoff Context
Integrate the Stage 1 Data Model and Stage 2 UI components into a working full-stack codebase.

## Strictly Approved Stack
${stackSummary}

## Execution Tasks
1. Install approved npm packages and wire environment variables from \`.env.example\`.
2. Implement database schema, API routes, authentication, and runtime payload validation.
3. Replace mock UI data with real API integration and proper error handling.
4. Run typecheck and build in the terminal and fix every issue.`,
    },
    {
      filename: '04-testing-security-deploy.md',
      stageTitle: '4. Test, Güvenlik Denetimi ve Yayına Alma',
      recommendedAi: 'Antigravity / Claude Code',
      whyThisAi:
        'Terminalde testleri gerçekten çalıştırıp kırılan testleri kendi kendine düzeltebilen ajanlar son kalite kontrolü için en güvenilir seçenektir.',
      turkishSummary:
        'Kritik iş mantığı için otomatik testler yazar ve çalıştırır, güvenlik açıklarını (yetkilendirme, gizli anahtar, rate limit) tarar ve CI/CD + README ile yayına hazırlar.',
      prompt: isTr
        ? `# Aşama 4: Test, Güvenlik ve Yayın Hazırlığı — ${req.projectTitle}

## Önceki Aşamadan Devir (Handoff)
Aşama 3'te tamamlanan çalışan kod tabanını üretime hazır hâle getir.

## Görevler
1. Kritik iş mantığı ve API uçları için otomatik birim/entegrasyon testleri yaz ve çalıştır.
2. Güvenlik denetimi yap: girdi doğrulama, yetkilendirme, rate limit ve gizli anahtar sızıntı kontrolü.
3. GitHub Actions CI (lint + test + build) ve net bir \`README.md\` dokümantasyonu ekle.
4. Tüm testlerin ve production build'in geçtiğini raporla.`
        : `# Stage 4: Automated Testing, Security Audit & Deployment — ${req.projectTitle}

## Handoff Context
Audit and harden the integrated codebase completed in Stage 3.

## Execution Tasks
1. Write and execute automated unit/integration tests covering core domain logic and API boundaries.
2. Perform a security checklist pass (authz checks, input validation, secret hygiene, rate limiting).
3. Add a GitHub Actions CI workflow (typecheck, test, build) and deployment-ready \`README.md\`.
4. Verify all tests and production build pass with zero errors.`,
    },
  ];
}
