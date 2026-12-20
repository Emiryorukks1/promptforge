import { describe, expect, it } from 'vitest';
import { buildWindowsHotkeyScript } from '../src/core/hotkey.js';

describe('global hotkey script builder', () => {
  it('generates valid Windows RegisterHotKey script bound to Ctrl+Alt+P', () => {
    const script = buildWindowsHotkeyScript(
      'C:\\Program Files\\nodejs\\node.exe',
      'C:\\Users\\Victus\\Desktop\\AIPROMPT\\dist\\cli.js'
    );

    expect(script).toContain('RegisterHotKey');
    expect(script).toContain('$VK_P = 0x50');
    expect(script).toContain('$MOD_CONTROL = 0x0002');
    expect(script).toContain('$MOD_ALT = 0x0001');
    expect(script).toContain('--voice');
    expect(script).toContain('dist\\cli.js');
  });
});
