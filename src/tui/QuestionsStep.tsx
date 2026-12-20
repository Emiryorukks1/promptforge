import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import type { ClarifyQuestion } from '../core/schema.js';
import { CyberHudBar, SectionBanner } from './CyberTheme.js';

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
    return <Text color="cyan">⚡ Öneriler yükleniyor...</Text>;
  }

  const filled = '█'.repeat(qIndex + 1);
  const empty = '░'.repeat(Math.max(0, questions.length - qIndex - 1));

  return (
    <Box flexDirection="column" gap={1}>
      <SectionBanner
        code="02"
        title="PARAMETRE NETLEŞTİRME"
        rightText={`[${filled}${empty}] ${qIndex + 1}/${questions.length}`}
      />

      <Box flexDirection="column" paddingX={1}>
        <Text bold color="yellowBright">
          ◈ {projectTitle}
        </Text>
        <Text color="gray" wrap="wrap">
          {summary}
        </Text>
      </Box>

      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor="magentaBright"
        paddingX={2}
        paddingY={1}
        gap={1}
      >
        <Text bold color="cyanBright">
          ⚡ {current.question}
        </Text>
        <Box flexDirection="column">
          {current.options.map((opt, idx) => {
            const active = idx === optIndex;
            return active ? (
              <Text key={idx} backgroundColor="cyan" color="black" bold>
                {' '}▸ {opt}{' '}
              </Text>
            ) : (
              <Text key={idx} color="white">
                {'   '}
                {opt}
              </Text>
            );
          })}
        </Box>
      </Box>

      <CyberHudBar
        items={[
          { keys: '↑/↓', label: 'Seçenek Değiştir', accent: 'cyanBright' },
          { keys: 'Enter', label: 'Onayla', accent: 'greenBright' },
          { keys: 'Esc', label: 'Geri', accent: 'yellowBright' },
        ]}
      />
    </Box>
  );
};
