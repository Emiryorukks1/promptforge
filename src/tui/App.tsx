import React, { useEffect, useState } from 'react';
import { Box, Text, useInput } from 'ink';
import type { PromptForgeConfig } from '../core/config.js';
import { analyzeIdea, generatePromptOutput } from '../core/llm.js';
import type {
  AnalysisResult,
  GeneratedOutput,
  OutputLang,
  OutputMode,
  ProviderType,
  Suggestion,
  TargetTool,
} from '../core/schema.js';
import { CommandGuidePanel, type StageCommandHint } from './CyberTheme.js';
import { Header, type WizardPhase } from './Header.js';
import { IdeaStep } from './IdeaStep.js';
import { LoadingView } from './LoadingView.js';
import { OptionsStep } from './OptionsStep.js';
import { QuestionsStep } from './QuestionsStep.js';
import { ResultStep } from './ResultStep.js';
import { SelectionStep } from './SelectionStep.js';

type Step =
  | 'idea'
  | 'analyzing'
  | 'questions'
  | 'selection'
  | 'options'
  | 'generating'
  | 'result'
  | 'error';

interface AppProps {
  initialIdea?: string;
  provider: ProviderType;
  config: PromptForgeConfig;
  cwd: string;
  skipVerify?: boolean;
}

function stepToPhase(step: Step): WizardPhase {
  if (step === 'idea' || step === 'analyzing') return 1;
  if (step === 'questions') return 2;
  if (step === 'selection' || step === 'options' || step === 'generating') return 3;
  return 4;
}

