# 🔨 PromptForge CLI (`pf`)

[![CI](https://github.com/Emiryorukks1/promptforge/actions/workflows/ci.yml/badge.svg)](https://github.com/Emiryorukks1/promptforge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg)](https://nodejs.org)

> **Fikrini terminalde anlat → GitHub/npm üzerinden doğrulanmış teknolojileri klavyeyle seç → Çoklu-YZ (Multi-AI) prompt paketini tek tuşla al.**

**PromptForge (`pf`)**, yapay zeka ile uygulama geliştirmek isteyenler için tasarlanmış, tek satırla kurulabilen etkileşimli bir **Terminal (CLI / TUI)** uygulamasıdır. Ham fikirleri yapılandırılmış mühendislik prompt'larına dönüştürür, AI'ın uydurduğu (halüsinasyon) paketleri **canlı npm & GitHub API doğrulamasıyla** eler ve geliştirme aşamalarına göre **hangi aşamada hangi yapay zekanın kullanılacağını** öneren ayrı prompt paketleri üretir.

---

## ✨ Öne Çıkan Özellikler

- 🖥️ **Çift Panelli İnteraktif Terminal Arayüzü (Ink / React TUI):** Sol panelde yön tuşları ve `Space` ile dil, framework, veritabanı ve kütüphane seçimi; sağ panelde canlı GitHub ⭐ yıldızı, npm sürümü, haftalık indirme, lisans ve önerilme gerekçesi.
- 🛡️ **Halüsinasyon Koruması (Grounding):** LLM'in önerdiği her paket gerçek zamanlı olarak `registry.npmjs.org` ve `api.github.com` üzerinden kontrol edilir. Var olmayan (404) paketler otomatik elenir; arşivlenmiş veya 2+ yıldır güncellenmeyen repolar `⚠️` ile işaretlenir.
- 🧠 **Çoklu-YZ Orkestrasyon Paketi (`prompts/`):** Tek bir dev prompt yerine projeyi 4 aşamaya böler ve **her aşama için en güçlü yapay zekayı** önerir:
  | Aşama | Dosya | Önerilen YZ | Neden? |
  |---|---|---|---|
  | **1. Mimari & Veri Modeli** | `prompts/01-architecture-prd.md` | Claude / Gemini Pro / ChatGPT | Derin akıl yürütme ve uç durum planlaması |
  | **2. Arayüz & Bileşenler** | `prompts/02-ui-frontend.md` | v0.dev / Lovable / Bolt / Stitch | Canlı önizlemeli hızlı responsive UI üretimi |
  | **3. Backend & Paketler** | `prompts/03-backend-integration.md` | Antigravity / Cursor / Claude Code | Dosya sistemi, terminal ve gerçek paket entegrasyonu |
  | **4. Test & Güvenlik** | `prompts/04-testing-security-deploy.md` | Antigravity / Claude Code | Terminalde test çalıştırıp hataları otomatik düzeltme |
- 🔌 **3 Farklı LLM Modu (API Anahtarı Zorunlu Değil):**
  1. **Demo Modu (`pf --demo`):** Anahtarsız anında deneme.
  2. **Google Gemini API (Ücretsiz):** `aistudio.google.com` ücretsiz anahtarı ile canlı analiz.
  3. **Ollama (Yerel AI):** Bilgisayarındaki yerel modellerle tamamen çevrimdışı kullanım.
- 🔄 **Kaldığın Yerden Devam Et (`pf resume`):** Ara verdiğin bir projeye döndüğünde `git log`, yarım kalmış dosyalar (`git status`), klasör yapısı ve koddaki `TODO/FIXME` notlarını tarar; **"Nerede kaldın?"** özetini çıkarır, sıradaki görevleri seçtirir ve yapay zekaya tek seferde verebileceğin **`RESUME_PROMPT.md`** devam prompt'unu üretir.
- 💬 **Sonuç Ekranında Sohbetle Devam (`[R]`):** Üretilen prompt bitiş noktası değil; `[R]` tuşuna basıp *"Google ile giriş ekle"* gibi ek isteklerle prompt'u canlı revize edebilirsin.
- 🐙 **Canlı GitHub Repo / Şablon Keşfi (`pf repos`):** Analiz sırasında ve `pf repos "<konu>"` komutuyla doğrudan GitHub Search API'den yüksek yıldızlı açık kaynak repolar önerilir.
- 🎙️ **%100 Çevrimdışı Sesli Komut (`whisper-small`) + Global Kısayol (`Ctrl+Alt+P`):**
  - `pf --voice` (veya TUI içinde `Ctrl+R` / `V`) ile fikrini mikrofonla anlatabilir ya da *"Prisma ile Drizzle'ı karşılaştır"*, *"Zod güvenilir mi?"*, *"Projeyi tara"* gibi tüm komutları sesle çalıştırabilirsin.
  - `pf hotkey start` ile bilgisayarın **herhangi bir ekranından** `Ctrl+Alt+P` tuşlarına basarak sesli PromptForge'u anında başlatabilirsin.
- 🧰 **Ekstra Geliştirici Araçları:** `pf verify`, `pf compare`, `pf scan`, `pf rules` (`AGENTS.md` üretici), otomatik `.env.example` ve ajan entegrasyonu için `pf --skill`.

---

## 🎨 Terminal Önizlemesi

```text
╔══════════════════════════════════════════════════════════════════════════╗
║ 🔨 PromptForge CLI v0.1.0                          [Gemini API]    pf   ║
╚══════════════════════════════════════════════════════════════════════════╝
Adım 3/4 — Teknoloji ve Eklentileri Seç (9 seçili)                     1/16
┌──────────────────────────────────┬───────────────────────────────────────┐
│ ÖNERİLER                         │ DETAY & DOĞRULAMA                     │
│ ▸ [x] Next.js       (Framework) ✓│ Next.js (Önerilen)                    │
│   [ ] Vite + React  (Framework) ✓│ Kategori: Framework                   │
│   [x] TypeScript    (Dil)       ✓│                                       │
│   [x] Supabase      (Veritabanı)✓│ Neden Önerildi?                       │
│   [x] Drizzle ORM   (Veritabanı)✓│ Hem arayüzü hem API katmanını tek     │
│   [x] Zod           (Kütüphane) ✓│ repoda birleştirir, SEO için idealdir.│
│   [x] Resend        (Servis)    ✓│                                       │
│   [ ] Stripe        (Servis)    ✓│ Doğrulama: ✅ Doğrulandı              │
│                                  │ npm    : next v15.x (9.2M/hf)         │
│                                  │ GitHub : vercel/next.js (⭐ 130k+)    │
└──────────────────────────────────┴───────────────────────────────────────┘
↑/↓ Gezin • Space Seç/Kaldır • R Önerilenlere Sıfırla • Enter Devam
```

---

## 🚀 GitHub'dan Tek Satır Kurulum

### Windows (PowerShell)
```powershell
irm https://raw.githubusercontent.com/Emiryorukks1/promptforge/main/install.ps1 | iex
```

### macOS / Linux
```bash
curl -fsSL https://raw.githubusercontent.com/Emiryorukks1/promptforge/main/install.sh | sh
```

### Doğrudan GitHub Reposundan npm / npx ile
```bash
# Global kurulum
npm install -g github:Emiryorukks1/promptforge

# Kurulumsuz anında çalıştırma
npx github:Emiryorukks1/promptforge --demo
```

---

## 💻 Kullanım ve Komutlar

```bash
pf                                # Sınırsız AI Mimar Sohbeti + sağda canlı Komut Rehberi
pf wizard                         # Hızlı 4 adımlı sihirbaz
pf commands                       # Tüm terminal ve sohbet komutlarını tek ekranda listeler
pf "kuaför randevu uygulaması"    # Fikirle doğrudan hızlı analizi başlatır
pf --voice                        # Çevrimdışı Whisper Small ile sesli komut / sesli fikir girişi
pf voice setup                    # Çevrimdışı Whisper Small modelini önceden indirir
pf hotkey start                   # Her yerden Ctrl+Alt+P ile sesli PromptForge açar (Windows)
pf hotkey stop                    # Global kısayol dinleyicisini kapatır
pf --demo                         # API anahtarı olmadan demo modunda açar
pf config                         # Gemini API anahtarı / Ollama / GitHub Token ayarla
pf config --show                  # Mevcut yapılandırmayı görüntüle
pf resume                         # Ara verdiğin projeyi (git + TODO + dosyalar) analiz edip devam promptu üretir
pf repos "kuaför randevu"         # Fikrine uygun popüler açık kaynak GitHub repolarını canlı ara
pf verify drizzle-orm             # Bir npm paketi veya GitHub reposunu doğrula
pf compare prisma drizzle-orm     # İki paketi yıldız/indirme/güncellik açısından karşılaştır
pf scan                           # Mevcut klasördeki package.json'ı tara, eksikleri öner
pf rules                          # Mevcut proje için AGENTS.md (AI kural dosyası) üret
pf --skill                        # Antigravity / Cursor / Claude Code için SKILL.md çıktısı ver
```

---

## 🏗️ Mimari

```mermaid
flowchart LR
    U["Terminal TUI (Ink / React)"] -->|"1. Fikir"| A["Core: analyzeIdea()"]
    A -->|"Structured JSON"| L["LLM Provider (Gemini / Ollama / Demo)"]
    A -->|"Paket adayları"| R["Registry: npm + GitHub API + Cache"]
    R -->|"⭐ Yıldız, sürüm, uyarı"| U
    U -->|"2. Seçimler + Mod"| G["Core: generatePromptOutput()"]
    G --> L
    L -->|"prompts/ + .env.example + AGENTS.md"| U
```

Detaylı mimari kararlar için [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) dosyasına göz atabilirsiniz.

---

## 🧪 Yerel Geliştirme

```bash
git clone https://github.com/Emiryorukks1/promptforge.git
cd promptforge
npm install
npm run dev -- --demo   # Geliştirme modunda çalıştır
npm test                # Vitest birim testleri
npm run typecheck       # TypeScript tip kontrolü
npm run build           # dist/cli.js üretim derlemesi
```

---

## 📄 Lisans

MIT © [Emirhan Yörük](https://github.com/Emiryorukks1)
