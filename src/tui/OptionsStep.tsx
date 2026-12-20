import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import {
  TARGET_TOOL_LABELS,
  type OutputLang,
  type OutputMode,
  type TargetTool,
} from '../core/schema.js';
import { CyberHudBar, SectionBanner } from './CyberTheme.js';

const TARGET_TOOLS: TargetTool[] = [
  'antigravity',
  'cursor',
  'claude-code',
  'lovable',
  'general',
];

interface OptionsStepProps {
  defaultMode: OutputMode;
  defaultTool: TargetTool;
  defaultLang: OutputLang;
  selectedCount: number;
  onConfirm: (opts: {
    outputMode: OutputMode;
    targetTool: TargetTool;
    outputLang: OutputLang;
  }) => void;
  onBack: () => void;
}

export const OptionsStep: React.FC<OptionsStepProps> = ({
  defaultMode,
  defaultTool,
  defaultLang,
  selectedCount,
  onConfirm,
  onBack,
}) => {
  const [row, setRow] = useState(0);
  const [outputMode, setOutputMode] = useState<OutputMode>(defaultMode);
  const [targetTool, setTargetTool] = useState<TargetTool>(defaultTool);
  const [outputLang, setOutputLang] = useState<OutputLang>(defaultLang);

  const maxRow = outputMode === 'single' ? 2 : 1;

  useInput((input, key) => {
    if (key.upArrow) {
      setRow((prev) => (prev > 0 ? prev - 1 : maxRow));
      return;
    }
    if (key.downArrow) {
      setRow((prev) => (prev + 1) % (maxRow + 1));
      return;
    }
    if (key.escape) {
      onBack();
      return;
    }

    const cycle = key.leftArrow || key.rightArrow || input === ' ';
    if (cycle) {
      if (row === 0) {
        const nextMode: OutputMode = outputMode === 'multi-ai' ? 'single' : 'multi-ai';
        setOutputMode(nextMode);
        if (nextMode === 'multi-ai' && row > 1) setRow(1);
      } else if (row === 1 && outputMode === 'multi-ai') {
        setOutputLang((prev) => (prev === 'en' ? 'tr' : 'en'));
      } else if (row === 1 && outputMode === 'single') {
        const idx = TARGET_TOOLS.indexOf(targetTool);
        const dir = key.leftArrow ? -1 : 1;
        setTargetTool(TARGET_TOOLS[(idx + dir + TARGET_TOOLS.length) % TARGET_TOOLS.length]);
      } else if (row === 2) {
        setOutputLang((prev) => (prev === 'en' ? 'tr' : 'en'));
      }
      return;
    }

    if (key.return) {
      onConfirm({ outputMode, targetTool, outputLang });
    }
  });

  const langRowActive = outputMode === 'single' ? row === 2 : row === 1;

  return (
    <Box flexDirection="column" gap={1}>
      <SectionBanner
        code="03.5"
        title="ÇIKTI PROTOKOLÜNÜ SEÇ"
        rightText={`${selectedCount} MODÜL ONAYLANDI`}
      />

      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor="magentaBright"
        paddingX={2}
        paddingY={1}
        gap={1}
      >
        <Box flexDirection="column">
          <Text color={row === 0 ? 'cyanBright' : 'white'} bold={row === 0}>
            {row === 0 ? '⚡▸ ' : '   '}Çıktı Modu:{' '}
            <Text color="greenBright" bold>
              {outputMode === 'multi-ai'
                ? '◀ Çoklu-YZ Aşama Aşama Paket (prompts/ — Önerilen) ▶'
                : '◀ Tek Parça Master Prompt (PROMPT.md) ▶'}
            </Text>
          </Text>
          <Text dimColor>
            {'     '}
            {outputMode === 'multi-ai'
              ? 'Mimari, Arayüz, Backend ve Test aşamalarına ayrı prompt + her aşama için önerilen YZ + Türkçe özet'
              : 'Tek bir yapay zekaya baştan sona verilecek eksiksiz prompt + Türkçe özet'}
          </Text>
        </Box>

        {outputMode === 'single' && (
          <Text color={row === 1 ? 'cyanBright' : 'white'} bold={row === 1}>
            {row === 1 ? '⚡▸ ' : '   '}Hedef Araç:{' '}
            <Text color="yellowBright" bold>
              ◀ {TARGET_TOOL_LABELS[targetTool]} ▶
            </Text>
          </Text>
        )}

        <Text color={langRowActive ? 'cyanBright' : 'white'} bold={langRowActive}>
          {langRowActive ? '⚡▸ ' : '   '}Prompt Dili:{' '}
          <Text color="magentaBright" bold>
            {outputLang === 'en'
              ? '◀ İngilizce Prompt + Türkçe Özet Kartı (Önerilen) ▶'
              : '◀ Tamamen Türkçe ▶'}
          </Text>
        </Text>
      </Box>

      <CyberHudBar
        items={[
          { keys: '↑/↓', label: 'Satır', accent: 'cyanBright' },
          { keys: '←/→ / Space', label: 'Değiştir', accent: 'yellowBright' },
          { keys: 'Enter', label: 'Prompt Üret', accent: 'greenBright' },
          { keys: 'Esc', label: 'Geri', accent: 'gray' },
        ]}
      />
    </Box>
  );
};
