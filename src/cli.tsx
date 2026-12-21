import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';
import chalk from 'chalk';
import { Command } from 'commander';
import { render } from 'ink';
import React from 'react';
import { cleanupTempFile, startRecording } from './core/audioRecorder.js';
import {
  getConfigPath,
  loadEffectiveConfig,
  maskSecret,
  resolveProvider,
  saveConfig,
} from './core/config.js';
import { buildRulesFile } from './core/generators.js';
import {
  getHotkeyStatus,
  startGlobalHotkey,
  stopGlobalHotkey,
} from './core/hotkey.js';
import {
  extractGithubSlug,
  formatNumberCompact,
  formatRelativeTime,
  verifyPackageOrRepo,
} from './core/registry.js';
import { collectProjectSnapshot } from './core/resume.js';
import { scanProject } from './core/scanner.js';
import { getAgentSkillMarkdown } from './core/skill.js';
import type { Suggestion } from './core/schema.js';
import { routeVoiceTranscript } from './core/voiceRouter.js';
import {
  getWhisperModelsDir,
  loadWhisperPipeline,
  transcribeAudioFile,
  WHISPER_MODEL_ID,
} from './core/whisper.js';
import { SLASH_COMMAND_LIST, smartSearchAndExplainRepos } from './core/chat.js';
import { App } from './tui/App.js';
import { ChatApp } from './tui/ChatApp.js';
import { ResumeApp } from './tui/ResumeApp.js';

async function runVerifyCommand(target: string, opts: { json?: boolean } = {}): Promise<void> {
  const config = loadEffectiveConfig();
  const isRepo = target.includes('/') && !target.startsWith('@');
  const slug = isRepo ? extractGithubSlug(target) : undefined;
  const meta = await verifyPackageOrRepo(
    isRepo ? { repo: slug ?? target } : { npm: target },
    { githubToken: config.githubToken, bypassCache: true }
  );

  if (opts.json) {
    console.log(JSON.stringify({ target, meta }, null, 2));
    return;
  }

  console.log('');
  console.log(chalk.cyan.bold(`🔍 Doğrulama Sonucu: ${target}`));
  console.log(chalk.gray('─'.repeat(52)));

  if (meta.status === 'verified') {
    console.log(chalk.green.bold('Durum      : ✅ Doğrulandı (Aktif ve Gerçek)'));
  } else if (meta.status === 'warning') {
    console.log(chalk.yellow.bold(`Durum      : ⚠️  Uyarı — ${meta.warning}`));
  } else if (meta.status === 'unverified') {
    console.log(chalk.red.bold(`Durum      : ❌ Bulunamadı — ${meta.warning}`));
  } else {
    console.log(chalk.gray(`Durum      : ○ Atlandı — ${meta.warning ?? 'Ağ erişimi yok'}`));
  }

  if (meta.npmVersion) {
    console.log(`npm Sürüm  : ${chalk.white.bold(`v${meta.npmVersion}`)}`);
  }
  if (meta.npmWeeklyDownloads !== undefined) {
    console.log(
      `İndirme    : ${chalk.white(`${formatNumberCompact(meta.npmWeeklyDownloads)} / hafta`)}`
    );
  }
  if (meta.githubStars !== undefined) {
    console.log(`GitHub ⭐  : ${chalk.yellow(formatNumberCompact(meta.githubStars))}`);
  }
  if (meta.githubLicense) {
    console.log(`Lisans     : ${meta.githubLicense}`);
  }
  if (meta.githubLastPush) {
    console.log(`Güncelleme : ${formatRelativeTime(meta.githubLastPush)}`);
  }
  if (meta.githubUrl) {
    console.log(`Repo       : ${chalk.underline(meta.githubUrl)}`);
  }
  if (meta.npmDescription) {
    console.log(`Açıklama   : ${chalk.dim(meta.npmDescription)}`);
  }
  console.log('');
}

