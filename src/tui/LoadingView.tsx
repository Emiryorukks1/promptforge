import React, { useEffect, useState } from 'react';
import { Box, Text, useInput } from 'ink';

interface LoadingViewProps {
  title: string;
  subtitle?: string;
  stages: string[];
  onCancel?: () => void;
}

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const CYBER_TELEMETRY = [
  '0x7F1A :: NEURAL_PARSER_ACTIVE',
  '0x8B4C :: SCANNING_GITHUB_GRAPH',
  '0x9C2E :: VERIFYING_NPM_SIGNATURES',
  '0xA3F0 :: SYNTHESIZING_BLUEPRINT',
];

export const LoadingView: React.FC<LoadingViewProps> = ({
  title,
  subtitle,
  stages,
  onCancel,
}) => {
  const [tick, setTick] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 80);
    const secTimer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => {
      clearInterval(timer);
      clearInterval(secTimer);
    };
  }, []);

  useInput(
    (_input, key) => {
      if (key.escape && onCancel) {
        onCancel();
      }
    },
    { isActive: Boolean(onCancel) }
  );

  const activeStage = Math.min(stages.length - 1, Math.floor(tick / 10));
  const barWidth = 34;
  const pos = tick % barWidth;

  const leftFill = '█'.repeat(Math.max(0, pos));
  const headGlow = '▓▒';
  const rightEmpty = '░'.repeat(Math.max(0, barWidth - pos - 2));
  const timeStr = `00:${String(elapsedSec).padStart(2, '0')}`;

  return (
    <Box
      flexDirection="column"
      borderStyle="double"
      borderColor="magentaBright"
      paddingX={2}
      paddingY={1}
      gap={1}
    >
      <Box justifyContent="space-between">
        <Text bold color="cyanBright">
          {SPINNER_FRAMES[tick % SPINNER_FRAMES.length]} {title}
        </Text>
        <Text color="magenta" dimColor>
          [{timeStr} • {CYBER_TELEMETRY[Math.floor(tick / 6) % CYBER_TELEMETRY.length]}]
        </Text>
      </Box>

      {/* Dual-tone neon scan bar */}
      <Text>
        <Text color="cyanBright">[</Text>
        <Text color="cyanBright">{leftFill}</Text>
        <Text color="magentaBright" bold>
          {headGlow}
        </Text>
        <Text color="gray">{rightEmpty}</Text>
        <Text color="cyanBright">]</Text>
      </Text>

      <Box flexDirection="column">
        {stages.map((st, idx) => {
          const isDone = idx < activeStage;
          const isCurrent = idx === activeStage;
          return (
            <Text
              key={idx}
              color={isDone ? 'greenBright' : isCurrent ? 'cyanBright' : 'gray'}
              bold={isCurrent}
            >
              {isDone
                ? '  [✓] '
                : isCurrent
                  ? `  [${SPINNER_FRAMES[tick % SPINNER_FRAMES.length]}] `
                  : '  [·] '}
              {st}
            </Text>
          );
        })}
      </Box>

      {subtitle && (
        <Text color="yellow" dimColor>
          ▸ {subtitle}
        </Text>
      )}
      {onCancel && (
        <Text color="gray">
          <Text color="redBright" bold>
            [Esc]
          </Text>{' '}
          İptal et ve geri dön{elapsedSec >= 10 ? ' (Sunucu yavaşsa yedek model deneniyor...)' : ''}
        </Text>
      )}
    </Box>
  );
};
