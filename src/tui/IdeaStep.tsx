import React, { useEffect, useRef, useState } from 'react';
import { Box, Text, useInput } from 'ink';
import {
  cleanupTempFile,
  startRecording,
  type ActiveRecording,
} from '../core/audioRecorder.js';
import { transcribeAudioFile } from '../core/whisper.js';
import { CyberHudBar, SectionBanner } from './CyberTheme.js';
import { TextInput } from './TextInput.js';

const EXAMPLE_IDEAS = [
  'Kuaförler için online randevu, takvim ve e-posta hatırlatma uygulaması',
  'Öğrenciler için PDF notlarından soru ve özet çıkaran yapay zeka çalışma platformu',
  'Küçük işletmeler için stok, fatura ve online ödeme destekli SaaS yönetim paneli',
];

const WAVE_FRAMES = [
  '▂▄▆█▆▄▂ ▄▆█▆▄ ▂▄▆█',
  '▄▆█▆▄▂▄ ▆█▆▄▂ ▄▆█▆',
  '▆█▆▄▂▄▆ █▆▄▂▄ ▆█▆▄',
  '█▆▄▂▄▆█ ▆▄▂▄▆ █▆▄▂',
];

type VoiceState = 'idle' | 'starting' | 'recording' | 'transcribing';

interface IdeaStepProps {
  initialIdea?: string;
  onSubmit: (idea: string) => void;
}

export const IdeaStep: React.FC<IdeaStepProps> = ({ initialIdea = '', onSubmit }) => {
  const [idea, setIdea] = useState(initialIdea);
  const [error, setError] = useState<string | null>(null);
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [voiceHint, setVoiceHint] = useState<string | null>(null);
  const [waveTick, setWaveTick] = useState(0);
  const [recSec, setRecSec] = useState(0);
  const recordingRef = useRef<ActiveRecording | null>(null);

  useEffect(() => {
    if (voiceState !== 'recording') {
      setRecSec(0);
      return;
    }
    const waveTimer = setInterval(() => setWaveTick((t) => (t + 1) % WAVE_FRAMES.length), 130);
    const secTimer = setInterval(() => setRecSec((s) => s + 1), 1000);
    return () => {
      clearInterval(waveTimer);
      clearInterval(secTimer);
    };
  }, [voiceState]);

  const beginVoiceCapture = async () => {
    setError(null);
    setVoiceHint(null);
    setVoiceState('starting');
    try {
      const rec = await startRecording();
      recordingRef.current = rec;
      setVoiceState('recording');
    } catch (err) {
      setVoiceState('idle');
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const finishVoiceCapture = async () => {
    const rec = recordingRef.current;
    if (!rec) return;
    recordingRef.current = null;
    setVoiceState('transcribing');
    setVoiceHint('Whisper Small modeli hazırlanıyor / ses çözülüyor (çevrimdışı)...');
    let wavPath = rec.wavPath;
    try {
      wavPath = await rec.stop();
      const text = await transcribeAudioFile(wavPath, {
        language: 'turkish',
        onProgress: (ev) => {
          if (ev.status === 'progress' && typeof ev.progress === 'number') {
            setVoiceHint(
              `Whisper Small indiriliyor (${ev.file ?? 'model'}): %${Math.round(ev.progress)}`
            );
          }
        },
      });
      if (text) {
        setIdea(text);
        setVoiceHint('⚡ Ses çözüldü! İstersen düzenleyip Enter ile nöral analizi başlat.');
      } else {
        setError('Konuşma algılanamadı. Lütfen tekrar deneyin.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      cleanupTempFile(wavPath);
      setVoiceState('idle');
    }
  };

  useInput((input, key) => {
    if (voiceState === 'recording') {
      if (key.return) {
        void finishVoiceCapture();
        return;
      }
      if (key.escape) {
        recordingRef.current?.cancel();
        recordingRef.current = null;
        setVoiceState('idle');
        setVoiceHint('Ses kaydı iptal edildi.');
        return;
      }
      return;
    }

    if (voiceState !== 'idle') return;

    if ((key.ctrl && input.toLowerCase() === 'r') || (idea.length === 0 && input.toLowerCase() === 'v')) {
      void beginVoiceCapture();
      return;
    }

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
    if (voiceState !== 'idle') return;
    const trimmed = val.trim();
    if (trimmed.length < 5) {
      setError('Lütfen en az 5 karakterlik bir uygulama fikri yazın (veya [V] ile konuşun).');
      return;
    }
    setError(null);
    onSubmit(trimmed);
  };

  return (
    <Box flexDirection="column" gap={1}>
      <SectionBanner
        code="01"
        title="UYGULAMA FİKRİNİ GİR (METİN VEYA SES)"
        rightText="INPUT::READY"
      />

      {voiceState === 'recording' ? (
        <Box borderStyle="double" borderColor="redBright" paddingX={2} paddingY={1} flexDirection="column">
          <Box justifyContent="space-between">
            <Text bold color="redBright">
              🔴 REC ● 00:{String(recSec).padStart(2, '0')} — SİNYAL ALINIYOR...
            </Text>
            <Text color="magentaBright" bold>
              {WAVE_FRAMES[waveTick]}
            </Text>
          </Box>
          <Text color="gray">Konuşmayı bitirip çözmek için [Enter] • İptal için [Esc]</Text>
        </Box>
      ) : voiceState === 'starting' || voiceState === 'transcribing' ? (
        <Box borderStyle="round" borderColor="yellowBright" paddingX={2} paddingY={1}>
          <Text color="yellowBright" bold>
            ⚡ {voiceHint ?? 'Mikrofon kanalı açılıyor...'}
          </Text>
        </Box>
      ) : (
        <Box borderStyle="round" borderColor="magentaBright" paddingX={1} paddingY={1}>
          <Text color="cyanBright" bold>
            ⚡▸{' '}
          </Text>
          <TextInput
            value={idea}
            onChange={(v) => {
              setIdea(v);
              if (error) setError(null);
            }}
            onSubmit={handleSubmit}
            focus={voiceState === 'idle'}
            placeholder="Örn: Berberler için randevu uygulaması... (Ses için V veya Ctrl+R)"
          />
        </Box>
      )}

      {voiceHint && voiceState === 'idle' && <Text color="greenBright">{voiceHint}</Text>}
      {error && <Text color="redBright">⚠ {error}</Text>}

      <Box
        flexDirection="column"
        borderStyle="single"
        borderColor="gray"
        paddingX={1}
      >
        <Text bold color="cyan">
          // HIZLI SİMÜLASYON ÖRNEKLERİ (kutu boşken 1, 2 veya 3&apos;e bas)
        </Text>
        {EXAMPLE_IDEAS.map((ex, idx) => (
          <Text key={idx} color="gray">
            {'  '}
            <Text color="yellowBright" bold>
              [0{idx + 1}]
            </Text>{' '}
            <Text color="white">{ex}</Text>
          </Text>
        ))}
      </Box>

      <CyberHudBar
        items={[
          { keys: 'Enter', label: 'Analiz Başlat', accent: 'greenBright' },
          { keys: 'V / Ctrl+R', label: 'Çevrimdışı Ses', accent: 'magentaBright' },
          { keys: '1-3', label: 'Örnek Seç', accent: 'yellowBright' },
          { keys: 'Ctrl+C', label: 'Çıkış', accent: 'redBright' },
        ]}
      />
    </Box>
  );
};
