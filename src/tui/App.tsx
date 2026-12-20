import React, { useEffect, useState } from 'react';
import { Box, Text } from 'ink';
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
import { IdeaStep } from './IdeaStep.js';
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

const PROVIDER_BADGE: Record<ProviderType, { label: string; color: string }> = {
  gemini: { label: 'Gemini API', color: 'green' },
  ollama: { label: 'Ollama Yerel', color: 'magenta' },
  demo: { label: 'Demo Modu', color: 'yellow' },
};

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
  const [spinnerTick, setSpinnerTick] = useState(0);

  const spinnerFrames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

  useEffect(() => {
    if (step !== 'analyzing' && step !== 'generating') return;
    const timer = setInterval(() => {
      setSpinnerTick((t) => (t + 1) % spinnerFrames.length);
    }, 80);
    return () => clearInterval(timer);
  }, [step]);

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

  const badge = PROVIDER_BADGE[provider];

  return (
    <Box flexDirection="column" padding={1} gap={1}>
      {/* Top Herdr-style Header Bar */}
      <Box
        borderStyle="double"
        borderColor="cyan"
        paddingX={2}
        justifyContent="space-between"
      >
        <Text bold color="cyan">
          🔨 PromptForge CLI v0.1.0
        </Text>
        <Box gap={2}>
          <Text color={badge.color} bold>
            [{badge.label}]
          </Text>
          <Text dimColor>pf</Text>
        </Box>
      </Box>

      {step === 'idea' && (
        <IdeaStep initialIdea={idea} onSubmit={(val) => void runAnalysis(val)} />
      )}

      {step === 'analyzing' && (
        <Box flexDirection="column" gap={1} paddingY={1}>
          <Text color="cyan" bold>
            {spinnerFrames[spinnerTick]} Fikrin analiz ediliyor ve kütüphaneler GitHub/npm üzerinden doğrulanıyor...
          </Text>
          <Text dimColor>Fikir: &quot;{idea}&quot;</Text>
        </Box>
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
        <Box flexDirection="column" gap={1} paddingY={1}>
          <Text color="green" bold>
            {spinnerFrames[spinnerTick]} Seçtiğin {selectedSuggestions.length} teknolojiye göre optimize prompt ve kurulum dosyaları hazırlanıyor...
          </Text>
        </Box>
      )}

      {step === 'result' && output && <ResultStep output={output} cwd={cwd} />}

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
