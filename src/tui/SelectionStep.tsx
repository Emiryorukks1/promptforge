import React, { useMemo, useState } from 'react';
import { Box, Text, useInput } from 'ink';
import { formatNumberCompact, formatRelativeTime } from '../core/registry.js';
import { CATEGORY_LABELS, type Suggestion } from '../core/schema.js';

interface SelectionStepProps {
  suggestions: Suggestion[];
  onComplete: (selected: Suggestion[]) => void;
  onBack: () => void;
}

const VISIBLE_ROWS = 12;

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

  const windowRange = useMemo(() => {
    const start = Math.max(
      0,
      Math.min(cursor - Math.floor(VISIBLE_ROWS / 2), Math.max(0, suggestions.length - VISIBLE_ROWS))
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
    if (s.meta?.status === 'verified') return <Text color="green">✓</Text>;
    if (s.meta?.status === 'warning') return <Text color="yellow">⚠</Text>;
    return <Text dimColor>·</Text>;
  };

  return (
    <Box flexDirection="column" gap={1}>
      <Box justifyContent="space-between">
        <Text bold color="cyan">
          Adım 3/4 — Teknoloji ve Eklentileri Seç ({selectedIds.size} seçili)
        </Text>
        <Text dimColor>
          {cursor + 1}/{suggestions.length}
        </Text>
      </Box>

      <Box flexDirection="row" gap={1}>
        {/* Left Pane: Scrollable list */}
        <Box
          flexDirection="column"
          width="52%"
          borderStyle="round"
          borderColor="cyan"
          paddingX={1}
        >
          <Text bold dimColor>
            ÖNERİLER
          </Text>
          {suggestions.slice(windowRange.start, windowRange.end).map((item, relIdx) => {
            const idx = windowRange.start + relIdx;
            const isCursor = idx === cursor;
            const isChecked = selectedIds.has(item.id);
            return (
              <Box key={item.id} justifyContent="space-between">
                <Text color={isCursor ? 'cyan' : undefined} bold={isCursor}>
                  {isCursor ? '▸ ' : '  '}
                  <Text color={isChecked ? 'green' : 'gray'}>
                    [{isChecked ? 'x' : ' '}]
                  </Text>{' '}
                  {item.name}
                </Text>
                <Box gap={1}>
                  <Text dimColor>({CATEGORY_LABELS[item.category]})</Text>
                  {renderStatusBadge(item)}
                </Box>
              </Box>
            );
          })}
          {suggestions.length > VISIBLE_ROWS && (
            <Text dimColor>
              {windowRange.end < suggestions.length ? '↓ daha fazla öneri var...' : ' '}
            </Text>
          )}
        </Box>

        {/* Right Pane: Live GitHub/npm Verification Details */}
        <Box
          flexDirection="column"
          width="48%"
          borderStyle="round"
          borderColor="gray"
          paddingX={1}
          gap={1}
        >
          <Text bold dimColor>
            DETAY & DOĞRULAMA
          </Text>
          {activeItem ? (
            <Box flexDirection="column" gap={1}>
              <Box flexDirection="column">
                <Text bold color="white">
                  {activeItem.name}{' '}
                  {activeItem.recommended && <Text color="green">(Önerilen)</Text>}
                </Text>
                <Text dimColor>Kategori: {CATEGORY_LABELS[activeItem.category]}</Text>
              </Box>

              <Box flexDirection="column">
                <Text bold color="yellow">
                  Neden Önerildi?
                </Text>
                <Text wrap="wrap">{activeItem.reason}</Text>
              </Box>

              <Box flexDirection="column">
                <Text bold color="cyan">
                  Doğrulama Bilgisi
                </Text>
                {activeItem.meta?.status === 'verified' && (
                  <Text color="green">✅ npm / GitHub üzerinden doğrulandı</Text>
                )}
                {activeItem.meta?.status === 'warning' && (
                  <Text color="yellow">⚠️ {activeItem.meta.warning}</Text>
                )}
                {(!activeItem.meta || activeItem.meta.status === 'skipped') && (
                  <Text dimColor>○ Mimari seçenek / Çevrimdışı mod</Text>
                )}
                {activeItem.npm && (
                  <Text>
                    npm    : <Text color="white">{activeItem.npm}</Text>
                    {activeItem.meta?.npmVersion ? ` v${activeItem.meta.npmVersion}` : ''}
                    {activeItem.meta?.npmWeeklyDownloads
                      ? ` (${formatNumberCompact(activeItem.meta.npmWeeklyDownloads)}/hf)`
                      : ''}
                  </Text>
                )}
                {activeItem.repo && (
                  <Text>
                    GitHub : <Text color="white">{activeItem.repo}</Text>
                    {activeItem.meta?.githubStars !== undefined
                      ? ` (⭐ ${formatNumberCompact(activeItem.meta.githubStars)})`
                      : ''}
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

      <Text dimColor>
        ↑/↓ Gezin • Space Seç/Kaldır • R Önerilenlere Sıfırla • Enter Devam • Esc Geri
      </Text>
    </Box>
  );
};