async function runCompareCommand(
  pkgA: string,
  pkgB: string,
  opts: { json?: boolean } = {}
): Promise<void> {
  const config = loadEffectiveConfig();
  const parseInput = (t: string) =>
    t.includes('/') && !t.startsWith('@') ? { repo: t } : { npm: t };

  const [metaA, metaB] = await Promise.all([
    verifyPackageOrRepo(parseInput(pkgA), { githubToken: config.githubToken }),
    verifyPackageOrRepo(parseInput(pkgB), { githubToken: config.githubToken }),
  ]);

  if (opts.json) {
    console.log(JSON.stringify({ [pkgA]: metaA, [pkgB]: metaB }, null, 2));
    return;
  }

  const col = (s: string, w = 24) => s.slice(0, w).padEnd(w, ' ');
  console.log('');
  console.log(chalk.cyan.bold(`⚖️  Karşılaştırma: ${pkgA} vs ${pkgB}`));
  console.log(chalk.gray('─'.repeat(68)));
  console.log(chalk.bold(`${col('Özellik', 18)}${col(pkgA, 25)}${col(pkgB, 25)}`));
  console.log(chalk.gray('─'.repeat(68)));

  const rows: Array<[string, string, string]> = [
    ['Durum', metaA.status, metaB.status],
    [
      'npm Sürüm',
      metaA.npmVersion ? `v${metaA.npmVersion}` : '-',
      metaB.npmVersion ? `v${metaB.npmVersion}` : '-',
    ],
    [
      'Haftalık İndirme',
      formatNumberCompact(metaA.npmWeeklyDownloads),
      formatNumberCompact(metaB.npmWeeklyDownloads),
    ],
    [
      'GitHub Yıldız',
      metaA.githubStars !== undefined ? `⭐ ${formatNumberCompact(metaA.githubStars)}` : '-',
      metaB.githubStars !== undefined ? `⭐ ${formatNumberCompact(metaB.githubStars)}` : '-',
    ],
    ['Lisans', metaA.githubLicense ?? '-', metaB.githubLicense ?? '-'],
    [
      'Son Güncelleme',
      formatRelativeTime(metaA.githubLastPush),
      formatRelativeTime(metaB.githubLastPush),
    ],
  ];

  for (const [label, valA, valB] of rows) {
    console.log(`${chalk.dim(col(label, 18))}${col(valA, 25)}${col(valB, 25)}`);
  }
  console.log('');
}

async function runScanCommand(opts: { json?: boolean } = {}): Promise<void> {
  const config = loadEffectiveConfig();
  try {
    const report = await scanProject(process.cwd(), {
      githubToken: config.githubToken,
    });

    if (opts.json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    console.log('');
    console.log(chalk.cyan.bold(`🔎 Proje Taraması: ${report.projectName}`));
    console.log(chalk.gray('─'.repeat(58)));
    console.log(`Toplam Bağımlılık : ${report.totalDeps}`);
    console.log(
      `Tespit Edilen     : ${
        report.detectedStack.length > 0
          ? chalk.green(report.detectedStack.join(', '))
          : chalk.dim('(özel stack)')
      }`
    );

    console.log('');
    if (report.flaggedPackages.length === 0) {
      console.log(
        chalk.green('✅ Taranan paketlerde arşivlenmiş veya kritik riskli paket bulunmadı.')
      );
    } else {
      console.log(
        chalk.yellow.bold(`⚠️  Dikkat Gereken Paketler (${report.flaggedPackages.length}):`)
      );
      for (const p of report.flaggedPackages) {
        console.log(
          `  - ${chalk.bold(p.name)} (${p.declaredVersion}): ${p.meta.warning ?? p.meta.status}`
        );
      }
    }

    if (report.recommendedAdditions.length > 0) {
      console.log('');
      console.log(chalk.cyan.bold('💡 Önerilen Tamamlayıcı Eklentiler:'));
      for (const s of report.recommendedAdditions) {
        console.log(
          `  • ${chalk.bold(s.name)} ${s.npm ? chalk.dim(`(${s.npm})`) : ''} — ${s.reason}`
        );
      }
    }
    console.log('');
  } catch (err) {
    console.error(chalk.red(`❌ ${err instanceof Error ? err.message : String(err)}`));
    process.exitCode = 1;
  }
}

async function runRulesCommand(outFilename = 'AGENTS.md'): Promise<void> {
  const cwd = process.cwd();
  const pkgPath = path.join(cwd, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    console.error(chalk.red('❌ Bu klasörde package.json bulunamadı.'));
    process.exitCode = 1;
    return;
  }

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
    name?: string;
    description?: string;
    dependencies?: Record<string, string>;
  };

  const deps = Object.keys(pkg.dependencies ?? {});
  const suggestions: Suggestion[] = deps.map((dep) => ({
    id: `dep-${dep}`,
    name: dep,
    category: 'library',
    reason: 'Projede kurulu doğrulanmış bağımlılık.',
    recommended: true,
    npm: dep,
  }));

  const content = buildRulesFile(
    pkg.name ?? path.basename(cwd),
    pkg.description ??
      'Proje bağımlılıklarına göre otomatik oluşturulmuş AI mühendislik kuralları.',
    suggestions
  );

  const outPath = path.join(cwd, outFilename);
  fs.writeFileSync(outPath, content, 'utf-8');
  console.log(chalk.green(`✅ AI kural dosyası oluşturuldu: ${outPath}`));
}

