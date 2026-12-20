import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import type { ClarifyQuestion } from '../core/schema.js';

interface QuestionsStepProps {
  projectTitle: string;
  summary: string;
  questions: ClarifyQuestion[];
  onComplete: (answers: Record<string, string>) => void;
  onBack: () => void;
}

export const QuestionsStep: React.FC<QuestionsStepProps> = ({
  projectTitle,
  summary,
  questions,
  onComplete,
  onBack,
}) => {
  const [qIndex, setQIndex] = useState(0);
  const [optIndex, setOptIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const current = questions[qIndex];

  useInput((_input, key) => {
    if (!current) {
      onComplete(answers);
      return;
    }

    if (key.upArrow) {
      setOptIndex((prev) => (prev > 0 ? prev - 1 : current.options.length - 1));
      return;
    }

    if (key.downArrow) {
      setOptIndex((prev) => (prev + 1) % current.options.length);
      return;
    }

    if (key.escape) {
      if (qIndex > 0) {
        setQIndex(qIndex - 1);
        setOptIndex(0);
      } else {
        onBack();
      }
      return;
    }

    if (key.return) {
      const selected = current.options[optIndex] ?? current.options[0];
      const nextAnswers = { ...answers, [current.question]: selected };
      setAnswers(nextAnswers);

      if (qIndex + 1 < questions.length) {
        setQIndex(qIndex + 1);
        setOptIndex(0);
      } else {
        onComplete(nextAnswers);
      }
    }
  });

  if (!current) {
    return <Text dimColor>Öneriler yükleniyor...</Text>;
  }

  return (
    <Box flexDirection="column" gap={1}>
      <Box flexDirection="column">
        <Text bold color="cyan">
          Adım 2/4 — Fikri Netleştir (Soru {qIndex + 1}/{questions.length})
        </Text>
        <Text bold>{projectTitle}</Text>
        <Text dimColor>{summary}</Text>
      </Box>

      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor="blue"
        paddingX={2}
        paddingY={1}
        gap={1}
      >
        <Text bold color="white">
          ? {current.question}
        </Text>
        <Box flexDirection="column">
          {current.options.map((opt, idx) => {
            const active = idx === optIndex;
            return (
              <Text key={idx} color={active ? 'cyan' : undefined} bold={active}>
                {active ? '▸ ' : '  '}
                {opt}
              </Text>
            );
          })}
        </Box>
      </Box>

      <Text dimColor>↑/↓ Seç • Enter Onayla • Esc Geri</Text>
    </Box>
  );
};
