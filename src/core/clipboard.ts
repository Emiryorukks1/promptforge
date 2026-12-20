import { spawnSync } from 'node:child_process';

/**
 * Cross-platform clipboard copy with zero native npm dependencies.
 * Uses PowerShell Set-Clipboard (UTF-8 safe for Turkish chars) on Windows,
 * pbcopy on macOS, and wl-copy/xclip/xsel on Linux.
 */
export function copyToClipboard(text: string): boolean {
  const platform = process.platform;

  if (platform === 'win32') {
    const ps = spawnSync(
      'powershell',
      ['-NoProfile', '-Command', '[Console]::InputEncoding = [System.Text.Encoding]::UTF8; Set-Clipboard -Value ([Console]::In.ReadToEnd())'],
      { input: text, encoding: 'utf-8' }
    );
    if (ps.status === 0) return true;

    const clip = spawnSync('clip', [], { input: text, encoding: 'utf-8' });
    return clip.status === 0;
  }

  if (platform === 'darwin') {
    const res = spawnSync('pbcopy', [], { input: text, encoding: 'utf-8' });
    return res.status === 0;
  }

  for (const [cmd, args] of [
    ['wl-copy', []],
    ['xclip', ['-selection', 'clipboard']],
    ['xsel', ['--clipboard', '--input']],
  ] as const) {
    const res = spawnSync(cmd, [...args], { input: text, encoding: 'utf-8' });
    if (res.status === 0) return true;
  }

  return false;
}