async function runConfigCommand(opts: { show?: boolean } = {}): Promise<void> {
  const current = loadEffectiveConfig();

  if (opts.show) {
    console.log('');
    console.log(chalk.cyan.bold(`⚙️  PromptForge Ayarları (${getConfigPath()})`));
    console.log(chalk.gray('─'.repeat(55)));
    console.log(`Aktif Sağlayıcı : ${chalk.green.bold(resolveProvider(current))}`);
    console.log(`Gemini API Key  : ${maskSecret(current.geminiApiKey)}`);
    console.log(`Gemini Model    : ${current.geminiModel}`);
    console.log(`Ollama Host     : ${current.ollamaHost}`);
    console.log(`Ollama Model    : ${current.ollamaModel ?? '(ayarlanmadı)'}`);
    console.log(`GitHub Token    : ${maskSecret(current.githubToken)}`);
    console.log(`Whisper Model   : ${WHISPER_MODEL_ID} (${getWhisperModelsDir()})`);
    const hk = getHotkeyStatus();
    console.log(
      `Global Kısayol  : ${hk.running ? chalk.green(`Aktif — Ctrl+Alt+P (PID: ${hk.pid})`) : chalk.dim('Kapalı')}`
    );
    console.log('');
    return;
  }

  const rl = readline.createInterface({ input, output });
  try {
    console.log('');
    console.log(chalk.cyan.bold('⚙️  PromptForge Yapılandırma Sihirbazı'));
    console.log(chalk.dim("Değiştirmek istemediğiniz alanları boş bırakıp Enter'a basın."));
    console.log(chalk.dim('Ücretsiz Gemini API anahtarı: https://aistudio.google.com/apikey'));
    console.log('');

    const geminiApiKey = (
      await rl.question(`Gemini API Anahtarı [${maskSecret(current.geminiApiKey)}]: `)
    ).trim();

    const geminiModel = (
      await rl.question(`Gemini Modeli [${current.geminiModel ?? 'gemini-3.5-flash-lite'}]: `)
    ).trim();

    const ollamaModel = (
      await rl.question(
        `Ollama Yerel Model (ör. llama3.2, boş=kullanma) [${current.ollamaModel ?? '-'}]: `
      )
    ).trim();

    const githubToken = (
      await rl.question(
        `GitHub Token (isteğe bağlı, limit 5000/saat) [${maskSecret(current.githubToken)}]: `
      )
    ).trim();

    const updates: Record<string, string> = {};
    if (geminiApiKey) updates.geminiApiKey = geminiApiKey;
    if (geminiModel) updates.geminiModel = geminiModel;
    if (ollamaModel) updates.ollamaModel = ollamaModel;
    if (githubToken) updates.githubToken = githubToken;

    if (Object.keys(updates).length > 0) {
      saveConfig(updates);
      console.log(chalk.green(`\n✅ Ayarlar kaydedildi: ${getConfigPath()}\n`));
    } else {
      console.log(chalk.yellow('\nℹ Hiçbir değişiklik yapılmadı.\n'));
    }
  } finally {
    rl.close();
  }
}

