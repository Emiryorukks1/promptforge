import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type { PromptForgeConfig } from './config.js';
import { buildEnvTemplate, buildInstallCommands, buildRulesFile } from './generators.js';
import { extractJsonFromText } from './llm.js';
import type { GeneratedOutput, ProviderType, Suggestion } from './schema.js';

export interface GitCommitSummary {
  hash: string;
  relativeTime: string;
  message: string;
}

export interface CodeTodoItem {
  file: string;
  line: number;
  text: string;
}

export interface ProjectResumeSnapshot {
  projectName: string;
  rootDir: string;
  detectedStack: string[];
  dependencies: string[];
  fileTree: string[];
  gitBranch?: string;
  recentCommits: GitCommitSummary[];
  uncommittedFiles: string[];
  todos: CodeTodoItem[];
  hasTests: boolean;
  hasCi: boolean;
  hasReadme: boolean;
  previousContextExcerpt?: string;
}

export const ResumeTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.enum(['fix-todo', 'finish-wip', 'feature', 'quality', 'github-tool']),
  priority: z.enum(['high', 'medium', 'low']),
  reason: z.string().min(1),
  recommended: z.boolean(),
  npm: z.string().optional(),
  repo: z.string().optional(),
});

export type ResumeTask = z.infer<typeof ResumeTaskSchema>;

export const ResumeAnalysisSchema = z.object({
  whereYouLeftOff: z.string().min(1),
  completedHighlights: z.array(z.string()),
  nextTasks: z.array(ResumeTaskSchema).min(1),
});

export type ResumeAnalysis = z.infer<typeof ResumeAnalysisSchema>;

export const RESUME_CATEGORY_LABELS: Record<ResumeTask['category'], string> = {
  'fix-todo': 'TODO / Yarım Not',
  'finish-wip': 'Yarım Kalan İş',
  feature: 'Yeni Özellik',
  quality: 'Test & Kalite',
  'github-tool': 'Eklenti / Araç',
};

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  'coverage',
  '.venv',
  'venv',
  '__pycache__',
  '.turbo',
]);

const CODE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.cs',
  '.vue',
  '.svelte',
]);

function runGit(cwd: string, args: string[]): string | undefined {
  const res = spawnSync('git', args, {
    cwd,
    encoding: 'utf-8',
    timeout: 3000,
  });
  if (res.status !== 0) return undefined;
  return res.stdout.trim();
}

function walkProjectFiles(
  rootDir: string,
  maxFiles = 70,
  maxDepth = 4
): { tree: string[]; todos: CodeTodoItem[] } {
  const tree: string[] = [];
  const todos: CodeTodoItem[] = [];

  const visit = (dir: string, depth: number) => {
    if (depth > maxDepth || tree.length >= maxFiles) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name);
    });

    for (const entry of entries) {
      if (tree.length >= maxFiles) break;
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        const rel = path.relative(rootDir, full).replace(/\\/g, '/');
        tree.push(`${rel}/`);
        visit(full, depth + 1);
      } else {
        const full = path.join(dir, entry.name);
        const rel = path.relative(rootDir, full).replace(/\\/g, '/');
        tree.push(rel);

        // Scan code files for TODO / FIXME / HACK markers
        const ext = path.extname(entry.name).toLowerCase();
        if (todos.length < 15 && CODE_EXTENSIONS.has(ext)) {
          try {
            const stat = fs.statSync(full);
            if (stat.size <= 120_000) {
              const content = fs.readFileSync(full, 'utf-8');
              const lines = content.split(/\r?\n/);
              for (let i = 0; i < lines.length && todos.length < 15; i++) {
                const match = lines[i].match(/(?:\/\/|#|\/\*)\s*(TODO|FIXME|HACK)[:\s-]+(.+)/i);
                if (match && match[2]) {
                  todos.push({
                    file: rel,
                    line: i + 1,
                    text: `${match[1].toUpperCase()}: ${match[2].replace(/\*\/$/, '').trim()}`,
                  });
                }
              }
            }
          } catch {
            // ignore unreadable file
          }
        }
      }
    }
  };

  visit(rootDir, 0);
  return { tree, todos };
}

