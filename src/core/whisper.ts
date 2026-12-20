import fs from 'node:fs';
import path from 'node:path';
import { getConfigDir } from './config.js';

export const WHISPER_MODEL_ID = 'onnx-community/whisper-small';

export function getWhisperModelsDir(): string {
  return path.join(getConfigDir(), 'models');
}

/**
 * Decodes a local WAV file into a 16kHz mono Float32Array as required by Whisper.
 */
export async function decodeWavToFloat32(wavPath: string): Promise<Float32Array> {
  const buffer = fs.readFileSync(wavPath);
  const wavefileMod = (await import('wavefile')) as unknown as {
    WaveFile?: new (buf: Uint8Array) => {
      toBitDepth: (depth: string) => void;
      toSampleRate: (rate: number) => void;
      getSamples: (interleaved?: boolean, OutputObject?: typeof Float32Array) => Float32Array | Float32Array[];
    };
    default?: {
      WaveFile: new (buf: Uint8Array) => {
        toBitDepth: (depth: string) => void;
        toSampleRate: (rate: number) => void;
        getSamples: (interleaved?: boolean, OutputObject?: typeof Float32Array) => Float32Array | Float32Array[];
      };
    };
  };

  const WaveFileCtor = wavefileMod.WaveFile ?? wavefileMod.default?.WaveFile;
  if (!WaveFileCtor) {
    throw new Error('wavefile modülü yüklenemedi.');
  }

  const wav = new WaveFileCtor(new Uint8Array(buffer));
  wav.toBitDepth('32f');
  wav.toSampleRate(16000);
  const samples = wav.getSamples(false, Float32Array);

  if (Array.isArray(samples)) {
    const channelCount = samples.length;
    if (channelCount === 0) return new Float32Array(0);
    if (channelCount === 1) return samples[0];

    const length = samples[0].length;
    const mono = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      let sum = 0;
      for (let c = 0; c < channelCount; c++) {
        sum += samples[c][i];
      }
      mono[i] = sum / channelCount;
    }
    return mono;
  }

  return samples;
}

export interface WhisperProgressEvent {
  status?: string;
  file?: string;
  progress?: number;
}

type AsrPipelineFn = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text: string } | Array<{ text: string }>>;

let cachedPipeline: AsrPipelineFn | null = null;

/**
 * Loads (and caches on disk under ~/.promptforge/models) the offline Whisper Small ONNX model.
 * Uses dynamic import so standard CLI commands remain instant when voice isn't used.
 */
export async function loadWhisperPipeline(
  onProgress?: (event: WhisperProgressEvent) => void
): Promise<AsrPipelineFn> {
  if (cachedPipeline) return cachedPipeline;

  const transformers = await import('@huggingface/transformers');
  const modelsDir = getWhisperModelsDir();
  fs.mkdirSync(modelsDir, { recursive: true });
  transformers.env.cacheDir = modelsDir;
  transformers.env.allowLocalModels = true;

  const asr = await transformers.pipeline(
    'automatic-speech-recognition',
    WHISPER_MODEL_ID,
    {
      dtype: {
        encoder_model: 'fp32',
        decoder_model_merged: 'q8',
      },
      device: 'cpu',
      progress_callback: onProgress
        ? (info: WhisperProgressEvent) => onProgress(info)
        : undefined,
    }
  );

  cachedPipeline = asr as unknown as AsrPipelineFn;
  return cachedPipeline;
}

export interface TranscribeOptions {
  language?: string; // e.g. 'turkish', 'english', or undefined for auto-detect
  onProgress?: (event: WhisperProgressEvent) => void;
}

/**
 * Transcribes a local WAV recording 100% offline using Whisper Small.
 */
export async function transcribeAudioFile(
  wavPath: string,
  options: TranscribeOptions = {}
): Promise<string> {
  const audioData = await decodeWavToFloat32(wavPath);
  if (audioData.length < 1600) {
    throw new Error('Ses kaydı çok kısa (en az 0.5 saniye konuşun).');
  }

  const transcriber = await loadWhisperPipeline(options.onProgress);
  const output = await transcriber(audioData, {
    task: 'transcribe',
    ...(options.language && options.language !== 'auto'
      ? { language: options.language }
      : { language: 'turkish' }),
    chunk_length_s: 30,
    stride_length_s: 5,
    return_timestamps: false,
  });

  const text = Array.isArray(output) ? output[0]?.text ?? '' : output.text ?? '';
  return text.trim();
}
