import type { GenerateRequest } from './schema.js';
import { TARGET_TOOL_LABELS } from './schema.js';

export function buildAnalysisSystemPrompt(): string {
  return `You are a Principal Software Architect and Open-Source Ecosystem Advisor.
A user will describe an app, website, CLI, or tool idea (often in Turkish).
Your job is to analyze the idea and return STRICT JSON matching the exact schema below.

RULES:
1. Write "projectTitle", "summary", "questions", and every suggestion's "reason" in clear, natural Turkish.
2. Provide 2 to 3 high-impact clarifying questions with 2-4 concrete options each.
3. Provide 10 to 16 curated suggestions across categories: "platform", "language", "framework", "database", "library", "service", "feature".
4. Give 2-3 competing alternatives where helpful (e.g. Next.js vs Astro, Prisma vs Drizzle ORM, Supabase vs PostgreSQL) and set "recommended": true ONLY for the primary cohesive default stack.
5. For every library/framework/ORM/service, provide the EXACT, REAL, currently maintained "npm" package name and/or GitHub "repo" ("owner/name"). Recommend MODULAR piece-by-piece building blocks by layer (UI/Design components like shadcn-ui/ui or motion, Data/Table/Charts like TanStack/table or recharts, Auth like better-auth, ORM like drizzle-orm) — NEVER recommend cloning a monolithic full-app repo. NEVER invent packages — our runtime verifies every package against npm and GitHub APIs.
6. Return ONLY valid JSON (no markdown fences, no commentary).

JSON SCHEMA:
{
  "projectTitle": "string",
  "summary": "string (2 sentences explaining the product scope)",
  "questions": [
    { "id": "q1", "question": "string", "options": ["opt1", "opt2", "opt3"] }
  ],
  "suggestions": [
    {
      "id": "unique-kebab-id",
      "name": "Display Name",
      "category": "platform | language | framework | database | library | service | feature",
      "reason": "1 concise Turkish sentence explaining why this fits the user's idea",
      "recommended": true,
      "npm": "optional-exact-npm-package-name",
      "repo": "optional-owner/repo",
      "envVars": ["OPTIONAL_ENV_VAR"]
    }
  ]
}`;
}

export function buildSinglePromptSystemInstruction(req: GenerateRequest): string {
  const langInstruction =
    req.outputLang === 'en'
      ? 'Write the final prompt in crisp, high-precision technical ENGLISH (best for AI coding accuracy).'
      : 'Write the final prompt in clear, high-precision technical TURKISH.';

  const toolHints: Record<GenerateRequest['targetTool'], string> = {
    antigravity:
      'Optimize for Antigravity agentic workflow: include clear milestones, file-level plan, verification commands (typecheck, unit tests, build), and explicit package constraints.',
    cursor:
      'Optimize for Cursor IDE: include folder architecture, strict TypeScript conventions, modular component breakdown, and iterative implementation steps.',
    'claude-code':
      'Optimize for Claude Code CLI: structure with explicit acceptance criteria, TDD verification commands, and clean terminal-first execution phases.',
    lovable:
      'Optimize for Lovable / Bolt / v0: emphasize visual design system, responsive UI screens, user flows, component hierarchy, and clean Supabase/API bindings.',
    general:
      'Optimize for universal compatibility with any flagship LLM or AI coding assistant.',
  };

  return `You are an elite Staff Engineer & Prompt Architect.
Transform the user's idea, clarified requirements, and VERIFIED tech stack selections into a production-grade engineering prompt.

${langInstruction}
Target AI Tool: ${TARGET_TOOL_LABELS[req.targetTool]}
${toolHints[req.targetTool]}

MANDATORY SECTIONS IN THE OUTPUT MARKDOWN:
1. Role & Mission
2. Project Overview & Clarified Requirements
3. Approved & Verified Modular Building Blocks (explicitly map EACH selected library/GitHub repo to its exact architectural layer — e.g. UI/Design layer, Data/Charts/ORM layer, Auth/Service layer — and instruct the AI to use those exact repos instead of reinventing components from scratch; forbid unapproved libraries)
4. Architecture & Folder Structure
5. Data Model / Schema Design
6. Core Features & Acceptance Criteria
7. UI/UX & Security Constraints
8. Step-by-Step Execution & Verification Plan

Output ONLY the clean Markdown prompt.`;
}