async function runVoiceSession(opts: {
  demo?: boolean;
  verify?: boolean;
  lang?: string;
}): Promise<void> {
  console.log('');
  console.log(chalk.cyan.bold('🎙️  PromptForge Çevrimdışı Sesli Komut (Whisper Small)'));
  console.log(
    chalk.dim(
      'Örnekler: "Prisma ile Drizzle karşılaştır", "Zod güvenilir mi", "Projeyi tara", veya doğrudan uygulama fikriniz...'
    )
  );
  console.log('');

  let recording;
  try {
    recording = await startRecording();
  } catch (err) {
    console.error(chalk.red(`❌ ${err instanceof Error ? err.message : String(err)}`));
    process.exitCode = 1;
    return;
  }

  console.log(chalk.red.bold('🔴 DİNLENİYOR... Konuşun ve bitirmek için [Enter] tuşuna basın.'));
  const rl = readline.createInterface({ input, output });
  try {
    await rl.question('');
  } finally {
    rl.close();
  }

  let wavPath = recording.wavPath;
  try {
    wavPath = await recording.stop();
    console.log(chalk.yellow('⏳ Çevrimdışı Whisper Small ile çözülüyor...'));
    let lastPct = -1;
    const transcript = await transcribeAudioFile(wavPath, {
      language: opts.lang || 'turkish',
      onProgress: (ev) => {
        if (ev.status === 'progress' && typeof ev.progress === 'number') {
          const pct = Math.floor(ev.progress / 10) * 10;
          if (pct !== lastPct) {
            lastPct = pct;
            console.log(
              chalk.dim(`   Model indiriliyor (${ev.file ?? 'whisper-small'}): %${Math.round(ev.progress)}`)
            );
          }
        }
      },
    });

    if (!transcript) {
      console.log(chalk.yellow('⚠️  Konuşma algılanamadı.'));
      return;
    }

    console.log(chalk.green.bold(`🗣️  Algılanan: "${transcript}"`));
    const intent = routeVoiceTranscript(transcript);

    switch (intent.action) {
      case 'compare':
        console.log(chalk.cyan(`→ Komut çalıştırılıyor: pf compare ${intent.pkgA} ${intent.pkgB}`));
        await runCompareCommand(intent.pkgA, intent.pkgB);
        return;

      case 'verify':
        console.log(chalk.cyan(`→ Komut çalıştırılıyor: pf verify ${intent.target}`));
        await runVerifyCommand(intent.target);
        return;

      case 'scan':
        console.log(chalk.cyan('→ Komut çalıştırılıyor: pf scan'));
        await runScanCommand();
        return;

      case 'resume': {
        console.log(chalk.cyan('→ Kaldığın yerden devam et analizi açılıyor (pf resume)...\n'));
        const config = loadEffectiveConfig();
        const provider = resolveProvider(config, Boolean(opts.demo));
        render(
          React.createElement(ResumeApp, {
            cwd: process.cwd(),
            provider,
            config,
          })
        );
        return;
      }

      case 'rules':
        console.log(chalk.cyan('→ Komut çalıştırılıyor: pf rules'));
        await runRulesCommand();
        return;

      case 'config':
        console.log(chalk.cyan(`→ Komut çalıştırılıyor: pf config${intent.showOnly ? ' --show' : ''}`));
        await runConfigCommand({ show: intent.showOnly });
        return;

      case 'help':
        program.outputHelp();
        return;

      case 'idea': {
        console.log(chalk.cyan('→ Uygulama fikri olarak TUI sihirbazı açılıyor...\n'));
        const config = loadEffectiveConfig();
        const provider = resolveProvider(config, Boolean(opts.demo));
        render(
          React.createElement(App, {
            initialIdea: intent.idea,
            provider,
            config,
            cwd: process.cwd(),
            skipVerify: opts.verify === false,
          })
        );
      }
    }
  } catch (err) {
    console.error(chalk.red(`❌ Ses işleme hatası: ${err instanceof Error ? err.message : String(err)}`));
    process.exitCode = 1;
  } finally {
    cleanupTempFile(wavPath);
  }
}