/**
 * Inspects the current project directory (git history, WIP files, folder map, package.json, TODOs)
 * to build a lightweight, high-signal context snapshot for resuming work.
 */
export function collectProjectSnapshot(cwd: string): ProjectResumeSnapshot {
  let projectName = path.basename(cwd);
  const dependencies: string[] = [];
  const detectedStack: string[] = [];

  const pkgPath = path.join(cwd, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
        name?: string;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      if (pkg.name) projectName = pkg.name;
      const allDeps = {
        ...(pkg.dependencies ?? {}),
        ...(pkg.devDependencies ?? {}),
      };
      dependencies.push(...Object.keys(pkg.dependencies ?? {}));

      const stackMap: Array<[string, string]> = [
        ['next', 'Next.js'],
        ['react', 'React'],
        ['vue', 'Vue'],
        ['svelte', 'Svelte'],
        ['express', 'Express'],
        ['fastify', 'Fastify'],
        ['typescript', 'TypeScript'],
        ['tailwindcss', 'Tailwind CSS'],
        ['prisma', 'Prisma ORM'],
        ['drizzle-orm', 'Drizzle ORM'],
        ['@supabase/supabase-js', 'Supabase'],
        ['ink', 'Ink (Terminal UI)'],
        ['vitest', 'Vitest'],
        ['jest', 'Jest'],
      ];
      for (const [dep, label] of stackMap) {
        if (dep in allDeps) detectedStack.push(label);
      }
    } catch {
      // ignore malformed package.json
    }
  } else if (fs.existsSync(path.join(cwd, 'requirements.txt')) || fs.existsSync(path.join(cwd, 'pyproject.toml'))) {
    detectedStack.push('Python');
  }

  const { tree, todos } = walkProjectFiles(cwd);

  const gitBranch = runGit(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const logRaw = runGit(cwd, ['log', '-n', '8', '--pretty=format:%h|%cr|%s']);
  const recentCommits: GitCommitSummary[] = logRaw
    ? logRaw
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
          const [hash, relativeTime, ...msgParts] = line.split('|');
          return {
            hash: hash ?? '',
            relativeTime: relativeTime ?? '',
            message: msgParts.join('|'),
          };
        })
    : [];

  const statusRaw = runGit(cwd, ['status', '--short']);
  const uncommittedFiles = statusRaw
    ? statusRaw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 20)
    : [];

  const hasTests = tree.some((f) => /(?:^|\/)(?:tests?|__tests__)\/|\.test\.|\.spec\./i.test(f));
  const hasCi = tree.some((f) => f.startsWith('.github/workflows/'));
  const hasReadme = tree.some((f) => /^readme\.md$/i.test(f));

  // Read brief excerpt from existing PROMPT.md, prompts/00-PLAYBOOK.md, or README.md
  let previousContextExcerpt: string | undefined;
  for (const candidate of ['PROMPT.md', 'prompts/00-PLAYBOOK.md', 'AGENTS.md', 'README.md']) {
    const full = path.join(cwd, candidate);
    if (fs.existsSync(full)) {
      try {
        const text = fs.readFileSync(full, 'utf-8').trim();
        if (text.length > 0) {
          previousContextExcerpt = `${candidate}:\n${text.slice(0, 700)}`;
          break;
        }
      } catch {
        // ignore
      }
    }
  }

  return {
    projectName,
    rootDir: cwd,
    detectedStack,
    dependencies,
    fileTree: tree,
    gitBranch,
    recentCommits,
    uncommittedFiles,
    todos,
    hasTests,
    hasCi,
    hasReadme,
    previousContextExcerpt,
  };
}

