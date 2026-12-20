import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import { TextInput } from './TextInput.js';

const EXAMPLE_IDEAS = [
  'Kuaförler için online randevu, takvim ve e-posta hatırlatma uygulaması',
  'Öğrenciler için PDF notlarından soru ve özet çıkaran yapay zeka çalışma platformu',
  'Küçük işletmeler için stok, fatura ve online ödeme destekli SaaS yönetim paneli',
];

interface IdeaStepProps {
  initialIdea?: string;
  onSubmit: (idea: string) => void;
}

export const IdeaStep: React.FC<IdeaStepProps> = ({ initialIdea = '', onSubmit }) => {
  const [idea, setIdea] = useState(initialIdea);
  const [error, setError] = useState<string | null>(null);

  useInput((input, key) => {
    if (idea.length === 0 && (input === '1' || input === '2' || input === '3')) {
      const idx = Number(input) - 1;
      setIdea(EXAMPLE_IDEAS[idx] ?? '');
      setError(null);
      return;
    }
    if (key.tab && idea.length === 0) {
      setIdea(EXAMPLE_IDEAS[0]);
      setError(null);
    }
  });

  const handleSubmit = (val: string) => {
    const trimmed = val.trim();
    if (trimmed.length < 5) {
      setError('Lütfen en az 5 karakterlik bir uygulama fikri yazın (veya 1/2/3 ile örnek seçin).');
      return;
    }
    setError(null);
    onSubmit(trimmed);
  };

  return (
    <Box flexDirection="column" gap={1}>
      <Box flexDirection="column">
        <Text bold color="cyan">
          Adım 1/4 — Uygulama Fikrini Anlat
        </Text>
        <Text dimColor>
          Ne yapmak istediğini kendi cümlelerinle yaz; PromptForge sana doğrulanmış dil, framework ve GitHub eklentilerini önersin.
        </Text>
      </Box>

      <Box borderStyle="round" borderColor="cyan" paddingX={1} paddingY={1}>
        <Text color="cyan" bold>
          ▸{' '}
        </Text>
        <TextInput
          value={idea}
          onChange={(v) => {
            setIdea(v);
            if (error) setError(null);
          }}
          onSubmit={handleSubmit}
          placeholder="Örn: Berberler için randevu ve hatırlatma uygulaması..."
        />
      </Box>

      {error && <Text color="red">⚠ {error}</Text>}

      <Box flexDirection="column" marginTop={1}>
        <Text bold dimColor>
          Hızlı Örnekler (kutu boşken 1, 2 veya 3 tuşuna bas):
        </Text>
        {EXAMPLE_IDEAS.map((ex, idx) => (
          <Text key={idx} dimColor>
            {'  '}
            <Text color="yellow">[{idx + 1}]</Text> {ex}
          </Text>
        ))}
      </Box>

      <Box marginTop={1}>
        <Text dimColor>Enter: Analiz Et • Ctrl+C: Çıkış</Text>
      </Box>
    </Box>
  );
};
