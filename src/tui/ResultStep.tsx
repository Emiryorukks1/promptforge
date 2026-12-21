import React, { useMemo, useState } from 'react';
import { Box, Text, useApp, useInput, useStdout } from 'ink';
import { copyToClipboard } from '../core/clipboard.js';
import type { PromptForgeConfig } from '../core/config.js';
import { saveOutputToDisk } from '../core/generators.js';
import { refinePromptOutput } from '../core/llm.js';
import {
  embedReposIntoOutput,
  fetchAndSummarizeReadme,
  recommendReposForPrompt,
  type PromptRepoRecommendation,
} from '../core/promptRepos.js';
import { formatNumberCompact, formatRelativeTime } from '../core/registry.js';
import type { GeneratedOutput, ProviderType } from '../core/schema.js';
import { CyberHudBar, SectionBanner } from './CyberTheme.js';
import { LoadingView } from './LoadingView.js';
import { TextInput } from './TextInput.js';

interface ResultStepProps {
  output: GeneratedOutput;
  cwd: string;
  provider: ProviderType;
  config: PromptForgeConfig;
  onUpdateOutput: (next: GeneratedOutput) => void;
  saveFilename?: string;
  includeSidecarFiles?: boolean;
}

const PREVIEW_LINES = 12;

function wrapLinesToWidth(text: string, maxWidth: number): string[] {
  const safeWidth = Math.max(40, maxWidth);
  const result: string[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    if (rawLine.length <= safeWidth) {
      result.push(rawLine);
      continue;
    }

    let remaining = rawLine;
    while (remaining.length > safeWidth) {
      let splitAt = remaining.lastIndexOf(' ', safeWidth);
      if (splitAt <= Math.floor(safeWidth * 0.4)) {
        splitAt = safeWidth;
      }
      result.push(remaining.slice(0, splitAt).trimEnd());
      remaining = remaining.slice(splitAt).trimStart();
    }
    if (remaining.length > 0) {
      result.push(remaining);
    }
  }

  return result;
}

