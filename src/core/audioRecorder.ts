import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getConfigDir } from './config.js';

export interface ActiveRecording {
  wavPath: string;
  stop: () => Promise<string>;
  cancel: () => void;
}

function getTempWavPath(): string {
  const tmpDir = path.join(getConfigDir(), 'tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  return path.join(tmpDir, `voice-${Date.now()}.wav`);
}

function commandExists(cmd: string): boolean {
  const check = process.platform === 'win32' ? 'where' : 'which';
  const res = spawnSync(check, [cmd], { stdio: 'ignore' });
  return res.status === 0;
}

function buildWindowsRecorderScript(wavPath: string): string {
  const escapedPath = wavPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public class PfWinAudio {
    [DllImport("winmm.dll", EntryPoint = "mciSendStringW", CharSet = CharSet.Unicode)]
    public static extern int mciSendString(string lpstrCommand, StringBuilder lpstrReturnString, int uReturnLength, IntPtr hwndCallback);
}
"@

function Invoke-Mci([string]$cmd) {
    $sb = New-Object System.Text.StringBuilder 256
    $code = [PfWinAudio]::mciSendString($cmd, $sb, $sb.Capacity, [IntPtr]::Zero)
    if ($code -ne 0) {
        throw "Windows ses kaydi hatasi (MCI kodu: $code) komut: $cmd"
    }
}

try {
    Invoke-Mci 'open new Type waveaudio Alias pfrec'
    Invoke-Mci 'set pfrec time format ms bitspersample 16 channels 1 samplespersec 16000 bytespersec 32000 alignment 2'
    Invoke-Mci 'record pfrec'
    [Console]::Out.WriteLine('RECORDING_STARTED')
    [Console]::Out.Flush()

    # Wait until parent process writes a line to stdin
    [void][Console]::In.ReadLine()

    Invoke-Mci 'stop pfrec'
    Invoke-Mci 'save pfrec "${escapedPath}"'
    Invoke-Mci 'close pfrec'
    [Console]::Out.WriteLine('RECORDING_SAVED')
    [Console]::Out.Flush()
} catch {
    try { [PfWinAudio]::mciSendString('close pfrec', $null, 0, [IntPtr]::Zero) | Out-Null } catch {}
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
`;
}

/**
 * Starts a push-to-talk microphone recording into a 16kHz 16-bit mono WAV file.
 * - Windows: uses built-in winmm.dll via PowerShell (zero external dependencies)
 * - macOS/Linux: uses sox (`rec`) or `ffmpeg`
 */
export async function startRecording(): Promise<ActiveRecording> {
  const wavPath = getTempWavPath();

  if (process.platform === 'win32') {
    return startWindowsRecording(wavPath);
  }

  return startUnixRecording(wavPath);
}

function startWindowsRecording(wavPath: string): Promise<ActiveRecording> {
  return new Promise((resolve, reject) => {
    const script = buildWindowsRecorderScript(wavPath);
    const encoded = Buffer.from(script, 'utf16le').toString('base64');

    const child: ChildProcess = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );

    let stderrBuf = '';
    let started = false;
    let savedResolve: ((p: string) => void) | null = null;
    let savedReject: ((err: Error) => void) | null = null;

    child.stderr?.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf-8');
    });

    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      if (!started && text.includes('RECORDING_STARTED')) {
        started = true;
        resolve({
          wavPath,
          stop: () =>
            new Promise<string>((res, rej) => {
              savedResolve = res;
              savedReject = rej;
              try {
                child.stdin?.write('\n');
                child.stdin?.end();
              } catch (err) {
                rej(err instanceof Error ? err : new Error(String(err)));
              }
            }),
          cancel: () => {
            try {
              child.kill();
            } catch {
              // ignore
            }
            cleanupTempFile(wavPath);
          },
        });
      }
      if (text.includes('RECORDING_SAVED') && savedResolve) {
        const done = savedResolve;
        savedResolve = null;
        done(wavPath);
      }
    });

    child.on('error', (err) => {
      if (!started) reject(err);
      else if (savedReject) savedReject(err);
    });

    child.on('close', (code) => {
      if (!started) {
        reject(
          new Error(
            stderrBuf.trim() ||
              `Mikrofon kaydı başlatılamadı (çıkış kodu ${code}). Bilgisayarınızda aktif bir mikrofon olduğundan emin olun.`
          )
        );
      } else if (savedResolve && fs.existsSync(wavPath) && fs.statSync(wavPath).size > 44) {
        const done = savedResolve;
        savedResolve = null;
        done(wavPath);
      } else if (savedReject) {
        const fail = savedReject;
        savedReject = null;
        fail(
          new Error(
            stderrBuf.trim() || 'Ses dosyası kaydedilemedi. Mikrofon erişim iznini kontrol edin.'
          )
        );
      }
    });
  });
}

function startUnixRecording(wavPath: string): Promise<ActiveRecording> {
  return new Promise((resolve, reject) => {
    let cmd: string;
    let args: string[];

    if (commandExists('rec')) {
      cmd = 'rec';
      args = ['-q', '-r', '16000', '-c', '1', '-b', '16', wavPath];
    } else if (commandExists('ffmpeg')) {
      cmd = 'ffmpeg';
      const inputFormat = process.platform === 'darwin' ? 'avfoundation' : 'alsa';
      const inputDevice = process.platform === 'darwin' ? ':0' : 'default';
      args = [
        '-y',
        '-f',
        inputFormat,
        '-i',
        inputDevice,
        '-ar',
        '16000',
        '-ac',
        '1',
        '-sample_fmt',
        's16',
        wavPath,
      ];
    } else {
      reject(
        new Error(
          'Mikrofon kaydı için macOS/Linux üzerinde `sox` (brew install sox) veya `ffmpeg` kurulu olmalıdır.'
        )
      );
      return;
    }

    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderrBuf = '';

    child.stderr?.on('data', (d: Buffer) => {
      stderrBuf += d.toString('utf-8');
    });

    child.on('error', (err) => reject(err));

    // Give the recorder 150ms to bind to audio device
    setTimeout(() => {
      if (child.exitCode !== null) {
        reject(new Error(stderrBuf.trim() || 'Mikrofon kaydı başlatılamadı.'));
        return;
      }
      resolve({
        wavPath,
        stop: () =>
          new Promise<string>((res, rej) => {
            child.once('close', () => {
              if (fs.existsSync(wavPath) && fs.statSync(wavPath).size > 44) {
                res(wavPath);
              } else {
                rej(new Error('Ses kaydı boş veya kaydedilemedi.'));
              }
            });
            child.kill('SIGINT');
          }),
        cancel: () => {
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
          cleanupTempFile(wavPath);
        },
      });
    }, 150);
  });
}

export function cleanupTempFile(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // best-effort cleanup
  }
}
