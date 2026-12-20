# PromptForge Architecture & Design Decisions

This document explains the engineering choices behind **PromptForge CLI (`pf`)**, including trade-offs considered during design.

## 1. Two-Stage LLM Flow (Human-in-the-Loop Architecture)

Instead of generating a monolithic prompt in a single LLM pass, PromptForge strictly decouples **Architecture Discovery** from **Prompt Synthesis**:

1. **Stage A (`analyzeIdea`)**: Produces a strict Zod-validated JSON object containing clarifying questions and competing tech-stack suggestions (`platform`, `language`, `framework`, `database`, `library`, `service`, `feature`).
2. **Verification & User Selection**: Every suggestion referencing an `npm` package or `github` repo is grounded via live REST APIs before the user interactively selects their preferred stack in the TUI.
3. **Stage B (`generatePromptOutput`)**: Synthesizes either a tool-specific Master Prompt (`PROMPT.md`) or a coordinated 4-stage Multi-AI Playbook (`prompts/`) strictly constrained to the user's verified selections.

**Why?** Single-shot prompt enhancers silently choose technologies the user may dislike or hallucinate packages that break downstream AI builders. Separating selection from generation keeps the human in control and eliminates unverified dependencies.

---

## 2. Anti-Hallucination Registry Grounding (`src/core/registry.ts`)

LLMs occasionally invent plausible-sounding package names or recommend archived repositories. PromptForge mitigates this with a dedicated verification layer:

- Queries `registry.npmjs.org/<pkg>/latest`, `api.npmjs.org/downloads/point/last-week/<pkg>`, and `api.github.com/repos/<owner>/<repo>` in parallel with strict 4-second `AbortSignal.timeout` bounds.
- **Confirmed 404 Filtering:** Packages returning HTTP 404 from both npm and GitHub are marked `unverified` and stripped before reaching the user's selection screen.
- **Maintenance Health Warnings:** Archived GitHub repos or repos with `pushed_at` older than 24 months are surfaced with `status: 'warning'`.
- **Offline Gracefulness:** Network timeouts or GitHub rate-limit responses fall back to `status: 'skipped'` rather than failing the workflow.
- **24-Hour Disk Cache (`~/.promptforge/cache.json`):** Minimizes redundant API calls and protects unauthenticated GitHub users from hitting the 60 req/hr limit.

---

## 3. Multi-AI Stage Orchestration

Real-world AI engineering workflows rarely rely on a single model for every task. PromptForge supports **Multi-AI Playbook generation**, splitting a project into four handoff-connected prompts:

1. `01-architecture-prd.md` → Deep reasoning chat models (Claude / Gemini Pro / ChatGPT)
2. `02-ui-frontend.md` → Visual UI generators (v0 / Lovable / Bolt / Stitch)
3. `03-backend-integration.md` → Agentic IDEs with terminal & filesystem access (Antigravity / Cursor / Claude Code)
4. `04-testing-security-deploy.md` → CLI/IDE agents capable of executing and fixing live tests

Each file includes a handoff context block referencing the prior stage's deliverables, plus auto-generated `AGENTS.md` guardrails and `.env.example` secret templates.

---

## 4. Provider Abstraction (`Gemini` / `Ollama` / `Demo`)

`src/core/llm.ts` abstracts LLM execution behind a unified provider selector (`resolveProvider`):
- **Gemini (`@google/genai`)**: Uses free Google AI Studio keys with native `responseMimeType: 'application/json'`.
- **Ollama**: Calls local `/api/chat` with `format: 'json'` for 100% offline, zero-cost execution.
- **Demo Mode**: Adaptive deterministic fixtures enabling instant evaluation without API keys or external setup.

---

## 5. Distribution Strategy (Zero-Friction GitHub Install)

PromptForge supports three frictionless GitHub-native install paths without requiring an npmjs account:
- `install.ps1` / `install.sh` downloading prebuilt release bundles published automatically by `.github/workflows/release.yml`.
- Direct GitHub npm installation (`npm install -g github:Emiryorukks1/promptforge`) enabled via the `"prepare": "npm run build"` hook.
- Agent discoverability via `pf --skill`, emitting a `SKILL.md` specification so coding agents can invoke `pf verify`, `pf compare`, and `pf scan` programmatically with `--json`.

---

## 6. Offline Voice Pipeline & Global Hotkey (`src/core/whisper.ts`, `voiceRouter.ts`, `hotkey.ts`)

PromptForge includes a fully offline speech-to-intent pipeline with zero Python or native C++ build requirements:
- **Zero-Dependency Audio Capture (`audioRecorder.ts`)**: Uses Windows `winmm.dll` (`mciSendStringW` at 16kHz 16-bit mono PCM WAV) via PowerShell, and `sox`/`ffmpeg` on macOS/Linux.
- **Offline Whisper Small (`whisper.ts`)**: Dynamically imports `@huggingface/transformers` (ONNX Runtime) and `wavefile` only when voice mode is invoked, keeping standard CLI startup sub-50ms. Model weights (`onnx-community/whisper-small`) are cached once under `~/.promptforge/models`.
- **Deterministic Intent Router (`voiceRouter.ts`)**: Parses Turkish and English voice utterances with spoken-package normalization (e.g. `"drizzle'ı"` → `drizzle-orm`) to dispatch `compare`, `verify`, `scan`, `rules`, `config`, or launch the full TUI wizard directly with a spoken idea.
- **System-Wide Hotkey (`hotkey.ts`)**: `pf hotkey start` spawns a lightweight hidden Windows `user32.dll` (`RegisterHotKey` `Ctrl+Alt+P`) listener tracked via `~/.promptforge/hotkey.pid`, letting developers invoke `pf --voice` from any desktop window.