const program = new Command();

program
  .name('pf')
  .description(
    'PromptForge CLI — Uygulama fikirlerini analiz eden, GitHub/npm paketlerini doğrulayan, çevrimdışı sesli komut (Whisper Small) destekli etkileşimli terminal (TUI) aracı.'
  )
  .version('0.3.0')
  .argument('[idea...]', 'Uygulama fikriniz (boş bırakılırsa etkileşimli ekran açılır)')
  .option('--demo', 'API anahtarı olmadan demo modunda çalıştır')
  .option('--no-verify', 'GitHub/npm canlı paket doğrulamasını atla (çevrimdışı)')
  .option('--voice', 'Çevrimdışı Whisper Small ile sesli komut / sesli fikir girişi başlat')
  .option('--lang <lang>', 'Ses tanıma dili (turkish, english, auto)', 'turkish')
  .option('--skill', 'AI kodlama ajanları (Antigravity, Cursor, Claude Code) için SKILL.md çıktısı ver')
  .action(
    async (
      ideaParts: string[],
      opts: { demo?: boolean; verify?: boolean; voice?: boolean; lang?: string; skill?: boolean }
    ) => {
      if (opts.skill) {
        console.log(getAgentSkillMarkdown());
        return;
      }

      if (opts.voice) {
        await runVoiceSession({ demo: opts.demo, verify: opts.verify, lang: opts.lang });
        return;
      }

      const config = loadEffectiveConfig();
      const provider = resolveProvider(config, Boolean(opts.demo));
      const initialIdea = ideaParts.length > 0 ? ideaParts.join(' ') : undefined;

      // Default `pf` opens unlimited Cyber AI Architect Chat + Command Guide sidebar.
      // Passing an idea directly (`pf "kuaför randevu"`) opens the fast 4-step wizard.
      if (!initialIdea) {
        render(
          React.createElement(ChatApp, {
            provider,
            config,
            cwd: process.cwd(),
            skipVerify: opts.verify === false,
          })
        );
        return;
      }

      render(
        React.createElement(App, {
          initialIdea,
          provider,
          config,
          cwd: process.cwd(),
          skipVerify: opts.verify === false,
        })
      );
    }
  );

program
  .command('chat')
  .description('Sınırsız mimari sohbet ekranını ve canlı komut rehberini aç (varsayılan pf komutu)')
  .option('--demo', 'API anahtarı olmadan demo modunda aç')
  .option('--no-verify', 'GitHub/npm doğrulamasını atla')
  .action((opts: { demo?: boolean; verify?: boolean }) => {
    const config = loadEffectiveConfig();
    const provider = resolveProvider(config, Boolean(opts.demo));
    render(
      React.createElement(ChatApp, {
        provider,
        config,
        cwd: process.cwd(),
        skipVerify: opts.verify === false,
      })
    );
  });