function serializeSnapshotForLlm(s: ProjectResumeSnapshot): string {
  const commits = s.recentCommits
    .map((c) => `- ${c.hash} (${c.relativeTime}): ${c.message}`)
    .join('\n');
  const wip = s.uncommittedFiles.map((f) => `- ${f}`).join('\n');
  const todos = s.todos.map((t) => `- ${t.file}:${t.line} → ${t.text}`).join('\n');

  return `PROJECT: ${s.projectName}
BRANCH: ${s.gitBranch ?? '(git yok)'}
STACK: ${s.detectedStack.join(', ') || '(tespit edilmedi)'}
DEPENDENCIES: ${s.dependencies.slice(0, 25).join(', ') || '(yok)'}
HAS_TESTS: ${s.hasTests} | HAS_CI: ${s.hasCi} | HAS_README: ${s.hasReadme}

FILE TREE (sample):
${s.fileTree.slice(0, 45).join('\n')}

RECENT GIT COMMITS:
${commits || '- (commit geçmişi yok)'}

UNCOMMITTED / WIP FILES:
${wip || '- (temiz)'}

CODE TODO / FIXME MARKERS:
${todos || '- (yok)'}

EXISTING DOC / PROMPT EXCERPT:
${s.previousContextExcerpt ?? '(yok)'}`;
}

export function buildLocalResumeAnalysis(snapshot: ProjectResumeSnapshot): ResumeAnalysis {
  const latestCommit = snapshot.recentCommits[0];
  const whereParts: string[] = [];

  if (latestCommit) {
    whereParts.push(
      `En son ${latestCommit.relativeTime} "${latestCommit.message}" (${latestCommit.hash}) değişikliği yapılmış.`
    );
  } else {
    whereParts.push(`"${snapshot.projectName}" klasöründe ${snapshot.fileTree.length} dosya/dizin tespit edildi.`);
  }

  if (snapshot.uncommittedFiles.length > 0) {
    whereParts.push(
      `Şu an commit edilmemiş ${snapshot.uncommittedFiles.length} yarım dosya bulunuyor.`
    );
  } else {
    whereParts.push('Git çalışma ağacı temiz, yeni bir özelliğe geçmeye hazır.');
  }

  if (snapshot.todos.length > 0) {
    whereParts.push(`Kod içinde tamamlanmayı bekleyen ${snapshot.todos.length} adet TODO/FIXME notu var.`);
  }

  const completedHighlights: string[] = [];
  if (snapshot.detectedStack.length > 0) {
    completedHighlights.push(`Kurulu teknoloji yığını: ${snapshot.detectedStack.join(', ')}`);
  }
  if (snapshot.recentCommits.length > 0) {
    completedHighlights.push(`Son ${snapshot.recentCommits.length} commit geçmişi aktif`);
  }
  if (snapshot.hasTests) completedHighlights.push('Otomatik test altyapısı mevcut');
  if (snapshot.hasCi) completedHighlights.push('GitHub Actions CI akışı yapılandırılmış');
  if (snapshot.hasReadme) completedHighlights.push('README.md dokümantasyonu hazırlanmış');

  const nextTasks: ResumeTask[] = [];

  if (snapshot.uncommittedFiles.length > 0) {
    nextTasks.push({
      id: 'finish-wip',
      title: `Yarım kalan ${snapshot.uncommittedFiles.length} dosyayı tamamla ve commit et`,
      category: 'finish-wip',
      priority: 'high',
      reason: `Değiştirilmiş dosyalar: ${snapshot.uncommittedFiles.slice(0, 4).join(', ')}`,
      recommended: true,
    });
  }

  for (let i = 0; i < Math.min(3, snapshot.todos.length); i++) {
    const t = snapshot.todos[i];
    nextTasks.push({
      id: `todo-${i}`,
      title: `${t.file}:${t.line} — ${t.text.slice(0, 52)}`,
      category: 'fix-todo',
      priority: 'high',
      reason: `Kodda bırakılmış not: ${t.text} (${t.file} satır ${t.line})`,
      recommended: true,
    });
  }

  if (!snapshot.hasTests) {
    nextTasks.push({
      id: 'add-tests',
      title: 'Kritik modüller için Vitest birim testleri ekle',
      category: 'quality',
      priority: 'high',
      reason: 'Projede otomatik test dosyası bulunmadı; regresyonları önlemek için test eklenmeli.',
      recommended: true,
      npm: 'vitest',
      repo: 'vitest-dev/vitest',
    });
  }

  if (!snapshot.hasCi) {
    nextTasks.push({
      id: 'add-ci',
      title: 'GitHub Actions CI (typecheck + test + build) ekle',
      category: 'quality',
      priority: 'medium',
      reason: 'Her push işleminde otomatik doğrulama ve README için yeşil CI rozeti sağlar.',
      recommended: true,
    });
  }

  nextTasks.push(
    {
      id: 'feat-error-ux',
      title: 'Hata yönetimi, kenar durumlar ve kullanıcı deneyimini cilala',
      category: 'feature',
      priority: 'medium',
      reason: 'Mevcut akışlardaki boş durumlar, hata mesajları ve kullanım kolaylığını güçlendirir.',
      recommended: nextTasks.length < 2,
    },
    {
      id: 'feat-new-module',
      title: 'Mevcut mimariye uyumlu yeni bir ana özellik ekle',
      category: 'feature',
      priority: 'medium',
      reason: 'Aşağıdan [E] tuşuyla kendi istediğin yeni özelliği yazıp doğrudan devam promptuna ekleyebilirsin.',
      recommended: false,
    },
    {
      id: 'quality-refactor',
      title: 'Kod kalitesi, tip güvenliği ve performans denetimi yap',
      category: 'quality',
      priority: 'low',
      reason: 'Büyüyen dosyalarda temiz mimari ve bakım kolaylığını korur.',
      recommended: false,
    }
  );

  return {
    whereYouLeftOff: whereParts.join(' '),
    completedHighlights:
      completedHighlights.length > 0
        ? completedHighlights
        : ['Proje klasörü tarandı ve temel yapı çıkarıldı.'],
    nextTasks,
  };
}

