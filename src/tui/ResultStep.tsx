import React, { useState } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import { copyToClipboard } from '../core/clipboard.js';
import { saveOutputToDisk } from '../core/generators.js';
import type { GeneratedOutput } from '../core/schema.js';

interface ResultStepProps {
  output: GeneratedOutput;
  cwd: string;
}

const PREVIEW_LINES = 14;

export const ResultStep: React.FC<ResultStepProps> = ({ output, cwd }) => {
  const { exit } = useApp();
  const [stageIdx, setStageIdx] = useState(0);
  const [scroll, setScroll] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [savedFiles, setSavedFiles] = useState<string[]>([]);

  const isMulti = output.mode === 'multi-ai' && output.stages && output.stages.length > 0;
  const activeStage = isMulti ? output.stages![stageIdx] : null;
  const activePromptText = isMulti
    ? activeStage?.prompt ?? ''
    : output.masterPrompt ?? '';

  const lines = activePromptText.split(/\r?\n/);
  const maxScroll = Math.max(0, lines.length - PREVIEW_LINES);
  const visibleText = lines.slice(scroll, scroll + PREVIEW_LINES).join('\n');

  useInput((input, key) => {
    const lower = input.toLowerCase();

    if (lower === 'q' || key.escape) {
      exit();
      return;
    }

    if (key.upArrow) {
      setScroll((s) => Math.max(0, s - 2));
      return;
    }
    if (key.downArrow) {
      setScroll((s) => Math.min(maxScroll, s + 2));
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
            ? `✅ "${activeStage?.stageTitle}" promptu panoya kopyalandı!`
            : '✅ Master Prompt panoya kopyalandı!'
          : '⚠ Panoya kopyalanamadı. S tuşuyla dosyaya kaydedebilirsiniz.'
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
        ok ? `✅ Kurulum komutu kopyalandı: ${cmd}` : `ℹ Kurulum komutu: ${cmd}`
      );
      return;
    }

    if (lower === 's') {
      try {
        const files = saveOutputToDisk(cwd, output, {
          includeEnv: true,
          includeRules: true,
        });
        setSavedFiles(files);
        setStatusMessage(`✅ ${files.length} dosya klasöre kaydedildi!`);
      } catch (err) {
        setStatusMessage(
          `⚠ Kaydetme hatası: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  });

  return (
    <Box flexDirection="column" gap={1}>
      <Box justifyContent="space-between">
        <Text bold color="green">
          Adım 4/4 —{' '}
          {isMulti
            ? 'Çoklu-YZ Aşama Aşama Prompt Paketi Hazır!'
            : 'Optimize Master Prompt Hazır!'}
        </Text>
        <Text dimColor>
          Satır {Math.min(scroll + 1, lines.length)}-{Math.min(scroll + PREVIEW_LINES, lines.length)} / {lines.length}
        </Text>
      </Box>

      {isMulti && output.stages && (
        <Box flexDirection="column" gap={1}>
          <Box gap={1} flexWrap="wrap">
            {output.stages.map((st, idx) => (
              <Text
                key={st.filename}
                inverse={idx === stageIdx}
                color={idx === stageIdx ? 'cyan' : 'gray'}
                bold={idx === stageIdx}
              >
                {' '}[{idx + 1}] {st.stageTitle.replace(/^\d+\.\s*/, '')}{' '}
              </Text>
            ))}
          </Box>

          {activeStage && (
            <Box
              flexDirection="column"
              borderStyle="round"
              borderColor="yellow"
              paddingX={1}
            >
              <Text>
                <Text bold color="yellow">
                  Önerilen YZ:{' '}
                </Text>
                <Text bold color="white">
                  {activeStage.recommendedAi}
                </Text>
              </Text>
              <Text dimColor>Neden? {activeStage.whyThisAi}</Text>
            </Box>
          )}
        </Box>
      )}

      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor="green"
        paddingX={1}
        height={PREVIEW_LINES + 2}
      >
        <Text>{visibleText}</Text>
      </Box>

      {output.installCommands.length > 0 && (
        <Box borderStyle="single" borderColor="gray" paddingX={1}>
          <Text dimColor>Kurulum: </Text>
          <Text color="cyan">{output.installCommands[0]}</Text>
        </Box>
      )}

      {statusMessage && <Text color="green">{statusMessage}</Text>}

      {savedFiles.length > 0 && (
        <Box flexDirection="column">
          {savedFiles.map((f) => (
            <Text key={f} dimColor>
              {'  '}📄 {f}
            </Text>
          ))}
        </Box>
      )}

      <Text dimColor>
        {isMulti ? '←/→ veya 1-4 Aşama Değiştir • ' : ''}
        ↑/↓ Kaydır • [S] Dosyalara Kaydet (prompts/ + .env.example + AGENTS.md) • [C] Kopyala • [I] Kurulum Komutu • [Q] Çıkış
      </Text>
    </Box>
  );
};
