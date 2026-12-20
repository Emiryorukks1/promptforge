import React, { useMemo, useState } from 'react';
import { Box, Text, useInput } from 'ink';
import { formatNumberCompact, formatRelativeTime } from '../core/registry.js';
import { CATEGORY_LABELS, type Category, type Suggestion } from '../core/schema.js';
import { CyberHudBar, SectionBanner } from './CyberTheme.js';

interface SelectionStepProps {
  suggestions: Suggestion[];
  onComplete: (selected: Suggestion[]) => void;
  onBack: () => void;
}

const VISIBLE_ROWS = 12;

const CATEGORY_COLORS: Record<Category, string> = {
  platform: 'whiteBright',
  language: 'blueBright',
  framework: 'cyanBright',
  database: 'greenBright',
  library: 'cyan',
  'github-repo': 'magentaBright',
  service: 'yellowBright',
  feature: 'gray',
};

export const SelectionStep: React.FC<SelectionStepProps> = ({
  suggestions,
  onComplete,
  onBack,
}) => {
  const [cursor, setCursor] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(suggestions.filter((s) => s.recommended).map((s) => s.id))
  );

  const activeItem = suggestions[cursor];
  const githubRepoCount = useMemo(
    () => suggestions.filter((s) => s.category === 'github-repo').length,
    [suggestions]
  );

  const windowRange = useMemo(() => {
    const start = Math.max(
      0,
      Math.min(
        cursor - Math.floor(VISIBLE_ROWS / 2),
        Math.max(0, suggestions.length - VISIBLE_ROWS)
      )
    );
    return { start, end: Math.min(suggestions.length, start + VISIBLE_ROWS) };
  }, [cursor, suggestions.length]);

  useInput((input, key) => {
    if (key.upArrow || input === 'k') {
      setCursor((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
      return;
    }
    if (key.downArrow || input === 'j') {
      setCursor((prev) => (prev + 1) % suggestions.length);
      return;
    }
    if (input === ' ') {
      if (!activeItem) return;
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(activeItem.id)) {
          next.delete(activeItem.id);
        } else {
          next.add(activeItem.id);
        }
        return next;
      });
      return;
    }
    if (input.toLowerCase() === 'r') {
      setSelectedIds(new Set(suggestions.filter((s) => s.recommended).map((s) => s.id)));
      return;
    }
    if (key.escape) {
      onBack();
      return;
    }
    if (key.return) {
      const chosen = suggestions.filter((s) => selectedIds.has(s.id));
      onComplete(chosen.length > 0 ? chosen : suggestions.filter((s) => s.recommended));
    }
  });

  const renderStatusBadge = (s: Suggestion) => {
    if (s.meta?.status === 'verified') return <Text color="greenBright">✓</Text>;
    if (s.meta?.status === 'warning') return <Text color="yellowBright">⚠</Text>;
    return <Text dimColor>·</Text>;
  };

  return (
    <Box flexDirection="column" gap={1}>
      <SectionBanner
        code="03"
        title={`TEKNOLOJİ & GİTHUB MATRİSİ (${selectedIds.size} SEÇİLİ${
          githubRepoCount > 0 ? ` • ${githubRepoCount} REPO` : ''
        })`}
        rightText={`NODE ${cursor + 1}/${suggestions.length}`}
      />

      <Box flexDirection="row" gap={1}>
        {/* Left Pane: Scrollable Neon Matrix */}
        <Box
          flexDirection="column"
          width="54%"
          borderStyle="round"
          borderColor="cyanBright"
          paddingX={1}
          overflow="hidden"
        >
          <Text bold color="cyan">
            // ÖNERİLER &amp; AÇIK KAYNAK REPOLAR
          </Text>
          {suggestions.slice(windowRange.start, windowRange.end).map((item, relIdx) => {
            const idx = windowRange.start + relIdx;
            const isCursor = idx === cursor;
            const isChecked = selectedIds.has(item.id);
            return (
              <Box key={item.id} justifyContent="space-between">
                <Text
                  color={isCursor ? 'cyanBright' : isChecked ? 'whiteBright' : 'gray'}
                  bold={isCursor}
                  wrap="truncate-end"
                >
                  {isCursor ? '⚡ ' : '  '}
                  <Text color={isChecked ? 'greenBright' : 'gray'}>
                    [{isChecked ? '✓' : ' '}]
                  </Text>{' '}
                  {item.name}
                </Text>
                <Box gap={1} flexShrink={0}>
                  {item.meta?.githubStars !== undefined && (
                    <Text color="yellowBright">★{formatNumberCompact(item.meta.githubStars)}</Text>
                  )}
                  <Text color={CATEGORY_COLORS[item.category]}>
                    ({CATEGORY_LABELS[item.category]})
                  </Text>
                  {renderStatusBadge(item)}
                </Box>
              </Box>
            );
          })}
          {suggestions.length > VISIBLE_ROWS && (
            <Text color="magenta" dimColor>
              {windowRange.end < suggestions.length
                ? '▼ daha fazla öneri / GitHub reposu var...'
                : '▲ liste sonu'}
            </Text>
          )}
        </Box>

        {/* Right Pane: Cyber Telemetry & Verification */}
        <Box
          flexDirection="column"
          width="46%"
          borderStyle="round"
          borderColor={activeItem?.category === 'github-repo' ? 'magentaBright' : 'blueBright'}
          paddingX={1}
          gap={1}
          overflow="hidden"
        >
          <Text
            bold
            color={activeItem?.category === 'github-repo' ? 'magentaBright' : 'cyanBright'}
          >
            {activeItem?.category === 'github-repo'
              ? '// GİTHUB AÇIK KAYNAK REPO TELEMETRİSİ'
              : '// CANLI DOĞRULAMA TELEMETRİSİ'}
          </Text>
          {activeItem ? (
            <Box flexDirection="column" gap={1}>
              <Box flexDirection="column">
                <Text bold color="whiteBright">
                  ◈ {activeItem.name}{' '}
                  {activeItem.recommended && <Text color="greenBright">[ÖNERİLEN]</Text>}
                </Text>
                <Text color={CATEGORY_COLORS[activeItem.category]}>
                  Kategori :: {CATEGORY_LABELS[activeItem.category]}
                </Text>
              </Box>

              <Box flexDirection="column">
                <Text bold color="yellowBright">
                  ▸ Neden Önerildi?
                </Text>
                <Text wrap="wrap" color="white">
                  {activeItem.reason}
                </Text>
              </Box>

              <Box flexDirection="column">
                <Text bold color="cyanBright">
                  ▸ Ağ Doğrulama Durumu
                </Text>
                {activeItem.meta?.status === 'verified' && (
                  <Text color="greenBright">✓ VERIFIED :: npm / GitHub onaylı</Text>
                )}
                {activeItem.meta?.status === 'warning' && (
                  <Text color="yellowBright">⚠ WARNING :: {activeItem.meta.warning}</Text>
                )}
                {(!activeItem.meta || activeItem.meta.status === 'skipped') && (
                  <Text dimColor>○ LOCAL :: Mimari seçenek / Çevrimdışı</Text>
                )}
                {activeItem.npm && (
                  <Text wrap="truncate-end">
                    <Text color="cyan">npm    :</Text>{' '}
                    <Text color="whiteBright">{activeItem.npm}</Text>
                    {activeItem.meta?.npmVersion ? (
                      <Text color="greenBright"> v{activeItem.meta.npmVersion}</Text>
                    ) : null}
                    {activeItem.meta?.npmWeeklyDownloads
                      ? ` (${formatNumberCompact(activeItem.meta.npmWeeklyDownloads)}/hf)`
                      : ''}
                  </Text>
                )}
                {activeItem.repo && (
                  <Text wrap="truncate-end">
                    <Text color="magenta">GitHub :</Text>{' '}
                    <Text color="magentaBright">{activeItem.repo}</Text>
                    {activeItem.meta?.githubStars !== undefined ? (
                      <Text color="yellowBright">
                        {' '}
                        (★ {formatNumberCompact(activeItem.meta.githubStars)})
                      </Text>
                    ) : null}
                  </Text>
                )}
                {activeItem.meta?.githubUrl && (
                  <Text color="blueBright" wrap="truncate-end">
                    Link   : {activeItem.meta.githubUrl}
                  </Text>
                )}
                {(activeItem.meta?.githubLicense || activeItem.meta?.githubLastPush) && (
                  <Text dimColor>
                    Lisans : {activeItem.meta.githubLicense ?? '-'} • Güncelleme:{' '}
                    {formatRelativeTime(activeItem.meta.githubLastPush)}
                  </Text>
                )}
              </Box>
            </Box>
          ) : (
            <Text dimColor>Öneri seçilmedi.</Text>
          )}
        </Box>
      </Box>

      <CyberHudBar
        items={[
          { keys: '↑/↓', label: 'Gezin', accent: 'cyanBright' },
          { keys: 'Space', label: 'Seç / Kaldır', accent: 'greenBright' },
          { keys: 'R', label: 'Önerilenlere Sıfırla', accent: 'yellowBright' },
          { keys: 'Enter', label: 'Devam Et', accent: 'magentaBright' },
          { keys: 'Esc', label: 'Geri', accent: 'gray' },
        ]}
      />
    </Box>
  );
};
