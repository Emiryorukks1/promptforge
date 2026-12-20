export function getAgentSkillMarkdown(): string {
  return `---
name: promptforge
description: >-
  Use PromptForge CLI (pf) to verify npm/GitHub packages against hallucinations,
  compare competing libraries side-by-side, scan existing project dependencies,
  and generate Multi-AI stage-by-stage prompts or AGENTS.md rule files.
---

# PromptForge CLI (\`pf\`) Agent Skill

PromptForge (\`pf\`) is a developer CLI for grounded tech-stack selection, open-source package verification, and Multi-AI prompt orchestration.

## Available Non-Interactive Commands

### 1. Verify a Package or GitHub Repo (Anti-Hallucination Check)
Before recommending or installing an unfamiliar package, verify it exists and is actively maintained:
\`\`\`bash
pf verify <npm-package-or-owner/repo> --json
\`\`\`

### 2. Compare Two Competing Packages Side-by-Side
Get live GitHub stars, weekly npm downloads, license, and last push date:
\`\`\`bash
pf compare <pkg1> <pkg2> --json
\`\`\`

### 3. Scan Current Workspace & Resume Context
Inspect \`package.json\` for stale/archived dependencies and missing ecosystem tools, or export full git/TODO/tree resume context:
\`\`\`bash
pf scan --json
pf resume --json
pf repos "<topic>" --json
\`\`\`

### 4. Generate Project AI Rules (\`AGENTS.md\`)
Generate an \`AGENTS.md\` grounded in the current project's real dependencies:
\`\`\`bash
pf rules
\`\`\`

### 5. Interactive Full-Screen TUI Wizard & Offline Voice Mode (For Humans)
\`\`\`bash
pf "your app idea"
pf --voice          # Offline Whisper Small voice command / idea dictation
pf voice setup      # Pre-download offline Whisper Small model
pf hotkey start     # Global Ctrl+Alt+P launcher (Windows)
pf --demo
\`\`\`
`;
}
