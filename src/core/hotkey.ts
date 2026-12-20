import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getConfigDir } from './config.js';

export function getHotkeyPidPath(): string {
  return path.join(getConfigDir(), 'hotkey.pid');
}

export function getHotkeyScriptPath(): string {
  return path.join(getConfigDir(), 'hotkey-listener.ps1');
}

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function getHotkeyStatus(): { running: boolean; pid?: number } {
  const pidPath = getHotkeyPidPath();
  if (!fs.existsSync(pidPath)) return { running: false };

  const raw = fs.readFileSync(pidPath, 'utf-8').trim();
  const pid = Number(raw);
  if (!Number.isInteger(pid) || pid <= 0) {
    return { running: false };
  }

  if (isProcessAlive(pid)) {
    return { running: true, pid };
  }

  // Clean up stale PID file
  try {
    fs.unlinkSync(pidPath);
  } catch {
    // ignore
  }
  return { running: false };
}

export function buildWindowsHotkeyScript(nodeExe: string, cliEntry: string): string {
  const safeNode = nodeExe.replace(/'/g, "''");
  const safeCli = cliEntry.replace(/'/g, "''");

  return `# PromptForge Global Hotkey Listener (Ctrl+Alt+P)
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public class PfGlobalHotkey {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool UnregisterHotKey(IntPtr hWnd, int id);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT {
        public int x;
        public int y;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MSG {
        public IntPtr hwnd;
        public uint message;
        public IntPtr wParam;
        public IntPtr lParam;
        public uint time;
        public POINT pt;
    }
}
"@

$MOD_ALT = 0x0001
$MOD_CONTROL = 0x0002
$MOD_NOREPEAT = 0x4000
$VK_P = 0x50
$HOTKEY_ID = 0x5046

$ok = [PfGlobalHotkey]::RegisterHotKey([IntPtr]::Zero, $HOTKEY_ID, ($MOD_CONTROL -bor $MOD_ALT -bor $MOD_NOREPEAT), $VK_P)
if (-not $ok) {
    exit 2
}

try {
    $msg = New-Object PfGlobalHotkey+MSG
    while ([PfGlobalHotkey]::GetMessage([ref]$msg, [IntPtr]::Zero, 0, 0) -gt 0) {
        if ($msg.message -eq 0x0312) {
            $cmd = "& '${safeNode}' '${safeCli}' --voice"
            if (Get-Command wt.exe -ErrorAction SilentlyContinue) {
                Start-Process wt.exe -ArgumentList @("new-tab", "powershell.exe", "-NoProfile", "-NoExit", "-Command", $cmd)
            } else {
                Start-Process powershell.exe -ArgumentList @("-NoProfile", "-NoExit", "-Command", $cmd)
            }
        }
    }
} finally {
    [PfGlobalHotkey]::UnregisterHotKey([IntPtr]::Zero, $HOTKEY_ID) | Out-Null
}
`;
}

export function startGlobalHotkey(cliEntry: string): {
  started: boolean;
  pid?: number;
  message: string;
} {
  if (process.platform !== 'win32') {
    return {
      started: false,
      message:
        'Otomatik global kısayol dinleyicisi şu an Windows için destekleniyor. macOS/Linux üzerinde sistem kısayol ayarlarından `pf --voice` komutuna Ctrl+Alt+P atayabilirsiniz.',
    };
  }

  const current = getHotkeyStatus();
  if (current.running) {
    return {
      started: true,
      pid: current.pid,
      message: `Global kısayol (Ctrl+Alt+P) zaten çalışıyor (PID: ${current.pid}).`,
    };
  }

  fs.mkdirSync(getConfigDir(), { recursive: true });
  const scriptPath = getHotkeyScriptPath();
  const scriptContent = buildWindowsHotkeyScript(process.execPath, cliEntry);
  fs.writeFileSync(scriptPath, scriptContent, 'utf-8');

  const child = spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-WindowStyle',
      'Hidden',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      scriptPath,
    ],
    {
      detached: true,
      stdio: 'ignore',
    }
  );
  child.unref();

  if (!child.pid) {
    return {
      started: false,
      message: 'Global kısayol dinleyicisi başlatılamadı.',
    };
  }

  fs.writeFileSync(getHotkeyPidPath(), String(child.pid), 'utf-8');
  return {
    started: true,
    pid: child.pid,
    message: `Global kısayol aktif! Bilgisayarın herhangi bir yerinden Ctrl+Alt+P tuşlarına basarak sesli PromptForge başlatabilirsiniz (PID: ${child.pid}).`,
  };
}

export function stopGlobalHotkey(): { stopped: boolean; message: string } {
  const status = getHotkeyStatus();
  if (!status.running || !status.pid) {
    return {
      stopped: false,
      message: 'Çalışan bir global kısayol dinleyicisi bulunamadı.',
    };
  }

  try {
    process.kill(status.pid);
  } catch {
    // ignore if already gone
  }

  try {
    fs.unlinkSync(getHotkeyPidPath());
  } catch {
    // ignore
  }

  return {
    stopped: true,
    message: `Global kısayol dinleyicisi durduruldu (PID: ${status.pid}).`,
  };
}
