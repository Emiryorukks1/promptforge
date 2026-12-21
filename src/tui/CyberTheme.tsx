import React from 'react';
import { Box, Text } from 'ink';

interface KeyCapProps {
  keys: string;
  label: string;
  accent?: string;
}

/**
 * Cyberpunk neon keycap badge for bottom HUD bars, e.g. [R] Sohbetle Düzenle
 */
export const KeyCap: React.FC<KeyCapProps> = ({
  keys,
  label,
  accent = 'cyanBright',
}) => (
  <Box>
    <Text color={accent} bold>
      [{keys}]
    </Text>
    <Text color="gray"> {label}</Text>
  </Box>
);

interface CyberHudBarProps {
  items: Array<{ keys: string; label: string; accent?: string }>;
}

export const CyberHudBar: React.FC<CyberHudBarProps> = ({ items }) => (
  <Box gap={2} flexWrap="wrap">
    {items.map((item, idx) => (
      <KeyCap key={idx} keys={item.keys} label={item.label} accent={item.accent} />
    ))}
  </Box>
);

interface SectionBannerProps {
  code: string;
  title: string;
  rightText?: string;
}

export const SectionBanner: React.FC<SectionBannerProps> = ({
  code,
  title,
  rightText,
}) => (
  <Box justifyContent="space-between">
    <Box gap={1}>
      <Text color="magentaBright" bold>
        ▸▸
      </Text>
      <Text color="cyanBright" bold>
        {code}
      </Text>
      <Text color="magenta" bold>
        //
      </Text>
      <Text color="whiteBright" bold>
        {title}
      </Text>
    </Box>
    {rightText && (
      <Text color="cyan" dimColor>
        {rightText}
      </Text>
    )}
  </Box>
);

export interface StageCommandHint {
  keys: string;
  desc: string;
}

interface CommandGuidePanelProps {
  stageName: string;
  stageHints: StageCommandHint[];
}

/**
 * Universal toggleable Cyber Command Guide (Ctrl+K) available on EVERY TUI screen.
 */
export const CommandGuidePanel: React.FC<CommandGuidePanelProps> = ({
  stageName,
  stageHints,
}) => (
  <Box
    flexDirection="row"
    borderStyle="double"
    borderColor="magentaBright"
    paddingX={2}
    paddingY={0}
    gap={3}
  >
    <Box flexDirection="column" width="50%">
      <Text bold color="cyanBright">
        // BU AŞAMA ({stageName})
      </Text>
      {stageHints.map((h, idx) => (
        <Text key={idx} wrap="truncate-end">
          <Text color="greenBright" bold>
            {h.keys.padEnd(13)}
          </Text>
          <Text color="white">{h.desc}</Text>
        </Text>
      ))}
    </Box>

    <Box flexDirection="column" width="50%">
      <Text bold color="magentaBright">
        // TÜM KOMUTLAR (Ctrl+K Kapat)
      </Text>
      <Text wrap="truncate-end">
        <Text color="yellowBright" bold>
          pf / pf chat{' '}
        </Text>
        <Text color="gray">Sınırsız AI sohbeti</Text>
      </Text>
      <Text wrap="truncate-end">
        <Text color="yellowBright" bold>
          pf wizard{'    '}
        </Text>
        <Text color="gray">Hızlı 4 adımlı sihirbaz</Text>
      </Text>
      <Text wrap="truncate-end">
        <Text color="yellowBright" bold>
          pf repos{'     '}
        </Text>
        <Text color="gray">Modüler GitHub repo ara</Text>
      </Text>
      <Text wrap="truncate-end">
        <Text color="yellowBright" bold>
          pf resume{'    '}
        </Text>
        <Text color="gray">Projeye kaldığın yerden devam</Text>
      </Text>
      <Text wrap="truncate-end">
        <Text color="yellowBright" bold>
          pf commands{'  '}
        </Text>
        <Text color="gray">Tüm komut rehberini listele</Text>
      </Text>
    </Box>
  </Box>
);