export function buildMultiAiSystemInstruction(req: GenerateRequest): string {
  const langInstruction =
    req.outputLang === 'en'
      ? 'Write each stage "prompt" in crisp technical ENGLISH, while keeping "stageTitle", "whyThisAi", and "turkishSummary" in clear, natural TURKISH.'
      : 'Write every field including each stage "prompt" and "turkishSummary" in clear technical TURKISH.';

  return `You are an elite AI Development Orchestrator.
Modern engineers use DIFFERENT specialized AI tools across the lifecycle of a project instead of one monolithic prompt.
Generate a coordinated 4-stage Multi-AI Playbook tailored to the user's idea and VERIFIED tech stack.

${langInstruction}

Return STRICT JSON (no markdown fences) matching this exact array schema:
{
  "stages": [
    {
      "filename": "01-architecture-prd.md",
      "stageTitle": "1. Mimari, PRD ve Veri Modeli",
      "recommendedAi": "Claude Opus / Gemini Pro / ChatGPT",
      "whyThisAi": "1-2 Turkish sentences explaining why deep reasoning chat models excel here",
      "turkishSummary": "2 concise Turkish sentences explaining what this prompt asks the AI to produce and what the developer will get from this stage",
      "prompt": "Full self-contained Markdown prompt for stage 1..."
    },
    {
      "filename": "02-ui-frontend.md",
      "stageTitle": "2. Arayüz Tasarımı ve Bileşen İskeleti",
      "recommendedAi": "v0.dev / Lovable / Bolt / Stitch",
      "whyThisAi": "1-2 Turkish sentences explaining why visual UI generators excel here",
      "turkishSummary": "2 concise Turkish sentences explaining what UI screens/components this prompt generates",
      "prompt": "Full Markdown prompt that references Stage 1 outputs and generates the UI..."
    },
    {
      "filename": "03-backend-integration.md",
      "stageTitle": "3. Backend, API ve Eklenti Entegrasyonu",
      "recommendedAi": "Antigravity / Cursor / Claude Code",
      "whyThisAi": "1-2 Turkish sentences explaining why agentic IDEs with terminal & filesystem access excel here",
      "turkishSummary": "2 concise Turkish sentences explaining which APIs, DB schema, and verified packages this prompt integrates",
      "prompt": "Full Markdown prompt connecting backend logic, DB, and the exact verified npm/GitHub libraries..."
    },
    {
      "filename": "04-testing-security-deploy.md",
      "stageTitle": "4. Test, Güvenlik Denetimi ve Yayına Alma",
      "recommendedAi": "Antigravity / Claude Code",
      "whyThisAi": "1-2 Turkish sentences explaining why CLI/IDE agents that execute real tests & fix failures excel here",
      "turkishSummary": "2 concise Turkish sentences explaining what tests, security checks, and CI/deploy steps this prompt covers",
      "prompt": "Full Markdown prompt for automated tests, security audit, CI/CD, and deployment..."
    }
  ]
}

CRITICAL: Every stage prompt MUST include a "Handoff Context" section instructing the AI how to ingest the previous stage's artifacts, MUST explicitly cite the exact verified GitHub repository URLs (https://github.com/...) for the relevant layer (e.g. UI repos in Stage 2, Data/ORM/Auth repos in Stage 3), and MUST strictly enforce the user's verified stack.`;
}

export function serializeGenerateContext(req: GenerateRequest): string {
  const answersBlock = Object.entries(req.answers)
    .map(([q, a]) => `- ${q}: ${a}`)
    .join('\n');

  const stackBlock = req.selectedSuggestions
    .map((s) => {
      const details: string[] = [`[${s.category}] ${s.name}`];
      if (s.npm) details.push(`npm: ${s.npm}`);
      if (s.meta?.npmVersion) details.push(`v${s.meta.npmVersion}`);
      if (s.repo) details.push(`github: https://github.com/${s.repo}`);
      if (s.meta?.githubStars) details.push(`stars: ${s.meta.githubStars}`);
      details.push(`role/reason: ${s.reason}`);
      return `- ${details.join(' | ')}`;
    })
    .join('\n');

  return `PROJECT TITLE: ${req.projectTitle}
ORIGINAL IDEA: ${req.idea.slice(0, 3000)}
SUMMARY: ${req.summary}

CLARIFIED ANSWERS:
${answersBlock || '- (none)'}

SELECTED & VERIFIED TECH STACK:
${stackBlock}`;
}
