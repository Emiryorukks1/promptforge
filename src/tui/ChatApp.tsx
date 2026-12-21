import React, { useMemo, useRef, useState } from 'react';
import { Box, Text, useApp, useInput, useStdout } from 'ink';
import {
  cleanupTempFile,
  startRecording,
  type ActiveRecording,
} from '../core/audioRecorder.js';
import {
  buildIdeaSummaryFromChat,
  formatSmartReposForChat,
  parseSlashCommand,
  sendChatTurn,
  SLASH_COMMAND_LIST,
  smartSearchAndExplainRepos,
  type ChatMessage,
} from '../core/chat.js';
import type { PromptForgeConfig } from '../core/config.js';
import { analyzeIdea, generatePromptOutput } from '../core/llm.js';
import {
  formatNumberCompact,
  formatRelativeTime,
  verifyPackageOrRepo,
} from '../core/registry.js';
import { scanProject } from '../core/scanner.js';
import type {
  AnalysisResult,
  GeneratedOutput,
  OutputLang,
  OutputMode,
  ProviderType,
  Suggestion,
  TargetTool,
} from '../core/schema.js';
import { transcribeAudioFile } from '../core/whisper.js';
import { CommandGuidePanel, CyberHudBar, SectionBanner, type StageCommandHint } from './CyberTheme.js';
import { Header } from './Header.js';
import { LoadingView } from './LoadingView.js';
import { OptionsStep } from './OptionsStep.js';
import { QuestionsStep } from './QuestionsStep.js';
import { ResultStep } from './ResultStep.js';
import { ResumeApp } from './ResumeApp.js';
import { SelectionStep } from './SelectionStep.js';
import { TextInput } from './TextInput.js';

interface ChatAppProps {
  provider: ProviderType;
  config: PromptForgeConfig;
  cwd: string;
  skipVerify?: boolean;
}

type ViewMode =
  | 'chat'
  | 'analyzing'
  | 'questions'
  | 'selection'
  | 'options'
  | 'generating'
  | 'result'
  | 'resume';

const CHAT_VIEW_LINES = 14;

function wrapToWidth(text: string, maxWidth: number): string[] {
  const safeWidth = Math.max(32, maxWidth);
  const out: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    if (rawLine.length <= safeWidth) {
      out.push(rawLine);
      continue;
    }
    let rem = rawLine;
    while (rem.length > safeWidth) {
      let cut = rem.lastIndexOf(' ', safeWidth);
      if (cut <= Math.floor(safeWidth * 0.4)) cut = safeWidth;
      out.push(rem.slice(0, cut).trimEnd());
      rem = rem.slice(cut).trimStart();
    }
    if (rem.length > 0) out.push(rem);
  }
  return out;
}

interface RenderLine {
  text: string;
  color?: string;
  bold?: boolean;
}