program
  .command('wizard [idea...]')
  .description('Hızlı 4 adımlı sihirbazı aç (Fikir → Sorular → Stack & GitHub → Prompt)')
  .option('--demo', 'Demo modunda aç')
  .option('--no-verify', 'GitHub/npm doğrulamasını atla')
  .action((ideaParts: string[], opts: { demo?: boolean; verify?: boolean }) => {
    const config = loadEffectiveConfig();
    const provider = resolveProvider(config, Boolean(opts.demo));
    render(
      React.createElement(App, {
        initialIdea: ideaParts.length > 0 ? ideaParts.join(' ') : undefined,
        provider,
        config,
        cwd: process.cwd(),
        skipVerify: opts.verify === false,
      })
    );
  });

program
  .command('commands')
  .alias('menu')
  .description('Tüm terminal ve sohbet komutlarını tek ekranda renkli rehber olarak göster')
  .action(() => {
    console.log('');
    console.log(chalk.cyanBright.bold('◈ PROMPT//FORGE v0.3.0 — TÜM KOMUTLAR REHBERİ'));
    console.log(chalk.magenta('═'.repeat(72)));
    console.log(chalk.yellowBright.bold('\n1) TERMİNAL KOMUTLARI (PowerShell / Bash)'));
    const termCmds: Array<[string, string]> = [
      ['pf', 'Sınırsız AI Mimar Sohbeti + sağda canlı Komut Rehberi'],
      ['pf wizard', 'Hızlı 4 adımlı sihirbaz (Fikir → Sorular → Stack → Prompt)'],
      ['pf "fikir..."', 'Verdiğin fikirle doğrudan hızlı analizi başlatır'],
      ['pf resume', 'Ara verdiğin projeyi (git + TODO) analiz edip devam promptu üretir'],
      ['pf repos "<konu>"', 'Konuya uygun yüksek yıldızlı GitHub repolarını canlı arar'],
      ['pf verify <paket>', 'Tek bir npm paketini veya GitHub reposunu doğrular'],
      ['pf compare <p1> <p2>', 'İki paketi yıldız, indirme ve güncellik açısından kıyaslar'],
      ['pf scan', 'Mevcut klasördeki package.json dosyasını tarar, eksikleri önerir'],
      ['pf rules', 'Mevcut proje için AGENTS.md AI kural dosyası üretir'],
      ['pf --voice', 'Çevrimdışı Whisper Small ile sesli komut / sesli fikir girişi'],
      ['pf voice setup', 'Çevrimdışı Whisper Small modelini bir kez indirir (~300 MB)'],
      ['pf hotkey start|stop', 'Her yerden Ctrl+Alt+P ile sesli PromptForge açar / kapatır'],
      ['pf config [--show]', 'Gemini API anahtarı, model, Ollama veya GitHub Token ayarlar'],
      ['pf --demo', 'API anahtarı olmadan demo modunda açar'],
      ['pf commands / menu', 'Bu komut rehberini gösterir'],
    ];
    for (const [cmd, desc] of termCmds) {
      console.log(`  ${chalk.cyanBright.bold(cmd.padEnd(23))} ${chalk.white(desc)}`);
    }

    console.log(chalk.magentaBright.bold('\n2) SOHBET İÇİ SLASH KOMUTLARI (`pf` içindeyken)'));
    for (const item of SLASH_COMMAND_LIST) {
      console.log(`  ${chalk.greenBright.bold(item.usage.padEnd(23))} ${chalk.white(item.desc)}`);
    }

    console.log(chalk.cyan.bold('\n3) KISAYOL TUŞLARI'));
    console.log(`  ${chalk.yellowBright('[Ctrl+K]')} Komut rehberini aç/kapa   ${chalk.magentaBright('[Ctrl+R]')} Çevrimdışı sesle konuş`);
    console.log(`  ${chalk.greenBright('[R]')}      Sonuçta sohbetle düzenle  ${chalk.cyanBright('[S]/[C]')}  Kaydet / Panoya kopyala`);
    console.log('');
  });