export const App: React.FC<AppProps> = ({
  initialIdea,
  provider,
  config,
  cwd,
  skipVerify = false,
}) => {
  const [step, setStep] = useState<Step>(initialIdea ? 'analyzing' : 'idea');
  const [idea, setIdea] = useState(initialIdea ?? '');
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [selectedSuggestions, setSelectedSuggestions] = useState<Suggestion[]>([]);
  const [output, setOutput] = useState<GeneratedOutput | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  useInput((input, key) => {
    if (key.ctrl && input.toLowerCase() === 'k') {
      setShowGuide((g) => !g);
    }
  });

  const stageGuideMap: Record<Step, { name: string; hints: StageCommandHint[] }> = {
    idea: {
      name: 'FİKİR GİRİŞİ',
      hints: [
        { keys: 'Enter', desc: 'Fikri analiz et ve soruları aç' },
        { keys: 'V / Ctrl+R', desc: 'Çevrimdışı Whisper ile sesli anlat' },
        { keys: '1 / 2 / 3', desc: 'Hızlı örnek fikir doldur' },
        { keys: 'Ctrl+C', desc: 'Çıkış yap' },
      ],
    },
    questions: {
      name: 'NETLEŞTİRME',
      hints: [
        { keys: '↑ / ↓', desc: 'Seçenekler arasında gezin' },
        { keys: 'Enter', desc: 'Seçimi onayla ve ilerle' },
        { keys: 'Esc', desc: 'Önceki soruya / adıma dön' },
      ],
    },
    selection: {
      name: 'STACK & REPO',
      hints: [
        { keys: '↑ / ↓', desc: 'Teknoloji ve GitHub repolarında gezin' },
        { keys: 'Space', desc: 'İşaretle / Kaldır' },
        { keys: 'R', desc: 'Önerilen varsayılanlara sıfırla' },
        { keys: 'Enter / Esc', desc: 'Devam et / Geri dön' },
      ],
    },
    options: {
      name: 'ÇIKTI FORMATI',
      hints: [
        { keys: '↑ / ↓', desc: 'Ayar satırını değiştir' },
        { keys: '←/→ / Space', desc: 'Çoklu-YZ / Tek Prompt / Dil seç' },
        { keys: 'Enter / Esc', desc: 'Prompt üret / Geri dön' },
      ],
    },
    result: {
      name: 'SONUÇ & SOHBET',
      hints: [
        { keys: '1-4 / ← →', desc: 'Çoklu-YZ aşamalarını gez' },
        { keys: 'G', desc: "Bu prompt'a özel GitHub repoları öner & göm" },
        { keys: 'R', desc: 'Sohbetle promptu canlı revize et' },
        { keys: 'S / C / I', desc: 'Kaydet / Kopyala / Kurulum kodu' },
        { keys: 'Q / Esc', desc: 'Çıkış yap' },
      ],
    },
    analyzing: { name: 'ANALİZ', hints: [{ keys: 'Ctrl+C', desc: 'İşlemi iptal et' }] },
    generating: { name: 'ÜRETİM', hints: [{ keys: 'Ctrl+C', desc: 'İşlemi iptal et' }] },
    error: { name: 'HATA', hints: [{ keys: 'Ctrl+C', desc: 'Çıkış yap' }] },
  };

  const runAnalysis = async (ideaText: string) => {
    setIdea(ideaText);
    setStep('analyzing');
    setErrorMsg(null);
    try {
      const res = await analyzeIdea(ideaText, {
        provider,
        config,
        skipRegistryVerify: skipVerify,
      });
      setAnalysis(res);
      setStep(res.questions.length > 0 ? 'questions' : 'selection');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStep('error');
    }
  };

  useEffect(() => {
    if (initialIdea) {
      void runAnalysis(initialIdea);
    }
  }, []);

  const runGeneration = async (opts: {
    outputMode: OutputMode;
    targetTool: TargetTool;
    outputLang: OutputLang;
  }) => {
    if (!analysis) return;
    setStep('generating');
    setErrorMsg(null);
    try {
      const generated = await generatePromptOutput(
        {
          idea,
          projectTitle: analysis.projectTitle,
          summary: analysis.summary,
          selectedSuggestions,
          answers,
          targetTool: opts.targetTool,
          outputMode: opts.outputMode,
          outputLang: opts.outputLang,
        },
        { provider, config }
      );
      setOutput(generated);
      setStep('result');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStep('error');
    }
  };

  return (
    <Box flexDirection="column" padding={1} gap={1}>
      <Header phase={stepToPhase(step)} provider={provider} modeTag="MODE::WIZARD" />
      {showGuide && (
        <CommandGuidePanel
          stageName={stageGuideMap[step].name}
          stageHints={stageGuideMap[step].hints}
        />
      )}

      {step === 'idea' && (
        <IdeaStep initialIdea={idea} onSubmit={(val) => void runAnalysis(val)} />
      )}

      {step === 'analyzing' && (
        <LoadingView
          title="Fikrin analiz ediliyor ve açık kaynak ekosistem taranıyor..."
          subtitle={`Fikir: "${idea}"`}
          stages={[
            'Fikrin teknik gereksinimleri ve sorular çıkarılıyor',
            "GitHub Search API'den fikrine uygun açık kaynak repolar aranıyor",
            'npm & GitHub üzerinden paketlerin güncelliği ve yıldızları doğrulanıyor',
          ]}
        />
      )}

      {step === 'questions' && analysis && (
        <QuestionsStep
          projectTitle={analysis.projectTitle}
          summary={analysis.summary}
          questions={analysis.questions}
          onComplete={(ans) => {
            setAnswers(ans);
            setStep('selection');
          }}
          onBack={() => setStep('idea')}
        />
      )}

      {step === 'selection' && analysis && (
        <SelectionStep
          suggestions={analysis.suggestions}
          onComplete={(chosen) => {
            setSelectedSuggestions(chosen);
            setStep('options');
          }}
          onBack={() =>
            setStep(analysis.questions.length > 0 ? 'questions' : 'idea')
          }
        />
      )}

      {step === 'options' && (
        <OptionsStep
          defaultMode={config.defaultOutputMode ?? 'multi-ai'}
          defaultTool={config.defaultTargetTool ?? 'antigravity'}
          defaultLang={config.defaultLang ?? 'en'}
          selectedCount={selectedSuggestions.length}
          onConfirm={(opts) => void runGeneration(opts)}
          onBack={() => setStep('selection')}
        />
      )}

      {step === 'generating' && (
        <LoadingView
          title={`Seçtiğin ${selectedSuggestions.length} teknoloji & repo ile prompt paketi üretiliyor...`}
          stages={[
            'Onaylı teknoloji yığını ve GitHub repoları birleştiriliyor',
            'Aşama aşama promptlar ve önerilen YZ eşleştirmeleri yazılıyor',
            '.env.example ve AGENTS.md kural dosyası hazırlanıyor',
          ]}
        />
      )}

      {step === 'result' && output && (
        <ResultStep
          output={output}
          cwd={cwd}
          provider={provider}
          config={config}
          onUpdateOutput={setOutput}
        />
      )}

      {step === 'error' && (
        <Box flexDirection="column" borderStyle="round" borderColor="red" padding={1} gap={1}>
          <Text bold color="red">
            ❌ Bir hata oluştu
          </Text>
          <Text>{errorMsg}</Text>
          <Text dimColor>
            İpucu: API anahtarı olmadan denemek için `pf --demo` komutunu veya ayarlar için `pf config` komutunu kullanabilirsin.
          </Text>
        </Box>
      )}
    </Box>
  );
};