export const ResultStep: React.FC<ResultStepProps> = ({
  output,
  cwd,
  provider,
  config,
  onUpdateOutput,
  saveFilename,
  includeSidecarFiles = true,
}) => {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const [stageIdx, setStageIdx] = useState(0);
  const [scroll, setScroll] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [savedFiles, setSavedFiles] = useState<string[]>([]);

  // Interactive follow-up chat state ([R])
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [refining, setRefining] = useState(false);
  const [revisionCount, setRevisionCount] = useState(0);

  // Prompt-driven GitHub Repo Picker state ([G] + [D] README)
  const [repoMode, setRepoMode] = useState<'closed' | 'loading' | 'picker'>('closed');
  const [promptRepos, setPromptRepos] = useState<PromptRepoRecommendation[]>([]);
  const [repoCursor, setRepoCursor] = useState(0);
  const [selectedRepoIds, setSelectedRepoIds] = useState<Set<string>>(new Set());
  const [readmeCache, setReadmeCache] = useState<Record<string, string>>({});
  const [loadingReadme, setLoadingReadme] = useState(false);

  const isMulti = output.mode === 'multi-ai' && output.stages && output.stages.length > 0;
  const activeStage = isMulti ? output.stages![stageIdx] : null;
  const activePromptText = isMulti
    ? activeStage?.prompt ?? ''
    : output.masterPrompt ?? '';
  const activeTurkishSummary = isMulti
    ? activeStage?.turkishSummary ?? output.turkishSummary
    : output.turkishSummary;

  const contentWidth = Math.max(48, (stdout?.columns ?? 100) - 8);
  const wrappedLines = useMemo(
    () => wrapLinesToWidth(activePromptText, contentWidth),
    [activePromptText, contentWidth]
  );

  const maxScroll = Math.max(0, wrappedLines.length - PREVIEW_LINES);
  const clampedScroll = Math.min(scroll, maxScroll);
  const visibleLines = wrappedLines.slice(clampedScroll, clampedScroll + PREVIEW_LINES);

  const openPromptRepoPicker = async () => {
    setRepoMode('loading');
    setStatusMessage(null);
    setRepoCursor(0);
    try {
      const repos = await recommendReposForPrompt(activePromptText, {
        provider,
        config,
        limit: 6,
      });
      setPromptRepos(repos);
      setSelectedRepoIds(new Set(repos.filter((r) => r.recommended).map((r) => r.id)));
      setRepoMode('picker');
    } catch (err) {
      setRepoMode('closed');
      setStatusMessage(
        `⚠ Repo önerisi alınamadı: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const inspectActiveReadme = async () => {
    const item = promptRepos[repoCursor];
    if (!item || loadingReadme) return;
    if (readmeCache[item.repo]) return;

    setLoadingReadme(true);
    try {
      const summary = await fetchAndSummarizeReadme(item.repo, activePromptText, {
        provider,
        config,
      });
      setReadmeCache((prev) => ({ ...prev, [item.repo]: summary }));
    } finally {
      setLoadingReadme(false);
    }
  };

  const handleRefineSubmit = async (instruction: string) => {
    const trimmed = instruction.trim();
    if (!trimmed) {
      setChatOpen(false);
      return;
    }

    setRefining(true);
    setStatusMessage('⚡ Nöral revizyon uygulanıyor...');
    try {
      const nextOutput = await refinePromptOutput(output, trimmed, stageIdx, {
        provider,
        config,
      });
      onUpdateOutput(nextOutput);
      const nextCount = revisionCount + 1;
      setRevisionCount(nextCount);
      setChatInput('');
      setChatOpen(false);
      setScroll(Number.MAX_SAFE_INTEGER);
      setStatusMessage(
        `✨ REVİZYON #${nextCount} UYGULANDI! Tekrar düzenlemek için [R], kaydetmek için [S].`
      );
    } catch (err) {
      setStatusMessage(
        `⚠ Güncelleme hatası: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setRefining(false);
    }
  };

  useInput((input, key) => {
    if (refining || repoMode === 'loading') return;

    // Prompt-driven Repo Picker keyboard controls
    if (repoMode === 'picker') {
      const lower = input.toLowerCase();
      if (key.escape || lower === 'q') {
        setRepoMode('closed');
        return;
      }
      if (key.upArrow || lower === 'k') {
        setRepoCursor((c) => (c > 0 ? c - 1 : Math.max(0, promptRepos.length - 1)));
        return;
      }
      if (key.downArrow || lower === 'j') {
        setRepoCursor((c) => (promptRepos.length > 0 ? (c + 1) % promptRepos.length : 0));
        return;
      }
      if (input === ' ') {
        const active = promptRepos[repoCursor];
        if (!active) return;
        setSelectedRepoIds((prev) => {
          const next = new Set(prev);
          if (next.has(active.id)) next.delete(active.id);
          else next.add(active.id);
          return next;
        });
        return;
      }
      if (lower === 'd') {
        void inspectActiveReadme();
        return;
      }
      if (key.return) {
        const chosen = promptRepos.filter((r) => selectedRepoIds.has(r.id));
        if (chosen.length > 0) {
          const updated = embedReposIntoOutput(output, chosen, stageIdx);
          onUpdateOutput(updated);
          setScroll(Number.MAX_SAFE_INTEGER);
          setStatusMessage(
            `⚡ ${chosen.length} modüler GitHub reposu bu prompt'a gömüldü! [S] ile kaydet veya [C] ile kopyala.`
          );
        }
        setRepoMode('closed');
      }
      return;
    }

    if (chatOpen) {
      if (key.escape) {
        setChatOpen(false);
        setChatInput('');
      }
      return;
    }

    const lower = input.toLowerCase();

    if (lower === 'q' || key.escape) {
      exit();
      return;
    }

    if (lower === 'g') {
      void openPromptRepoPicker();
      return;
    }

    if (lower === 'r') {
      setChatOpen(true);
      setStatusMessage(null);
      return;
    }

    if (key.upArrow) {
      setScroll((s) => Math.max(0, Math.min(s, maxScroll) - 2));
      return;
    }
    if (key.downArrow) {
      setScroll((s) => Math.min(maxScroll, Math.min(s, maxScroll) + 2));
      return;
    }

    if (isMulti && output.stages) {
      if (key.leftArrow) {
        setStageIdx((i) => (i > 0 ? i - 1 : output.stages!.length - 1));
        setScroll(0);
        return;
      }
      if (key.rightArrow) {
        setStageIdx((i) => (i + 1) % output.stages!.length);
        setScroll(0);
        return;
      }
      const num = Number(input);
      if (num >= 1 && num <= output.stages.length) {
        setStageIdx(num - 1);
        setScroll(0);
        return;
      }
    }

    if (lower === 'c') {
      const ok = copyToClipboard(activePromptText);
      setStatusMessage(
        ok
          ? isMulti
            ? `⚡ "${activeStage?.stageTitle}" promptu panoya kopyalandı!`
            : '⚡ Prompt panoya kopyalandı!'
          : '⚠ Panoya kopyalanamadı. [S] ile dosyaya kaydedebilirsiniz.'
      );
      return;
    }

    if (lower === 'i') {
      const cmd = output.installCommands.join('\n');
      if (!cmd) {
        setStatusMessage('ℹ Kurulacak npm paketi bulunmuyor.');
        return;
      }
      const ok = copyToClipboard(cmd);
      setStatusMessage(
        ok ? `⚡ Kurulum komutu kopyalandı: ${cmd}` : `ℹ Kurulum komutu: ${cmd}`
      );
      return;
    }

    if (lower === 's') {
      try {
        const files = saveOutputToDisk(cwd, output, {
          includeEnv: includeSidecarFiles,
          includeRules: includeSidecarFiles,
          includePlan: includeSidecarFiles,
          singleFilename: saveFilename,
        });
        setSavedFiles(files);
        setStatusMessage(`⚡ ${files.length} dosya klasöre kaydedildi!`);
      } catch (err) {
        setStatusMessage(
          `⚠ Kaydetme hatası: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  });

  // Render Prompt-Driven Repo Loading Screen
  if (repoMode === 'loading') {
    return (
      <LoadingView
        title="Bu prompt metni taranıyor ve parçalarına özel GitHub repoları doğrulanıyor..."
        subtitle={isMulti ? `Hedef Aşama: ${activeStage?.stageTitle}` : 'Hedef: Master Prompt'}
        stages={[
          'Prompt içindeki dil, ekranlar ve modüller çıkarılıyor',
          'Her katman için en uygun modüler açık kaynak repolar belirleniyor',
          'GitHub API üzerinden yıldız, güncellik ve gerçeklik kontrol ediliyor',
        ]}
      />
    );
  }

  // Render Prompt-Driven Split-Pane GitHub Repo Picker
  if (repoMode === 'picker') {
    const activeRepo = promptRepos[repoCursor];
    const activeReadme = activeRepo ? readmeCache[activeRepo.repo] : undefined;

    return (
      <Box flexDirection="column" gap={1}>
        <SectionBanner
          code="REPOS"
          title={`BU PROMPT İÇİN MODÜLER GİTHUB REPOLARI (${selectedRepoIds.size} SEÇİLİ)`}
          rightText={isMulti ? activeStage?.stageTitle : 'MASTER PROMPT'}
        />

        <Box flexDirection="row" gap={1}>
          {/* Left: Prompt-specific repos */}
          <Box
            flexDirection="column"
            width="52%"
            borderStyle="round"
            borderColor="magentaBright"
            paddingX={1}
            overflow="hidden"
          >
            <Text bold color="magentaBright">
              // PARÇA PARÇA ÖNERİLEN REPOLAR
            </Text>
            {promptRepos.map((r, idx) => {
              const isCursor = idx === repoCursor;
              const isChecked = selectedRepoIds.has(r.id);
              return (
                <Box key={r.id} justifyContent="space-between">
                  <Text
                    color={isCursor ? 'cyanBright' : isChecked ? 'whiteBright' : 'gray'}
                    bold={isCursor}
                    wrap="truncate-end"
                  >
                    {isCursor ? '⚡ ' : '  '}
                    <Text color={isChecked ? 'greenBright' : 'gray'}>
                      [{isChecked ? '✓' : ' '}]
                    </Text>{' '}
                    [{r.layer}] {r.repo}
                  </Text>
                  <Box flexShrink={0}>
                    <Text color="yellowBright">
                      {r.stars ? ` ★${formatNumberCompact(r.stars)}` : ''}
                    </Text>
                    <Text color={r.verified ? 'greenBright' : 'gray'}>
                      {r.verified ? ' ✓' : ' ·'}
                    </Text>
                  </Box>
                </Box>
              );
            })}
          </Box>

          {/* Right: Detail + On-Demand Real GitHub README Summary */}
          <Box
            flexDirection="column"
            width="48%"
            borderStyle="round"
            borderColor="cyanBright"
            paddingX={1}
            gap={1}
            overflow="hidden"
          >
            <Text bold color="cyanBright">
              // REPO DETAYI &amp; CANLI README
            </Text>
            {activeRepo ? (
              <Box flexDirection="column" gap={1}>
                <Text bold color="whiteBright">
                  ◈ {activeRepo.repo}{' '}
                  <Text color="magentaBright">({activeRepo.layer})</Text>
                </Text>
                <Box flexDirection="column">
                  <Text bold color="yellowBright">
                    ▸ Bu Prompt&apos;ta Nerede Kullanılır?
                  </Text>
                  <Text color="white" wrap="wrap">
                    {activeRepo.whereUsedInPrompt}
                  </Text>
                </Box>
                <Text color="blueBright" wrap="truncate-end">
                  Link   : {activeRepo.url}
                </Text>
                <Text dimColor>
                  Yıldız : {activeRepo.stars ? `★ ${formatNumberCompact(activeRepo.stars)}` : '-'} •
                  Lisans: {activeRepo.license ?? '-'} •{' '}
                  {formatRelativeTime(activeRepo.lastPush)}
                </Text>
                {activeRepo.warning && (
                  <Text color="yellowBright">⚠ {activeRepo.warning}</Text>
                )}

                {loadingReadme ? (
                  <Text color="yellowBright">⚡ Gerçek GitHub README okunup Türkçe özetleniyor...</Text>
                ) : activeReadme ? (
                  <Box
                    flexDirection="column"
                    borderStyle="single"
                    borderColor="greenBright"
                    paddingX={1}
                  >
                    <Text bold color="greenBright">
                      📖 README Türkçe Özeti
                    </Text>
                    <Text color="white" wrap="wrap">
                      {activeReadme}
                    </Text>
                  </Box>
                ) : (
                  <Text color="gray">
                    İpucu: Gerçek GitHub README özetini okumak için <Text color="yellowBright" bold>[D]</Text> tuşuna bas.
                  </Text>
                )}
              </Box>
            ) : (
              <Text dimColor>Repo bulunamadı.</Text>
            )}
          </Box>
        </Box>

        <CyberHudBar
          items={[
            { keys: '↑/↓', label: 'Gezin', accent: 'cyanBright' },
            { keys: 'Space', label: 'Seç / Kaldır', accent: 'greenBright' },
            { keys: 'D', label: 'README Türkçe Özeti', accent: 'yellowBright' },
            { keys: 'Enter', label: "Seçilenleri Prompt'a Göm", accent: 'magentaBright' },
            { keys: 'Esc', label: 'Geri', accent: 'gray' },
          ]}
        />
      </Box>
    );
  }

  const renderStyledPromptLine = (line: string, i: number) => {
    if (line.startsWith('#')) {
      return (
        <Text key={i} color="cyanBright" bold wrap="truncate-end">
          {line}
        </Text>
      );
    }
    if (line.startsWith('>')) {
      return (
        <Text key={i} color="magentaBright" wrap="truncate-end">
          {line}
        </Text>
      );
    }
    if (line.startsWith('- ') || /^\d+\.\s/.test(line)) {
      return (
        <Text key={i} color="whiteBright" wrap="truncate-end">
          {line}
        </Text>
      );
    }
    return (
      <Text key={i} color="white" wrap="truncate-end">
        {line || ' '}
      </Text>
    );
  };

  return (
    <Box flexDirection="column" gap={1}>
      <SectionBanner
        code="04"
        title={
          (isMulti ? 'ÇOKLU-YZ PROMPT PAKETİ HAZIR' : 'OPTİMİZE PROMPT HAZIR') +
          (revisionCount > 0 ? ` • REV #${revisionCount}` : '')
        }
        rightText={`L${Math.min(clampedScroll + 1, wrappedLines.length)}-${Math.min(
          clampedScroll + PREVIEW_LINES,
          wrappedLines.length
        )}/${wrappedLines.length}`}
      />

      {isMulti && output.stages && (
        <Box flexDirection="column" gap={1}>
          <Box gap={1} flexWrap="wrap">
            {output.stages.map((st, idx) =>
              idx === stageIdx ? (
                <Text key={st.filename} backgroundColor="cyan" color="black" bold>
                  {' '}⚡ [{idx + 1}] {st.stageTitle.replace(/^\d+\.\s*/, '')}{' '}
                </Text>
              ) : (
                <Text key={st.filename} color="gray">
                  {' '}[{idx + 1}] {st.stageTitle.replace(/^\d+\.\s*/, '')}{' '}
                </Text>
              )
            )}
          </Box>

          {activeStage && (
            <Box
              flexDirection="column"
              borderStyle="round"
              borderColor="yellowBright"
              paddingX={1}
            >
              <Text>
                <Text bold color="yellowBright">
                  ⚡ ÖNERİLEN YZ (İsteğe Bağlı) ::{' '}
                </Text>
                <Text bold color="whiteBright">
                  {activeStage.recommendedAi}
                </Text>
              </Text>
              <Text color="gray" wrap="wrap">
                {activeStage.whyThisAi} (İstersen tüm aşamaları sırayla tek bir YZ&apos;de de çalıştırabilirsin.)
              </Text>
            </Box>
          )}
        </Box>
      )}

      {/* Turkish Summary Card above the prompt */}
      {activeTurkishSummary && (
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor="cyanBright"
          paddingX={1}
        >
          <Text bold color="cyanBright">
            📋 TÜRKÇE ÖZET // NE İSTENDİ &amp; BU PROMPT NE YAPAR?
          </Text>
          <Text color="whiteBright" wrap="wrap">
            {activeTurkishSummary}
          </Text>
        </Box>
      )}

      {/* Overflow-safe cyber prompt viewer */}
      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor="greenBright"
        paddingX={1}
        height={PREVIEW_LINES + 2}
        overflow="hidden"
      >
        {visibleLines.map((line, i) => renderStyledPromptLine(line, i))}
      </Box>

      {/* Interactive Follow-Up Chat Input */}
      {chatOpen && (
        <Box
          flexDirection="column"
          borderStyle="double"
          borderColor="magentaBright"
          paddingX={1}
        >
          <Text bold color="magentaBright">
            💬 SOHBETLE REVİZE ET // (Enter: Uygula • Esc: İptal)
          </Text>
          <Box>
            <Text color="cyanBright" bold>
              ⚡▸{' '}
            </Text>
            <TextInput
              value={chatInput}
              onChange={setChatInput}
              onSubmit={(val) => void handleRefineSubmit(val)}
              focus={chatOpen && !refining}
              placeholder="Örn: Google ile giriş ekle, Iyzico ödeme kullan, Docker dosyası da iste..."
            />
          </Box>
        </Box>
      )}

      {output.installCommands.length > 0 && (
        <Box borderStyle="single" borderColor="magenta" paddingX={1} overflow="hidden">
          <Text color="magentaBright" bold>
            CMD::{' '}
          </Text>
          <Text color="cyanBright" wrap="truncate-end">
            {output.installCommands[0]}
          </Text>
        </Box>
      )}

      {statusMessage && (
        <Text color="greenBright" bold>
          {statusMessage}
        </Text>
      )}

      {savedFiles.length > 0 && (
        <Box flexDirection="column">
          {savedFiles.map((f) => (
            <Text key={f} color="cyan" dimColor>
              {'  '}▸ {f}
            </Text>
          ))}
        </Box>
      )}

      <CyberHudBar
        items={[
          ...(isMulti ? [{ keys: '1-4 / ←→', label: 'Aşama', accent: 'cyanBright' }] : []),
          { keys: 'G', label: "Prompt'a Repo Öner", accent: 'cyanBright' },
          { keys: 'R', label: 'Sohbetle Düzenle', accent: 'magentaBright' },
          { keys: 'S', label: 'Kaydet', accent: 'greenBright' },
          { keys: 'C', label: 'Kopyala', accent: 'yellowBright' },
          { keys: 'I', label: 'Kurulum', accent: 'blueBright' },
          { keys: 'Q', label: 'Çıkış', accent: 'redBright' },
        ]}
      />
    </Box>
  );
};
