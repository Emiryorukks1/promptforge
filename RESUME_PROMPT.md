# Project Continuation Prompt (Resume) — promptforge-cli

## 1. Role & Mission
You are a Staff Engineer resuming work on an **existing codebase**. Do NOT scaffold from scratch — inspect the existing files first, preserve working functionality, and incrementally implement the goals below.

## 2. Current Codebase Context (Where We Left Off)
- **Project:** promptforge-cli (Branch: `main`)
- **Detected Stack:** React, TypeScript, Ink (Terminal UI), Vitest
- **Current State:** En son 2 hours ago "chore: remove external tool references" (cbd001e) değişikliği yapılmış. Şu an commit edilmemiş 20 yarım dosya bulunuyor. Kod içinde tamamlanmayı bekleyen 2 adet TODO/FIXME notu var.

### Recent Git History
- `cbd001e` (2 hours ago): chore: remove external tool references
- `2881286` (4 hours ago): feat: initial PromptForge CLI/TUI with Multi-AI playbooks and GitHub/npm verification

### Uncommitted / Work-in-Progress Files
- `M PROJE.md`
- `M README.md`
- `M docs/ARCHITECTURE.md`
- `M package-lock.json`
- `M package.json`
- `M src/cli.tsx`
- `M src/core/demo.ts`
- `M src/core/generators.ts`
- `M src/core/llm.ts`
- `M src/core/registry.ts`
- `M src/core/schema.ts`
- `M src/core/skill.ts`
- `M src/tui/App.tsx`
- `M src/tui/IdeaStep.tsx`
- `M src/tui/ResultStep.tsx`
- `M src/tui/SelectionStep.tsx`
- `M tests/llm.test.ts`
- `M tests/registry.test.ts`
- `?? RESUME_PROMPT.md`
- `?? src/core/audioRecorder.ts`

### Active TODO / FIXME Markers
- `tests/resume.test.ts:27` — TODO: add SMS reminder integration\n  // FIXME: prevent overlapping time slots\n  return true;\n}\n`,
- `tests/resume.test.ts:58` — TODO: parse multi-column PDF pages\nexport const ok = true;\n`,

## 3. Target Tasks for This Session
1. **[HIGH] Yarım kalan 20 dosyayı tamamla ve commit et**
   - Context: Değiştirilmiş dosyalar: M PROJE.md, M README.md, M docs/ARCHITECTURE.md, M package-lock.json
2. **[HIGH] tests/resume.test.ts:27 — TODO: add SMS reminder integration\n  // FIXME: prev**
   - Context: Kodda bırakılmış not: TODO: add SMS reminder integration\n  // FIXME: prevent overlapping time slots\n  return true;\n}\n`, (tests/resume.test.ts satır 27)
3. **[HIGH] tests/resume.test.ts:58 — TODO: parse multi-column PDF pages\nexport const ok **
   - Context: Kodda bırakılmış not: TODO: parse multi-column PDF pages\nexport const ok = true;\n`, (tests/resume.test.ts satır 58)


## 4. Workspace Structure Snapshot
```text
.github/
.github/workflows/
.github/workflows/ci.yml
.github/workflows/release.yml
docs/
docs/ARCHITECTURE.md
src/
src/core/
src/core/audioRecorder.ts
src/core/clipboard.ts
src/core/config.ts
src/core/demo.ts
src/core/generators.ts
src/core/hotkey.ts
src/core/llm.ts
src/core/prompts.ts
src/core/registry.ts
src/core/resume.ts
src/core/scanner.ts
src/core/schema.ts
src/core/skill.ts
src/core/voiceRouter.ts
src/core/whisper.ts
src/tui/
src/tui/App.tsx
src/tui/Header.tsx
src/tui/IdeaStep.tsx
src/tui/LoadingView.tsx
src/tui/OptionsStep.tsx
src/tui/QuestionsStep.tsx
```

## 5. Engineering Guardrails & Verification
1. Respect existing architecture, naming conventions, and approved dependencies.
2. Avoid breaking existing features; add/update unit tests for every new behavior.
3. Verify zero errors across typecheck, test suite, and build before finishing.
