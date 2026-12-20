import React, { useMemo, useState } from 'react';
import { Box, Text, useApp, useInput, useStdout } from 'ink';
import { copyToClipboard } from '../core/clipboard.js';
import type { PromptForgeConfig } from '../core/config.js';
import { saveOutputToDisk } from '../core/generators.js';
import { refinePromptOutput } from '../core/llm.js';
import type { GeneratedOutput, ProviderType } from '../core/schema.js';
import { CyberHudBar, SectionBanner } from './CyberTheme.js';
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

  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [refining, setRefining] = useState(false);
  const [revisionCount, setRevisionCount] = useState(0);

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
    if (refining) return;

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
                  ⚡ ÖNERİLEN YZ ::{' '}
                </Text>
                <Text bold color="whiteBright">
                  {activeStage.recommendedAi}
                </Text>
              </Text>
              <Text color="gray" wrap="wrap">
                Neden? {activeStage.whyThisAi}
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
          { keys: '↑/↓', label: 'Kaydır', accent: 'cyan' },
          { keys: 'R', label: 'Sohbetle Düzenle', accent: 'magentaBright' },
          { keys: 'S', label: 'Kaydet', accent: 'greenBright' },
          { keys: 'C', label: 'Kopyala', accent: 'yellowBright' },
          { keys: 'I', label: 'Kurulum Kodu', accent: 'blueBright' },
          { keys: 'Q', label: 'Çıkış', accent: 'redBright' },
        ]}
      />
    </Box>
  );
};