export const ChatApp: React.FC<ChatAppProps> = ({
  provider,
  config,
  cwd,
  skipVerify = false,
}) => {
  const { exit } = useApp();
  const { stdout } = useStdout();

  const [view, setView] = useState<ViewMode>('chat');
  const [showSidebar, setShowSidebar] = useState(true);
  const [showStageGuide, setShowStageGuide] = useState(false);

  useInput(
    (input, key) => {
      if (key.ctrl && input.toLowerCase() === 'k') {
        setShowStageGuide((g) => !g);
      }
    },
    { isActive: view !== 'chat' && view !== 'resume' }
  );

  const subStageHints: Record<Exclude<ViewMode, 'chat' | 'resume'>, { name: string; hints: StageCommandHint[] }> = {
    analyzing: { name: 'ANALİZ', hints: [{ keys: 'Ctrl+C', desc: 'İptal et' }] },
    questions: {
      name: 'NETLEŞTİRME',
      hints: [
        { keys: '↑ / ↓', desc: 'Seçenek değiştir' },
        { keys: 'Enter', desc: 'Onayla ve sonraki soruya geç' },
        { keys: 'Esc', desc: 'Sohbete geri dön' },
      ],
    },
    selection: {
      name: 'STACK & REPO',
      hints: [
        { keys: '↑ / ↓', desc: 'Teknoloji ve GitHub repolarında gezin' },
        { keys: 'Space', desc: 'Seç / Kaldır' },
        { keys: 'R', desc: 'Önerilenlere sıfırla' },
        { keys: 'Enter / Esc', desc: 'Devam et / Sohbete dön' },
      ],
    },
    options: {
      name: 'ÇIKTI FORMATI',
      hints: [
        { keys: '↑ / ↓', desc: 'Satır değiştir' },
        { keys: '←/→ / Space', desc: 'Mod / Dil / Hedef YZ seç' },
        { keys: 'Enter / Esc', desc: 'Prompt üret / Geri dön' },
      ],
    },
    generating: { name: 'ÜRETİM', hints: [{ keys: 'Ctrl+C', desc: 'İptal et' }] },
    result: {
      name: 'SONUÇ & SOHBET',
      hints: [
        { keys: '1-4 / ← →', desc: 'Aşamalar arası geç' },
        { keys: 'G', desc: "Bu prompt'a özel GitHub repoları öner & göm" },
        { keys: 'R', desc: 'Sohbetle revize et' },
        { keys: 'S / C / I', desc: 'Kaydet / Kopyala / Kurulum kodu' },
        { keys: 'Q / Esc', desc: 'Çıkış' },
      ],
    },
  };
  const [inputValue, setInputValue] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [scrollOffset, setScrollOffset] = useState(0); // lines scrolled UP from bottom
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Hoş geldin! Ben PromptForge AI Mimarın.\nAklındaki proje fikrini benimle istediğin kadar tartışabilir, soru sorabilir veya sağdaki komutlarla canlı GitHub repoları arayabilirsin.\nFikrin netleştiğinde `/stack` yazıp doğrulanmış teknolojileri seç veya `/prompt` ile hemen Çoklu-YZ prompt paketini üret!',
    },
  ]);

  // Voice push-to-talk inside chat
  const [recording, setRecording] = useState(false);
  const recordingRef = useRef<ActiveRecording | null>(null);

  // Handoff state for /ileri, /stack, and /prompt
  const [compiledIdea, setCompiledIdea] = useState('');
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [selectedSuggestions, setSelectedSuggestions] = useState<Suggestion[]>([]);
  const [output, setOutput] = useState<GeneratedOutput | null>(null);

  const appendMessage = (role: ChatMessage['role'], content: string) => {
    setMessages((prev) => [
      ...prev,
      { id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, role, content },
    ]);
    setScrollOffset(0);
  };

  const totalCols = stdout?.columns ?? 110;
  const chatWidth = showSidebar
    ? Math.max(38, Math.floor(totalCols * 0.64) - 6)
    : Math.max(46, totalCols - 8);

  const renderedLines = useMemo<RenderLine[]>(() => {
    const lines: RenderLine[] = [];
    for (const msg of messages) {
      if (msg.role === 'user') {
        lines.push({ text: '⚡ SEN:', color: 'cyanBright', bold: true });
        for (const l of wrapToWidth(msg.content, chatWidth - 2)) {
          lines.push({ text: `  ${l}`, color: 'whiteBright' });
        }
      } else if (msg.role === 'assistant') {
        // Strip raw **bold** markers so terminal output stays crisp and users never copy **/prompt**
        const cleanContent = msg.content.replace(/\*\*([^*]+)\*\*/g, '$1');
        lines.push({ text: '◈ PROMPTFORGE AI:', color: 'greenBright', bold: true });
        for (const l of wrapToWidth(cleanContent, chatWidth - 2)) {
          lines.push({ text: `  ${l}`, color: 'white' });
        }
      } else {
        lines.push({ text: '⚙ ARAÇ // SİSTEM:', color: 'magentaBright', bold: true });
        for (const l of wrapToWidth(msg.content, chatWidth - 2)) {
          lines.push({ text: `  ${l}`, color: 'yellowBright' });
        }
      }
      lines.push({ text: '' });
    }
    return lines;
  }, [messages, chatWidth]);

  const maxScrollUp = Math.max(0, renderedLines.length - CHAT_VIEW_LINES);
  const clampedOffset = Math.min(scrollOffset, maxScrollUp);
  const endIdx = renderedLines.length - clampedOffset;
  const startIdx = Math.max(0, endIdx - CHAT_VIEW_LINES);
  const visibleLines = renderedLines.slice(startIdx, endIdx);

  // Slash command live suggestions when typing "/"
  const matchingSlash = useMemo(() => {
    const t = inputValue.trim().toLowerCase();
    if (!t.startsWith('/')) return [];
    const token = t.split(/\s+/)[0];
    return SLASH_COMMAND_LIST.filter((c) => c.cmd.startsWith(token)).slice(0, 5);
  }, [inputValue]);

  // Cancellation token ref so pressing [Esc] during analyzing/generating cleanly ignores stale results
  const opTokenRef = useRef(0);

  const cancelActiveOp = () => {
    opTokenRef.current += 1;
    setView('chat');
    appendMessage('system', 'İşlem iptal edildi. Sohbete devam edebilir veya tekrar deneyebilirsin.');
  };

  const startNextStageFlow = async (target: 'questions' | 'selection' | 'options') => {
    const ideaSpec = buildIdeaSummaryFromChat(messages);
    if (!ideaSpec) {
      appendMessage(
        'system',
        'Önce sohbette yapmak istediğin proje fikrinden biraz bahset, sonra /ileri, /stack veya /prompt yaz.'
      );
      return;
    }

    const token = ++opTokenRef.current;
    setCompiledIdea(ideaSpec);
    setView('analyzing');
    try {
      const res = await analyzeIdea(ideaSpec, {
        provider,
        config,
        skipRegistryVerify: skipVerify,
      });
      if (opTokenRef.current !== token) return;
      setAnalysis(res);
      if (target === 'options') {
        const rec = res.suggestions.filter((s) => s.recommended);
        setSelectedSuggestions(rec.length > 0 ? rec : res.suggestions.slice(0, 6));
        setView('options');
      } else if (target === 'questions' && res.questions.length > 0) {
        setView('questions');
      } else {
        setView('selection');
      }
    } catch (err) {
      if (opTokenRef.current !== token) return;
      setView('chat');
      appendMessage(
        'system',
        `❌ Analiz hatası: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleGenerate = async (opts: {
    outputMode: OutputMode;
    targetTool: TargetTool;
    outputLang: OutputLang;
  }) => {
    if (!analysis) return;
    const token = ++opTokenRef.current;
    setView('generating');
    try {
      const generated = await generatePromptOutput(
        {
          idea: compiledIdea,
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
      if (opTokenRef.current !== token) return;
      setOutput(generated);
      setView('result');
    } catch (err) {
      if (opTokenRef.current !== token) return;
      setView('chat');
      appendMessage(
        'system',
        `❌ Prompt üretim hatası: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleSubmit = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || busy) return;
    setInputValue('');

    const slash = parseSlashCommand(trimmed);
    if (slash) {
      switch (slash.name) {
        case 'exit':
          exit();
          return;

        case 'clear':
          setMessages([
            {
              id: 'cleared',
              role: 'assistant',
              content: 'Sohbet temizlendi! Yeni bir fikir veya soru ile başlayabilirsin.',
            },
          ]);
          setScrollOffset(0);
          return;

        case 'help':
          appendMessage(
            'system',
            [
              'TÜM SOHBET KOMUTLARI:',
              ...SLASH_COMMAND_LIST.map((c) => `• ${c.usage.padEnd(20)} → ${c.desc}`),
              '',
              'TERMİNAL KOMUTLARI (PowerShell):',
              '• pf                  → Bu sınırsız sohbet ekranını açar',
              '• pf wizard           → Hızlı 4 adımlı sihirbaz',
              '• pf resume           → Mevcut projeyi analiz edip kaldığın yerden devam et',
              '• pf --voice          → Çevrimdışı Whisper Small sesli komut',
              '• pf hotkey start     → Her yerden Ctrl+Alt+P kısayolunu aç',
              '• pf config           → Gemini API / Ollama / GitHub Token ayarları',
              '• pf commands         → Tüm komut rehberini terminalde listele',
            ].join('\n')
          );
          return;

        case 'questions':
          await startNextStageFlow('questions');
          return;

        case 'stack':
          await startNextStageFlow('selection');
          return;

        case 'prompt':
          await startNextStageFlow('options');
          return;

        case 'resume':
          setView('resume');
          return;

        case 'repos': {
          const q = slash.query || buildIdeaSummaryFromChat(messages).slice(0, 80);
          if (!q) {
            appendMessage('system', 'Kullanım: `/repos veri analizi` veya `/repos kuaför randevu`');
            return;
          }
          setBusy(`"${q}" için GitHub repoları aranıyor ve Türkçe özetleniyor...`);
          try {
            const smart = await smartSearchAndExplainRepos(q, {
              provider,
              config,
              limit: 4,
            });
            // Append as assistant message so user can directly reply "1 numarayı kullanalım"
            appendMessage('assistant', formatSmartReposForChat(smart));
          } finally {
            setBusy(null);
          }
          return;
        }

        case 'verify': {
          if (!slash.target) {
            appendMessage('system', 'Kullanım: `/verify drizzle-orm` veya `/verify vercel/next.js`');
            return;
          }
          setBusy(`"${slash.target}" npm & GitHub üzerinden doğrulanıyor...`);
          try {
            const isRepo = slash.target.includes('/') && !slash.target.startsWith('@');
            const meta = await verifyPackageOrRepo(
              isRepo ? { repo: slash.target } : { npm: slash.target },
              { githubToken: config.githubToken, bypassCache: true }
            );
            appendMessage(
              'system',
              `Doğrulama (${slash.target}): ${meta.status.toUpperCase()}` +
                (meta.npmVersion ? ` | npm v${meta.npmVersion}` : '') +
                (meta.npmWeeklyDownloads ? ` (${formatNumberCompact(meta.npmWeeklyDownloads)}/hf)` : '') +
                (meta.githubStars !== undefined ? ` | ★ ${formatNumberCompact(meta.githubStars)}` : '') +
                (meta.githubLastPush ? ` | Güncelleme: ${formatRelativeTime(meta.githubLastPush)}` : '') +
                (meta.warning ? `\n⚠ ${meta.warning}` : '')
            );
          } finally {
            setBusy(null);
          }
          return;
        }

        case 'compare': {
          if (!slash.pkgA || !slash.pkgB) {
            appendMessage('system', 'Kullanım: `/compare prisma drizzle-orm`');
            return;
          }
          setBusy(`${slash.pkgA} vs ${slash.pkgB} karşılaştırılıyor...`);
          try {
            const [a, b] = await Promise.all([
              verifyPackageOrRepo({ npm: slash.pkgA }, { githubToken: config.githubToken }),
              verifyPackageOrRepo({ npm: slash.pkgB }, { githubToken: config.githubToken }),
            ]);
            appendMessage(
              'system',
              `Karşılaştırma:\n• ${slash.pkgA}: v${a.npmVersion ?? '-'} | ★ ${formatNumberCompact(
                a.githubStars
              )} | ${formatNumberCompact(a.npmWeeklyDownloads)}/hf | ${formatRelativeTime(a.githubLastPush)}\n• ${
                slash.pkgB
              }: v${b.npmVersion ?? '-'} | ★ ${formatNumberCompact(b.githubStars)} | ${formatNumberCompact(
                b.npmWeeklyDownloads
              )}/hf | ${formatRelativeTime(b.githubLastPush)}`
            );
          } finally {
            setBusy(null);
          }
          return;
        }

        case 'scan': {
          setBusy('Mevcut klasördeki package.json taranıyor...');
          try {
            const report = await scanProject(cwd, { githubToken: config.githubToken });
            const additions = report.recommendedAdditions
              .map((a) => `  + ${a.name} (${a.npm ?? ''}): ${a.reason}`)
              .join('\n');
            appendMessage(
              'system',
              `Proje Taraması (${report.projectName}): ${report.totalDeps} bağımlılık\nTespit: ${
                report.detectedStack.join(', ') || '-'
              }\nRiskli paket: ${report.flaggedPackages.length}${
                additions ? `\nÖnerilen eksikler:\n${additions}` : ''
              }`
            );
          } catch (err) {
            appendMessage(
              'system',
              `Tarama yapılamadı: ${err instanceof Error ? err.message : String(err)}`
            );
          } finally {
            setBusy(null);
          }
          return;
        }

        case 'unknown':
          appendMessage(
            'system',
            `Bilinmeyen komut: "${slash.raw}". Tüm komutları görmek için sağ panele bak veya \`/yardim\` yaz.`
          );
          return;
      }
    }

    // Normal conversational turn!
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setScrollOffset(0);
    setBusy('PromptForge AI düşünüyor...');

    try {
      const reply = await sendChatTurn(messages, trimmed, { provider, config });
      appendMessage('assistant', reply);
    } catch (err) {
      appendMessage(
        'system',
        `❌ AI yanıt hatası: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setBusy(null);
    }
  };

  const toggleVoiceRecord = async () => {
    if (recording) {
      const rec = recordingRef.current;
      recordingRef.current = null;
      setRecording(false);
      if (!rec) return;
      setBusy('Whisper Small ile ses çevrimdışı çözülüyor...');
      let wavPath = rec.wavPath;
      try {
        wavPath = await rec.stop();
        const text = await transcribeAudioFile(wavPath, { language: 'turkish' });
        if (text) {
          setInputValue(text);
        }
      } catch (err) {
        appendMessage(
          'system',
          `⚠ Ses hatası: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        cleanupTempFile(wavPath);
        setBusy(null);
      }
      return;
    }

    try {
      const rec = await startRecording();
      recordingRef.current = rec;
      setRecording(true);
    } catch (err) {
      appendMessage(
        'system',
        `⚠ Mikrofon başlatılamadı: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  useInput(
    (input, key) => {
      if (view !== 'chat') return;

      if (recording) {
        if (key.return) {
          void toggleVoiceRecord();
          return;
        }
        if (key.escape) {
          recordingRef.current?.cancel();
          recordingRef.current = null;
          setRecording(false);
        }
        return;
      }

      if (key.ctrl && input.toLowerCase() === 'k') {
        setShowSidebar((s) => !s);
        return;
      }

      if (key.ctrl && input.toLowerCase() === 'r') {
        void toggleVoiceRecord();
        return;
      }

      if (key.upArrow) {
        setScrollOffset((o) => Math.min(maxScrollUp, o + 2));
        return;
      }

      if (key.downArrow) {
        setScrollOffset((o) => Math.max(0, o - 2));
        return;
      }

      if (key.escape) {
        if (inputValue.length > 0) {
          setInputValue('');
        } else {
          exit();
        }
      }
    },
    { isActive: view === 'chat' }
  );

  if (view === 'resume') {
    return <ResumeApp cwd={cwd} provider={provider} config={config} />;
  }

  return (
    <Box flexDirection="column" padding={1} gap={1}>
      <Header
        phase={
          view === 'chat' || view === 'analyzing'
            ? 1
            : view === 'questions'
              ? 2
              : view === 'result'
                ? 4
                : 3
        }
        provider={provider}
        modeTag="MODE::CHAT"
      />
      {view !== 'chat' && showStageGuide && (
        <CommandGuidePanel
          stageName={subStageHints[view].name}
          stageHints={subStageHints[view].hints}
        />
      )}

      {view === 'chat' && (
        <Box flexDirection="column" gap={1}>
          <SectionBanner
            code="CHAT"
            title="SINIRSIZ MİMARİ SOHBET & KOMUT MERKEZİ"
            rightText={`${messages.filter((m) => m.role === 'user').length} MESAJ • Ctrl+K Rehber`}
          />

          <Box flexDirection="row" gap={1}>
            {/* Left Pane: Unlimited Scrollable Chat */}
            <Box
              flexDirection="column"
              width={showSidebar ? '68%' : '100%'}
              borderStyle="round"
              borderColor="cyanBright"
              paddingX={1}
              height={CHAT_VIEW_LINES + 2}
              overflow="hidden"
            >
              {visibleLines.map((line, idx) => (
                <Text
                  key={idx}
                  color={line.color}
                  bold={line.bold}
                  wrap="truncate-end"
                >
                  {line.text || ' '}
                </Text>
              ))}
            </Box>

            {/* Right Pane: Always-Visible Command Guide */}
            {showSidebar && (
              <Box
                flexDirection="column"
                width="32%"
                borderStyle="round"
                borderColor="magentaBright"
                paddingX={1}
                height={CHAT_VIEW_LINES + 2}
                overflow="hidden"
              >
                <Text bold color="magentaBright">
                  // KOMUT REHBERİ
                </Text>
                {SLASH_COMMAND_LIST.slice(0, 9).map((item) => (
                  <Text key={item.cmd} wrap="truncate-end">
                    <Text color="cyanBright" bold>
                      {item.cmd.padEnd(9)}
                    </Text>
                    <Text color="gray">{item.desc}</Text>
                  </Text>
                ))}
                <Text color="yellowBright" bold>
                  ── KISAYOLLAR ──
                </Text>
                <Text wrap="truncate-end">
                  <Text color="greenBright" bold>
                    Ctrl+R{'   '}
                  </Text>
                  <Text color="gray">Sesle konuş</Text>
                </Text>
                <Text wrap="truncate-end">
                  <Text color="yellowBright" bold>
                    Ctrl+K{'   '}
                  </Text>
                  <Text color="gray">Rehberi aç/kapa</Text>
                </Text>
                <Text wrap="truncate-end">
                  <Text color="cyan" bold>
                    ↑ / ↓{'    '}
                  </Text>
                  <Text color="gray">Sohbeti kaydır</Text>
                </Text>
              </Box>
            )}
          </Box>

          {/* Slash command live autocomplete strip */}
          {matchingSlash.length > 0 && (
            <Box gap={2} paddingX={1} flexWrap="wrap">
              {matchingSlash.map((m) => (
                <Text key={m.cmd}>
                  <Text color="cyanBright" bold>
                    {m.usage}
                  </Text>
                  <Text color="gray"> ({m.desc})</Text>
                </Text>
              ))}
            </Box>
          )}

          {/* Input / Recording / Busy Bar */}
          {recording ? (
            <Box borderStyle="double" borderColor="redBright" paddingX={1}>
              <Text color="redBright" bold>
                🔴 DİNLENİYOR... Konuşun ve bitirmek için [Enter] (İptal: [Esc])
              </Text>
            </Box>
          ) : busy ? (
            <Box borderStyle="round" borderColor="yellowBright" paddingX={1}>
              <Text color="yellowBright" bold>
                ⚡ {busy}
              </Text>
            </Box>
          ) : (
            <Box borderStyle="round" borderColor="magentaBright" paddingX={1}>
              <Text color="cyanBright" bold>
                ⚡▸{' '}
              </Text>
              <TextInput
                value={inputValue}
                onChange={setInputValue}
                onSubmit={(val) => void handleSubmit(val)}
                focus={view === 'chat' && !busy && !recording}
                placeholder="Fikrini yaz, soru sor, veya /stack · /prompt · /repos · /yardim yaz..."
              />
            </Box>
          )}

          <CyberHudBar
            items={[
              { keys: 'Enter', label: 'Gönder', accent: 'greenBright' },
              { keys: '/ileri', label: 'Sorulara Geç', accent: 'cyanBright' },
              { keys: '/stack', label: 'Teknoloji Seç', accent: 'blueBright' },
              { keys: '/prompt', label: 'Prompt Üret', accent: 'yellowBright' },
              { keys: 'Ctrl+R', label: 'Ses', accent: 'magentaBright' },
              { keys: 'Esc', label: 'Çıkış', accent: 'redBright' },
            ]}
          />
        </Box>
      )}

      {view === 'analyzing' && (
        <LoadingView
          title="Tüm sohbet geçmişin analiz ediliyor ve GitHub/npm taranıyor..."
          onCancel={cancelActiveOp}
          stages={[
            'Sohbetteki tüm kararlar ve gereksinimler birleştiriliyor',
            "GitHub Search API'den fikrine uygun açık kaynak repolar aranıyor",
            'npm & GitHub üzerinden paketler doğrulanıyor',
          ]}
        />
      )}

      {view === 'questions' && analysis && (
        <QuestionsStep
          projectTitle={analysis.projectTitle}
          summary={analysis.summary}
          questions={analysis.questions}
          onComplete={(ans) => {
            setAnswers(ans);
            setView('selection');
          }}
          onBack={() => setView('chat')}
        />
      )}

      {view === 'selection' && analysis && (
        <SelectionStep
          suggestions={analysis.suggestions}
          onComplete={(chosen) => {
            setSelectedSuggestions(chosen);
            setView('options');
          }}
          onBack={() => setView('chat')}
        />
      )}

      {view === 'options' && (
        <OptionsStep
          defaultMode={config.defaultOutputMode ?? 'multi-ai'}
          defaultTool={config.defaultTargetTool ?? 'antigravity'}
          defaultLang={config.defaultLang ?? 'en'}
          selectedCount={selectedSuggestions.length}
          onConfirm={(opts) => void handleGenerate(opts)}
          onBack={() => setView('selection')}
        />
      )}

      {view === 'generating' && (
        <LoadingView
          title="Sohbetin ve seçtiğin teknolojilere göre prompt paketi üretiliyor..."
          onCancel={cancelActiveOp}
          stages={[
            'Sohbet bağlamı ve onaylı stack birleştiriliyor',
            'Türkçe özet + Çoklu-YZ aşama promptları yazılıyor',
            '.env.example ve AGENTS.md hazırlanıyor',
          ]}
        />
      )}

      {view === 'result' && output && (
        <ResultStep
          output={output}
          cwd={cwd}
          provider={provider}
          config={config}
          onUpdateOutput={setOutput}
        />
      )}
    </Box>
  );
};
