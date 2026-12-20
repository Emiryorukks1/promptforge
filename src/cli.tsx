import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import chalk from 'chalk';
import { Command } from 'commander';
import { render } from 'ink';
import React from 'react';
import {
  getConfigPath,
  loadEffectiveConfig,
  maskSecret,
  resolveProvider,
  saveConfig,
} from './core/config.js';
import { buildRulesFile } from './core/generators.js';
import {
  extractGithubSlug,
  formatNumberCompact,
  formatRelativeTime,
  verifyPackageOrRepo,
} from './core/registry.js';
import { scanProject } from './core/scanner.js';
import { getAgentSkillMarkdown } from './core/skill.js';
import type { Suggestion } from './core/schema.js';
import { App } from './tui/App.js';

const program = new Command();

program
  .name('pf')
  .description(
    'PromptForge CLI — Uygulama fikirlerini analiz eden, GitHub/npm paketlerini doğrulayan ve Çoklu-YZ prompt paketleri üreten etkileşimli terminal (TUI) aracı.'
  )
  .version('0.1.0')
  .argument('[idea...]', 'Uygulama fikriniz (boş bırakılırsa etkileşimli ekran açılır)')
  .option('--demo', 'API anahtarı olmadan demo modunda çalıştır')
  .option('--no-verify', 'GitHub/npm canlı paket doğrulamasını atla (çevrimdışı)')
  .option('--skill', 'AI kodlama ajanları (Antigravity, Cursor, Claude Code) için SKILL.md çıktısı ver')
  .action(async (ideaParts: string[], opts: { demo?: boolean; verify?: boolean; skill?: boolean }) => {
    if (opts.skill) {
      console.log(getAgentSkillMarkdown());
      return;
    }

    const config = loadEffectiveConfig();
    const provider = resolveProvider(config, Boolean(opts.demo));
    const initialIdea = ideaParts.length > 0 ? ideaParts.join(' ') : undefined;

    render(
      React.createElement(App, {
        initialIdea,
        provider,
        config,
        cwd: process.cwd(),
        skipVerify: opts.verify === false,
      })
    );
  });

program
  .command('verify <target>')
  .description('Bir npm paketini veya GitHub reposunu (owner/repo) canlı olarak doğrula')
  .option('--json', 'Makine tarafından okunabilir JSON çıktısı ver')
  .action(async (target: string, opts: { json?: boolean }) => {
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
  });

program
  .command('compare <pkgA> <pkgB>')
  .description('İki npm paketini veya GitHub reposunu yan yana karşılaştır')
  .option('--json', 'JSON çıktısı ver')
  .action(async (pkgA: string, pkgB: string, opts: { json?: boolean }) => {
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
    console.log(
      chalk.bold(`${col('Özellik', 18)}${col(pkgA, 25)}${col(pkgB, 25)}`)
    );
    console.log(chalk.gray('─'.repeat(68)));

    const rows: Array<[string, string, string]> = [
      ['Durum', metaA.status, metaB.status],
      ['npm Sürüm', metaA.npmVersion ? `v${metaA.npmVersion}` : '-', metaB.npmVersion ? `v${metaB.npmVersion}` : '-'],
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
  });

program
  .command('scan')
  .description('Mevcut klasördeki package.json dosyasını tara; eski paketleri ve eksikleri raporla')
  .option('--json', 'JSON çıktısı ver')
  .action(async (opts: { json?: boolean }) => {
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
        console.log(chalk.green('✅ Taranan paketlerde arşivlenmiş veya kritik riskli paket bulunmadı.'));
      } else {
        console.log(chalk.yellow.bold(`⚠️  Dikkat Gereken Paketler (${report.flaggedPackages.length}):`));
        for (const p of report.flaggedPackages) {
          console.log(`  - ${chalk.bold(p.name)} (${p.declaredVersion}): ${p.meta.warning ?? p.meta.status}`);
        }
      }

      if (report.recommendedAdditions.length > 0) {
        console.log('');
        console.log(chalk.cyan.bold('💡 Önerilen Tamamlayıcı Eklentiler:'));
        for (const s of report.recommendedAdditions) {
          console.log(`  • ${chalk.bold(s.name)} ${s.npm ? chalk.dim(`(${s.npm})`) : ''} — ${s.reason}`);
        }
      }
      console.log('');
    } catch (err) {
      console.error(chalk.red(`❌ ${err instanceof Error ? err.message : String(err)}`));
      process.exitCode = 1;
    }
  });

program
  .command('rules')
  .description('Mevcut projenin bağımlılıklarına göre AGENTS.md (AI kural dosyası) üret')
  .option('-o, --out <filename>', 'Çıktı dosya adı', 'AGENTS.md')
  .action(async (opts: { out: string }) => {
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
      devDependencies?: Record<string, string>;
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
      pkg.description ?? 'Proje bağımlılıklarına göre otomatik oluşturulmuş AI mühendislik kuralları.',
      suggestions
    );

    const outPath = path.join(cwd, opts.out);
    fs.writeFileSync(outPath, content, 'utf-8');
    console.log(chalk.green(`✅ AI kural dosyası oluşturuldu: ${outPath}`));
  });

program
  .command('config')
  .description('Gemini API anahtarı, Ollama modeli veya GitHub token ayarlarını yapılandır')
  .option('--show', 'Mevcut ayarları (gizli anahtarlar maskeli) göster')
  .action(async (opts: { show?: boolean }) => {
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
      console.log('');
      return;
    }

    const rl = readline.createInterface({ input, output });
    try {
      console.log('');
      console.log(chalk.cyan.bold('⚙️  PromptForge Yapılandırma Sihirbazı'));
      console.log(chalk.dim('Değiştirmek istemediğiniz alanları boş bırakıp Enter\'a basın.'));
      console.log(chalk.dim('Ücretsiz Gemini API anahtarı: https://aistudio.google.com/apikey'));
      console.log('');

      const geminiApiKey = (
        await rl.question(`Gemini API Anahtarı [${maskSecret(current.geminiApiKey)}]: `)
      ).trim();

      const ollamaModel = (
        await rl.question(`Ollama Yerel Model (ör. llama3.2, boş=kullanma) [${current.ollamaModel ?? '-'}]: `)
      ).trim();

      const githubToken = (
        await rl.question(`GitHub Token (isteğe bağlı, limit 5000/saat) [${maskSecret(current.githubToken)}]: `)
      ).trim();

      const updates: Record<string, string> = {};
      if (geminiApiKey) updates.geminiApiKey = geminiApiKey;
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
  });

program.parse();