const voiceCmd = program
  .command('voice')
  .description('Çevrimdışı sesli komut (Whisper Small) oturumu başlat veya modeli önceden indir')
  .option('--demo', 'Fikir algılanırsa demo modunda aç')
  .option('--lang <lang>', 'Ses tanıma dili (turkish, english, auto)', 'turkish')
  .action(async (opts: { demo?: boolean; lang?: string }) => {
    await runVoiceSession({ demo: opts.demo, lang: opts.lang });
  });

voiceCmd
  .command('setup')
  .description('Çevrimdışı Whisper Small modelini (~300 MB) bir defaya mahsus indir ve önbelleğe al')
  .action(async () => {
    console.log('');
    console.log(chalk.cyan.bold(`⬇️  Çevrimdışı Whisper Small modeli hazırlanıyor (${WHISPER_MODEL_ID})...`));
    console.log(chalk.dim(`Önbellek klasörü: ${getWhisperModelsDir()}`));
    let lastFile = '';
    try {
      await loadWhisperPipeline((ev) => {
        if (ev.status === 'download' && ev.file && ev.file !== lastFile) {
          lastFile = ev.file;
          console.log(chalk.gray(`  • İndiriliyor: ${ev.file}`));
        } else if (ev.status === 'done' && ev.file) {
          console.log(chalk.green(`  ✓ Hazır: ${ev.file}`));
        }
      });
      console.log(chalk.green.bold('\n✅ Whisper Small hazır! Artık `pf --voice` %100 çevrimdışı çalışır.\n'));
    } catch (err) {
      console.error(chalk.red(`\n❌ Model indirilemedi: ${err instanceof Error ? err.message : String(err)}\n`));
      process.exitCode = 1;
    }
  });

const hotkeyCmd = program
  .command('hotkey')
  .description('Bilgisayarın her yerinden Ctrl+Alt+P ile sesli PromptForge açan kısayolu yönet');

hotkeyCmd
  .command('start')
  .description('Global Ctrl+Alt+P kısayol dinleyicisini arka planda başlat (Windows)')
  .action(() => {
    const cliEntry = fileURLToPath(import.meta.url);
    const res = startGlobalHotkey(cliEntry);
    console.log(res.started ? chalk.green(`✅ ${res.message}`) : chalk.yellow(`⚠️  ${res.message}`));
  });

hotkeyCmd
  .command('stop')
  .description('Global Ctrl+Alt+P kısayol dinleyicisini durdur')
  .action(() => {
    const res = stopGlobalHotkey();
    console.log(res.stopped ? chalk.green(`✅ ${res.message}`) : chalk.yellow(`ℹ ${res.message}`));
  });

hotkeyCmd
  .command('status')
  .description('Global kısayol dinleyicisinin durumunu göster')
  .action(() => {
    const status = getHotkeyStatus();
    if (status.running) {
      console.log(chalk.green(`✅ Global kısayol (Ctrl+Alt+P) AKTİF (PID: ${status.pid})`));
    } else {
      console.log(chalk.dim('○ Global kısayol kapalı. Başlatmak için: pf hotkey start'));
    }
  });

async function runReposCommand(
  query: string,
  opts: { json?: boolean; limit?: string; demo?: boolean } = {}
): Promise<void> {
  const config = loadEffectiveConfig();
  const provider = resolveProvider(config, Boolean(opts.demo));
  const limit = Math.min(8, Math.max(1, Number(opts.limit ?? 4) || 4));
  const result = await smartSearchAndExplainRepos(query, {
    provider,
    config,
    limit,
  });

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log('');
  console.log(
    chalk.magentaBright.bold(
      `🐙 GitHub Repo Danışmanı: "${result.originalTopic}" (aranan: ${result.englishQuery})`
    )
  );
  console.log(chalk.gray('─'.repeat(72)));

  if (result.repos.length === 0) {
    console.log(chalk.yellow(`⚠️  ${result.overallAdvice}`));
    console.log('');
    return;
  }

  result.repos.forEach((r, idx) => {
    const recBadge = r.recommended ? chalk.greenBright.bold(' ⭐ ÖNERİLEN') : '';
    const layerTag = r.layer ? chalk.magentaBright(`[${r.layer}] `) : '';
    const starText = r.stars > 0 ? chalk.yellow(`★ ${formatNumberCompact(r.stars)}`) : chalk.dim('GitHub');
    console.log(
      `  ${chalk.yellowBright.bold(`[${idx + 1}]`)} ${layerTag}${chalk.cyanBright.bold(r.fullName)}${recBadge}  ${starText}${
        r.language ? chalk.dim(` • ${r.language}`) : ''
      }`
    );
    console.log(`      ${chalk.cyan('Ne yapar? :')} ${chalk.white(r.turkishWhatItDoes)}`);
    console.log(`      ${chalk.magenta('Kime uygun:')} ${chalk.white(r.bestFor)}`);
    console.log(
      `      ${chalk.dim(`Link: ${r.url} (${formatRelativeTime(r.lastPush)})`)}`
    );
    console.log('');
  });

  console.log(chalk.greenBright.bold(`💡 Tavsiye: ${result.overallAdvice}`));
  console.log('');
}