export async function analyzeResumeProject(
  snapshot: ProjectResumeSnapshot,
  options: { provider: ProviderType; config: PromptForgeConfig }
): Promise<ResumeAnalysis> {
  const { provider, config } = options;

  if (provider === 'demo') {
    return buildLocalResumeAnalysis(snapshot);
  }

  const sys = `You are a Principal Software Engineer helping a developer resume an existing project after a break.
Analyze the provided project snapshot (file tree, git commits, uncommitted files, TODO comments, dependencies) and return STRICT JSON (no markdown fences) in clear, natural Turkish:

{
  "whereYouLeftOff": "2-3 concise Turkish sentences explaining exactly where the developer left off",
  "completedHighlights": ["bullet 1", "bullet 2", "bullet 3"],
  "nextTasks": [
    {
      "id": "unique-kebab-id",
      "title": "Actionable next step title in Turkish",
      "category": "fix-todo | finish-wip | feature | quality | github-tool",
      "priority": "high | medium | low",
      "reason": "1 Turkish sentence explaining why this should be done next based on the real project files",
      "recommended": true,
      "npm": "optional-exact-npm-pkg",
      "repo": "optional-owner/repo"
    }
  ]
}
Provide 5 to 8 concrete, repo-specific nextTasks referencing real files, TODOs, or logical next features.`;

  const userMsg = serializeSnapshotForLlm(snapshot);

  try {
    let rawText: string;
    if (provider === 'gemini' && config.geminiApiKey) {
      const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
      const res = await ai.models.generateContent({
        model: config.geminiModel || 'gemini-2.5-flash',
        contents: userMsg,
        config: {
          systemInstruction: sys,
          temperature: 0.25,
          responseMimeType: 'application/json',
        },
      });
      rawText = res.text ?? '';
    } else {
      const host = (config.ollamaHost || 'http://localhost:11434').replace(/\/$/, '');
      const res = await fetch(`${host}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({
          model: config.ollamaModel || 'llama3.2',
          stream: false,
          format: 'json',
          messages: [
            { role: 'system', content: sys },
            { role: 'user', content: userMsg },
          ],
        }),
      });
      if (!res.ok) throw new Error(`Ollama error ${res.status}`);
      const data = (await res.json()) as { message?: { content?: string } };
      rawText = data.message?.content ?? '';
    }

    const parsed = extractJsonFromText(rawText);
    return ResumeAnalysisSchema.parse(parsed);
  } catch {
    // Graceful fallback to real local snapshot analysis if LLM fails
    return buildLocalResumeAnalysis(snapshot);
  }
}

export async function generateResumePromptOutput(
  snapshot: ProjectResumeSnapshot,
  analysis: ResumeAnalysis,
  selectedTasks: ResumeTask[],
  customGoal: string,
  options: { provider: ProviderType; config: PromptForgeConfig; outputLang?: 'en' | 'tr' }
): Promise<GeneratedOutput> {
  const { provider, config, outputLang = 'en' } = options;

  const taskSuggestions: Suggestion[] = selectedTasks.map((t) => ({
    id: t.id,
    name: t.title,
    category: t.npm ? 'library' : 'feature',
    reason: t.reason,
    recommended: t.recommended,
    npm: t.npm,
    repo: t.repo,
  }));

  const installCommands = buildInstallCommands(taskSuggestions);
  const envTemplate = buildEnvTemplate(taskSuggestions);
  const rulesContent = buildRulesFile(
    snapshot.projectName,
    analysis.whereYouLeftOff,
    taskSuggestions
  );

  const selectedBlock = selectedTasks
    .map(
      (t, idx) =>
        `${idx + 1}. **[${t.priority.toUpperCase()}] ${t.title}**${t.npm ? ` (\`${t.npm}\`)` : ''}\n   - Context: ${t.reason}`
    )
    .join('\n');

  const recentCommitsBlock = snapshot.recentCommits
    .slice(0, 5)
    .map((c) => `- \`${c.hash}\` (${c.relativeTime}): ${c.message}`)
    .join('\n');

  const wipBlock = snapshot.uncommittedFiles.map((f) => `- \`${f}\``).join('\n');
  const todoBlock = snapshot.todos
    .slice(0, 8)
    .map((t) => `- \`${t.file}:${t.line}\` — ${t.text}`)
    .join('\n');

  let masterPrompt: string;

  if (provider === 'demo') {
    masterPrompt =
      outputLang === 'tr'
        ? `# Kaldığın Yerden Devam Prompt'u — ${snapshot.projectName}

## 1. Rol ve Görev
Sen bu kod tabanına hakim kıdemli bir yazılım mühendisisin. Sıfırdan proje kurma — **mevcut çalışan yapıyı koruyarak** aşağıda seçilen görevleri adım adım tamamla.

## 2. Mevcut Proje Bağlamı (Nerede Kaldık?)
- **Proje:** ${snapshot.projectName} (Dal: \`${snapshot.gitBranch ?? 'main'}\`)
- **Mevcut Teknoloji Yığını:** ${snapshot.detectedStack.join(', ') || 'Mevcut bağımlılıkları koru'}
- **Durum Özeti:** ${analysis.whereYouLeftOff}

### Son Git Commit'leri
${recentCommitsBlock || '- (Commit geçmişi bulunmuyor)'}
${wipBlock ? `\n### Yarım Kalmış (Commit Edilmemiş) Dosyalar\n${wipBlock}` : ''}
${todoBlock ? `\n### Koddaki Mevcut TODO / FIXME Notları\n${todoBlock}` : ''}

## 3. Bu Oturumda Yapılacaklar (Öncelik Sırasıyla)
${selectedBlock}
${customGoal.trim() ? `\n### Kullanıcının Ek Hedefi\n- ${customGoal.trim()}` : ''}

## 4. Klasör Haritası (Referans)
\`\`\`text
${snapshot.fileTree.slice(0, 30).join('\n')}
\`\`\`

## 5. Kısıtlar ve Doğrulama
1. Çalışan mevcut modülleri gereksiz yere baştan yazma; mevcut mimariye ve kod stiline uy.
2. Kullanıcı onayı olmadan yeni harici kütüphane ekleme.
3. Her değişiklikten sonra \`typecheck\`, \`test\` ve \`build\` komutlarını çalıştırıp sıfır hatayla geçtiğini doğrula.
`
        : `# Project Continuation Prompt (Resume) — ${snapshot.projectName}

## 1. Role & Mission
You are a Staff Engineer resuming work on an **existing codebase**. Do NOT scaffold from scratch — inspect the existing files first, preserve working functionality, and incrementally implement the goals below.

## 2. Current Codebase Context (Where We Left Off)
- **Project:** ${snapshot.projectName} (Branch: \`${snapshot.gitBranch ?? 'main'}\`)
- **Detected Stack:** ${snapshot.detectedStack.join(', ') || 'Keep existing stack'}
- **Current State:** ${analysis.whereYouLeftOff}

### Recent Git History
${recentCommitsBlock || '- (No git history)'}
${wipBlock ? `\n### Uncommitted / Work-in-Progress Files\n${wipBlock}` : ''}
${todoBlock ? `\n### Active TODO / FIXME Markers\n${todoBlock}` : ''}

## 3. Target Tasks for This Session
${selectedBlock}
${customGoal.trim() ? `\n### Additional User Goal\n- ${customGoal.trim()}` : ''}

## 4. Workspace Structure Snapshot
\`\`\`text
${snapshot.fileTree.slice(0, 30).join('\n')}
\`\`\`

## 5. Engineering Guardrails & Verification
1. Respect existing architecture, naming conventions, and approved dependencies.
2. Avoid breaking existing features; add/update unit tests for every new behavior.
3. Verify zero errors across typecheck, test suite, and build before finishing.
`;
  } else {
    const sys = `You are a Staff Engineer writing a high-precision Project Continuation Prompt (handoff prompt) for an AI coding assistant (Antigravity / Cursor / Claude Code).
Write in ${outputLang === 'tr' ? 'clear technical TURKISH' : 'crisp technical ENGLISH'}.
Ground the prompt strictly in the real file tree, git history, TODOs, selected tasks, and additional user goal. Instruct the AI to read existing files first, never rewrite working modules unnecessarily, and run verification checks. Output ONLY Markdown.`;

    const userMsg = `${serializeSnapshotForLlm(snapshot)}

WHERE DEVELOPER LEFT OFF:
${analysis.whereYouLeftOff}

SELECTED NEXT TASKS:
${selectedBlock}

ADDITIONAL USER GOAL:
${customGoal.trim() || '(none)'}`;

    if (provider === 'gemini' && config.geminiApiKey) {
      const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
      const res = await ai.models.generateContent({
        model: config.geminiModel || 'gemini-2.5-flash',
        contents: userMsg,
        config: { systemInstruction: sys, temperature: 0.3 },
      });
      masterPrompt = (res.text ?? '').trim() + '\n';
    } else {
      const host = (config.ollamaHost || 'http://localhost:11434').replace(/\/$/, '');
      const res = await fetch(`${host}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({
          model: config.ollamaModel || 'llama3.2',
          stream: false,
          messages: [
            { role: 'system', content: sys },
            { role: 'user', content: userMsg },
          ],
        }),
      });
      if (!res.ok) throw new Error(`Ollama error ${res.status}`);
      const data = (await res.json()) as { message?: { content?: string } };
      masterPrompt = (data.message?.content ?? '').trim() + '\n';
    }
  }

  const taskTitles = selectedTasks.map((t) => t.title).slice(0, 4).join(', ');
  const turkishSummary = `Durum: ${analysis.whereYouLeftOff} Bu devam prompt'u, mevcut ${snapshot.projectName} kod tabanını bozmadan şu hedefleri tamamlamasını ister: ${taskTitles}${
    customGoal.trim() ? ` + Ek hedef: "${customGoal.trim()}"` : ''
  }.`;

  return {
    mode: 'single',
    turkishSummary,
    masterPrompt,
    installCommands,
    envTemplate,
    rulesContent,
  };
}
