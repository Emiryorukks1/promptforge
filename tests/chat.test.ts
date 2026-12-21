import { describe, expect, it } from 'vitest';
import {
  buildIdeaSummaryFromChat,
  parseSlashCommand,
  sendChatTurn,
  type ChatMessage,
} from '../src/core/chat.js';

describe('unlimited AI architect chat & slash commands', () => {
  it('parses Turkish and English slash commands accurately', () => {
    expect(parseSlashCommand('/ileri')).toEqual({ name: 'questions' });
    expect(parseSlashCommand('/sorular')).toEqual({ name: 'questions' });
    expect(parseSlashCommand('**/prompt**')).toEqual({ name: 'prompt' });
    expect(parseSlashCommand('`/stack`')).toEqual({ name: 'stack' });
    expect(parseSlashCommand('/stack')).toEqual({ name: 'stack' });
    expect(parseSlashCommand('/prompt')).toEqual({ name: 'prompt' });
    expect(parseSlashCommand('/repos kuaför randevu')).toEqual({
      name: 'repos',
      query: 'kuaför randevu',
    });
    expect(parseSlashCommand('/verify drizzle-orm')).toEqual({
      name: 'verify',
      target: 'drizzle-orm',
    });
    expect(parseSlashCommand('/compare prisma drizzle-orm')).toEqual({
      name: 'compare',
      pkgA: 'prisma',
      pkgB: 'drizzle-orm',
    });
    expect(parseSlashCommand('/resume')).toEqual({ name: 'resume' });
    expect(parseSlashCommand('/yardim')).toEqual({ name: 'help' });
    expect(parseSlashCommand('Normal bir fikir mesajı')).toBeNull();
  });

  it('compiles multi-turn conversation history into a rich handoff specification', () => {
    const history: ChatMessage[] = [
      { id: '1', role: 'user', content: 'Berber randevu uygulaması yapmak istiyorum' },
      { id: '2', role: 'assistant', content: 'Ödeme ve mobil destek olacak mı?' },
      { id: '3', role: 'user', content: 'Evet Iyzico ödeme ve ücretsiz barındırma olsun' },
    ];

    const compiled = buildIdeaSummaryFromChat(history);
    expect(compiled).toContain('Berber randevu uygulaması');
    expect(compiled).toContain('Iyzico ödeme');
  });

  it('responds contextually across multiple chat turns in demo mode', async () => {
    const r1 = await sendChatTurn([], 'Öğrenciler için PDF soru uygulaması', {
      provider: 'demo',
      config: {},
    });
    expect(r1).toContain('/stack');

    const r2 = await sendChatTurn(
      [
        { id: '1', role: 'user', content: 'Öğrenciler için PDF soru uygulaması' },
        { id: '2', role: 'assistant', content: r1 },
      ],
      'Maliyeti tamamen ücretsiz olsun',
      { provider: 'demo', config: {} }
    );
    expect(r2).toContain('Vercel');
    expect(r2).toContain('Supabase');
  });
});
