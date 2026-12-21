import React, { useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import type { ProviderType } from '../core/schema.js';

export type WizardPhase = 1 | 2 | 3 | 4;

interface HeaderProps {
  phase: WizardPhase;
  provider: ProviderType;
  modeTag?: string;
}

const PROVIDER_BADGE: Record<ProviderType, { label: string; color: string }> = {
  gemini: { label: '● ONLINE :: GEMINI AI', color: 'greenBright' },
  ollama: { label: '● LOCAL :: OLLAMA AI', color: 'magentaBright' },
  demo: { label: '◌ SANDBOX :: DEMO MODU', color: 'yellowBright' },
};

const PHASE_STEPS: Array<{ num: WizardPhase; label: string }> = [
  { num: 1, label: '01::FİKİR' },
  { num: 2, label: '02::SORULAR' },
  { num: 3, label: '03::STACK & GİTHUB' },
  { num: 4, label: '04::ÇIKTI & SOHBET' },
];

const SHIMMER_RAIL = [
  '▓▒░ CYBER PROMPT ARCHITECT ░▒▓',
  '▒▓▒ CYBER PROMPT ARCHITECT ▒▓▒',
  '░▒▓ CYBER PROMPT ARCHITECT ▓▒░',
  '▒░▒ CYBER PROMPT ARCHITECT ▒░▒',
];

export const Header: React.FC<HeaderProps> = ({
  phase,
  provider,
  modeTag = 'SYS::PF',
}) => {
  const [pulse, setPulse] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setPulse((p) => (p + 1) % 4), 280);
    return () => clearInterval(t);
  }, []);

  const glowGlyphs = ['◈', '◆', '◇', '◆'];
  const badge = PROVIDER_BADGE[provider];

  return (
    <Box
      flexDirection="column"
      borderStyle="double"
      borderColor={pulse % 2 === 0 ? 'cyanBright' : 'cyan'}
      paddingX={2}
    >
      {/* Top Cyber Emblem Row */}
      <Box justifyContent="space-between">
        <Box gap={1}>
          <Text color="magentaBright" bold>
            {glowGlyphs[pulse]}
          </Text>
          <Text bold color="cyanBright">
            PROMPT
          </Text>
          <Text bold color="magentaBright">
            //FORGE
          </Text>
          <Text color="greenBright" bold>
            v0.3.0
          </Text>
        </Box>
        <Box gap={2}>
          <Text color={badge.color} bold>
            [{badge.label}]
          </Text>
          <Text color="magenta" dimColor>
            {modeTag}
          </Text>
        </Box>
      </Box>

      {/* Shimmer Sub-rail */}
      <Box justifyContent="space-between">
        <Text color="magenta" dimColor>
          {SHIMMER_RAIL[pulse]}
        </Text>
        <Text color="cyan" dimColor>
          [Ctrl+K] KOMUT REHBERİ // [Ctrl+R] SES
        </Text>
      </Box>

      {/* Neon Pipeline Indicator */}
      <Box marginTop={0} gap={1} flexWrap="wrap">
        {PHASE_STEPS.map((st, idx) => {
          const isDone = st.num < phase;
          const isCurrent = st.num === phase;
          return (
            <Box key={st.num} gap={1}>
              {isCurrent ? (
                <Text backgroundColor="cyan" color="black" bold>
                  {' '}● {st.label}{' '}
                </Text>
              ) : (
                <Text color={isDone ? 'greenBright' : 'gray'} bold={isDone}>
                  {isDone ? '✓' : '○'} {st.label}
                </Text>
              )}
              {idx < PHASE_STEPS.length - 1 && (
                <Text color={isDone ? 'greenBright' : isCurrent ? 'magentaBright' : 'gray'}>
                  ══▶
                </Text>
              )}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};
