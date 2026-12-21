import React, { useEffect, useState } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import type { PromptForgeConfig } from '../core/config.js';
import {
  analyzeResumeProject,
  collectProjectSnapshot,
  generateResumePromptOutput,
  RESUME_CATEGORY_LABELS,
  type ProjectResumeSnapshot,
  type ResumeAnalysis,
  type ResumeTask,
} from '../core/resume.js';
import type { GeneratedOutput, OutputLang, ProviderType } from '../core/schema.js';
import { CommandGuidePanel, CyberHudBar, SectionBanner } from './CyberTheme.js';
import { Header } from './Header.js';
import { LoadingView } from './LoadingView.js';
import { ResultStep } from './ResultStep.js';
import { TextInput } from './TextInput.js';

interface ResumeAppProps {
  cwd: string;
  provider: ProviderType;
  config: PromptForgeConfig;
}

type ResumeStep = 'scanning' | 'select' | 'generating' | 'result' | 'error';

const PRIORITY_COLORS: Record<ResumeTask['priority'], string> = {
  high: 'redBright',
  medium: 'yellowBright',
  low: 'cyan',
};

export const ResumeApp: React.FC<ResumeAppProps> = ({ cwd, provider, config }) => {
  const { exit } = useApp();
  const [step, setStep] = useState<ResumeStep>('scanning');
  const [snapshot, setSnapshot] = useState<ProjectResumeSnapshot | null>(null);
  const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(null);
  const [cursor, setCursor] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [customGoal, setCustomGoal] = useState('');
  const [editingGoal, setEditingGoal] = useState(false);
  const [outputLang, setOutputLang] = useState<OutputLang>(config.defaultLang ?? 'en');
  const [output, setOutput] = useState<GeneratedOutput | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  useInput((input, key) => {
    if (key.ctrl && input.toLowerCase() === 'k') {
      setShowGuide((g) => !g);
    }
  });

  useEffect(() => {
    const run = async () => {
      try {
        const snap = collectProjectSnapshot(cwd);
        setSnapshot(snap);
        const res = await analyzeResumeProject(snap, { provider, config });
        setAnalysis(res);
        setSelectedIds(new Set(res.nextTasks.filter((t) => t.recommended).map((t) => t.id)));
        setStep('select');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setStep('error');
      }
    };
    void run();
  }, []);

  const handleGenerate = async () => {
    if (!snapshot || !analysis) return;
    setStep('generating');
    try {
      const chosen = analysis.nextTasks.filter((t) => selectedIds.has(t.id));
      const finalTasks = chosen.length > 0 ? chosen : analysis.nextTasks.slice(0, 2);
      const generated = await generateResumePromptOutput(
        snapshot,
        analysis,
        finalTasks,
        customGoal,
        { provider, config, outputLang }
      );
      setOutput(generated);
      setStep('result');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStep('error');
    }
  };

  useInput(
    (input, key) => {
      if (step !== 'select' || !analysis) return;

      if (editingGoal) {
        if (key.escape) {
          setEditingGoal(false);
        }
        return;
      }

      if (key.upArrow || input === 'k') {
        setCursor((c) => (c > 0 ? c - 1 : analysis.nextTasks.length - 1));
        return;
      }
      if (key.downArrow || input === 'j') {
        setCursor((c) => (c + 1) % analysis.nextTasks.length);
        return;
      }
      if (input === ' ') {
        const current = analysis.nextTasks[cursor];
        if (!current) return;
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(current.id)) next.delete(current.id);
          else next.add(current.id);
          return next;
        });
        return;
      }
      if (input.toLowerCase() === 'e') {
        setEditingGoal(true);
        return;
      }
      if (input.toLowerCase() === 'l') {
        setOutputLang((prev) => (prev === 'en' ? 'tr' : 'en'));
        return;
      }
      if (input.toLowerCase() === 'q' || key.escape) {
        exit();
        return;
      }
      if (key.return) {
        void handleGenerate();
      }
    },
    { isActive: step === 'select' }
  );

  const activeTask = analysis?.nextTasks[cursor];

  return (
    <Box flexDirection="column" padding={1} gap={1}>
      <Header
        phase={step === 'scanning' ? 1 : step === 'select' || step === 'generating' ? 3 : 4}
        provider={provider}
        modeTag="MODE::RESUME"
      />
      {showGuide && (
        <CommandGuidePanel
          stageName={step === 'result' ? 'DEVAM SONUCU' : 'PROJE DEVAM'}
          stageHints={
            step === 'result'
              ? [
                  { keys: 'G', desc: "Devam prompt'una özel GitHub repoları öner & göm" },
                  { keys: 'R', desc: 'Sohbetle devam promptunu revize et' },
                  { keys: 'S / C', desc: 'RESUME_PROMPT.md kaydet / Kopyala' },
                  { keys: '↑ / ↓', desc: 'Metni kaydır' },
                  { keys: 'Q / Esc', desc: 'Çıkış' },
                ]
              : [
                  { keys: '↑ / ↓', desc: 'Sıradaki adımlarda gezin' },
                  { keys: 'Space', desc: 'Görevi seç / kaldır' },
                  { keys: 'E', desc: 'Kendi ekstra hedefini yaz' },
                  { keys: 'L / Enter', desc: 'Dil seç / Devam promptu üret' },
                ]
          }
        />
      )}

      {step === 'scanning' && (
        <LoadingView
          title="Mevcut projen analiz ediliyor (Kaldığın Yerden Devam Et)..."
          subtitle={`Klasör: ${cwd}`}
          stages={[
            'Git geçmişi, son commit ve yarım kalmış dosyalar okunuyor',
            'Klasör ağacı, bağımlılıklar ve TODO/FIXME notları taranıyor',
            'Nerede kaldın özeti ve sıradaki adımlar çıkarılıyor',
          ]}
        />
      )}

      {step === 'select' && snapshot && analysis && (
        <Box flexDirection="column" gap={1}>
          <SectionBanner
            code="RESUME"
            title={`BAĞLAM KURTARMA // ${snapshot.projectName.toUpperCase()}`}
            rightText={`GIT::${snapshot.gitBranch ?? '-'} • WIP:${snapshot.uncommittedFiles.length} • TODO:${snapshot.todos.length}`}
          />

          {/* Where You Left Off Card */}
          <Box
            flexDirection="column"
            borderStyle="round"
            borderColor="yellowBright"
            paddingX={1}
          >
            <Text bold color="yellowBright">
              📍 NEREDE KALDIN?
            </Text>
            <Text color="whiteBright" wrap="wrap">
              {analysis.whereYouLeftOff}
            </Text>
          </Box>

          {/* Split Pane: Next Tasks */}
          <Box flexDirection="row" gap={1}>
            <Box
              flexDirection="column"
              width="56%"
              borderStyle="round"
              borderColor="cyanBright"
              paddingX={1}
              overflow="hidden"
            >
              <Text bold color="cyan">
                // SIRADA NE YAPALIM? ({selectedIds.size} SEÇİLİ)
              </Text>
              {analysis.nextTasks.map((task, idx) => {
                const isCursor = idx === cursor;
                const checked = selectedIds.has(task.id);
                return (
                  <Box key={task.id} justifyContent="space-between">
                    <Text
                      color={isCursor ? 'cyanBright' : checked ? 'whiteBright' : 'gray'}
                      bold={isCursor}
                      wrap="truncate-end"
                    >
                      {isCursor ? '⚡ ' : '  '}
                      <Text color={checked ? 'greenBright' : 'gray'}>
                        [{checked ? '✓' : ' '}]
                      </Text>{' '}
                      {task.title}
                    </Text>
                    <Box flexShrink={0}>
                      <Text color={PRIORITY_COLORS[task.priority]} bold>
                        {' '}[{task.priority.toUpperCase()}]
                      </Text>
                    </Box>
                  </Box>
                );
              })}
            </Box>

            <Box
              flexDirection="column"
              width="44%"
              borderStyle="round"
              borderColor="magentaBright"
              paddingX={1}
              gap={1}
              overflow="hidden"
            >
              <Text bold color="magentaBright">
                // ADIM TELEMETRİSİ
              </Text>
              {activeTask && (
                <Box flexDirection="column" gap={1}>
                  <Text bold color="whiteBright" wrap="wrap">
                    ◈ {activeTask.title}
                  </Text>
                  <Text color={PRIORITY_COLORS[activeTask.priority]}>
                    Tür :: {RESUME_CATEGORY_LABELS[activeTask.category]} • Öncelik ::{' '}
                    {activeTask.priority.toUpperCase()}
                  </Text>
                  <Text color="white" wrap="wrap">
                    {activeTask.reason}
                  </Text>
                </Box>
              )}
              <Box flexDirection="column" marginTop={1}>
                <Text bold color="greenBright">
                  ▸ Mevcut Kazanımlar
                </Text>
                {analysis.completedHighlights.slice(0, 3).map((h, i) => (
                  <Text key={i} color="gray" wrap="truncate-end">
                    ✓ {h}
                  </Text>
                ))}
              </Box>
            </Box>
          </Box>

          {/* Optional Extra Custom Goal */}
          {editingGoal ? (
            <Box borderStyle="double" borderColor="magentaBright" paddingX={1} flexDirection="column">
              <Text bold color="magentaBright">
                💬 EKSTRA HEDEFİN // (Enter: Onayla • Esc: İptal)
              </Text>
              <Box>
                <Text color="cyanBright" bold>
                  ⚡▸{' '}
                </Text>
                <TextInput
                  value={customGoal}
                  onChange={setCustomGoal}
                  onSubmit={() => setEditingGoal(false)}
                  focus={editingGoal}
                  placeholder="Örn: Admin paneline CSV indirme ve arama filtresi eklemek istiyorum..."
                />
              </Box>
            </Box>
          ) : (
            customGoal.trim().length > 0 && (
              <Box borderStyle="single" borderColor="magentaBright" paddingX={1}>
                <Text color="magentaBright" bold>
                  ⚡ EK HEDEFİN ::{' '}
                </Text>
                <Text color="whiteBright">{customGoal}</Text>
              </Box>
            )
          )}

          <CyberHudBar
            items={[
              { keys: '↑/↓', label: 'Gezin', accent: 'cyanBright' },
              { keys: 'Space', label: 'Seç', accent: 'greenBright' },
              { keys: 'E', label: 'Ekstra Hedef Yaz', accent: 'magentaBright' },
              { keys: 'L', label: `Dil: ${outputLang === 'en' ? 'EN+TR' : 'TR'}`, accent: 'yellowBright' },
              { keys: 'Enter', label: 'Devam Promptu Üret', accent: 'greenBright' },
              { keys: 'Q', label: 'Çıkış', accent: 'redBright' },
            ]}
          />
        </Box>
      )}

      {step === 'generating' && (
        <LoadingView
          title="Kaldığın yerden devam etmen için bağlam-zenginleştirilmiş prompt üretiliyor..."
          stages={[
            'Son git geçmişi, klasör haritası ve TODO notları birleştiriliyor',
            'Seçtiğin görevler ve ek hedefin devam planına işleniyor',
            'RESUME_PROMPT.md ve Türkçe özet hazırlanıyor',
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
          saveFilename="RESUME_PROMPT.md"
          includeSidecarFiles={false}
        />
      )}

      {step === 'error' && (
        <Box borderStyle="double" borderColor="redBright" padding={1} flexDirection="column">
          <Text bold color="redBright">
            ❌ Proje devam analizi sırasında hata oluştu
          </Text>
          <Text>{errorMsg}</Text>
        </Box>
      )}
    </Box>
  );
};
