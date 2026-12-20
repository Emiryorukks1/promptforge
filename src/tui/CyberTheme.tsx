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