program
  .command('resume')
  .description('Mevcut projeyi (git geçmişi, klasörler, TODO\'lar) analiz edip kaldığın yerden devam promptu üret')
  .option('--demo', 'API anahtarı olmadan yerel analiz + demo şablonuyla çalıştır')
  .option('--json', 'Proje bağlam özetini JSON olarak yazdır (etkileşimsiz)')
  .action((opts: { demo?: boolean; json?: boolean }) => {
    const cwd = process.cwd();
    if (opts.json) {
      const snap = collectProjectSnapshot(cwd);
      console.log(JSON.stringify(snap, null, 2));
      return;
    }

    const config = loadEffectiveConfig(cwd);
    const provider = resolveProvider(config, Boolean(opts.demo));
    render(
      React.createElement(ResumeApp, {
        cwd,
        provider,
        config,
      })
    );
  });

program
  .command('repos <query...>')
  .description('Fikrine veya konuna uygun popüler açık kaynak GitHub repolarını canlı ara')
  .option('-l, --limit <n>', 'Gösterilecek repo sayısı (1-10)', '5')
  .option('--json', 'JSON çıktısı ver')
  .action(async (queryParts: string[], opts: { json?: boolean; limit?: string }) => {
    await runReposCommand(queryParts.join(' '), opts);
  });

program
  .command('verify <target>')
  .description('Bir npm paketini veya GitHub reposunu (owner/repo) canlı olarak doğrula')
  .option('--json', 'Makine tarafından okunabilir JSON çıktısı ver')
  .action(async (target: string, opts: { json?: boolean }) => {
    await runVerifyCommand(target, opts);
  });

program
  .command('compare <pkgA> <pkgB>')
  .description('İki npm paketini veya GitHub reposunu yan yana karşılaştır')
  .option('--json', 'JSON çıktısı ver')
  .action(async (pkgA: string, pkgB: string, opts: { json?: boolean }) => {
    await runCompareCommand(pkgA, pkgB, opts);
  });

program
  .command('scan')
  .description('Mevcut klasördeki package.json dosyasını tara; eski paketleri ve eksikleri raporla')
  .option('--json', 'JSON çıktısı ver')
  .action(async (opts: { json?: boolean }) => {
    await runScanCommand(opts);
  });

program
  .command('rules')
  .description('Mevcut projenin bağımlılıklarına göre AGENTS.md (AI kural dosyası) üret')
  .option('-o, --out <filename>', 'Çıktı dosya adı', 'AGENTS.md')
  .action(async (opts: { out: string }) => {
    await runRulesCommand(opts.out);
  });

program
  .command('config')
  .description('Gemini API anahtarı, Ollama modeli veya GitHub token ayarlarını yapılandır')
  .option('--show', 'Mevcut ayarları (gizli anahtarlar maskeli) göster')
  .action(async (opts: { show?: boolean }) => {
    await runConfigCommand(opts);
  });

program.parse();
