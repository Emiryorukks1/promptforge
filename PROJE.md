# 🔨 PromptForge CLI (`pf`)

> **GitHub'dan tek komutla kurulan etkileşimli terminal (CLI / TUI) uygulaması.**
> Fikrini terminalde anlat → Doğrulanmış dil, framework ve kütüphaneleri klavyeyle seç → Hedef AI aracına hazır prompt'u ve kurulum komutlarını tek tuşla al.

---

## 📌 İçindekiler
1. [Proje Nedir?](#-proje-nedir)
2. [Neden Terminal (CLI / TUI) Uygulaması?](#-neden-terminal-cli--tui-uygulaması)
3. [Nasıl Çalışır?](#-nasıl-çalışır)
4. [Terminal Arayüzü (TUI) Önizlemesi](#-terminal-arayüzü-tui-önizlemesi)
5. [Komutlar ve Tek Satır Kurulum](#-komutlar-ve-tek-satır-kurulum)
6. [Yapay Zeka ve API Anahtarı Seçenekleri](#-yapay-zeka-ve-api-anahtarı-seçenekleri)
7. [Mimari ve Teknoloji Yığını](#-mimari-ve-teknoloji-yığını)
8. [Başlamadan Önce Gerekenler](#-başlamadan-önce-gerekenler)
9. [Proje Yapısı](#-proje-yapısı)
10. [Yol Haritası](#-yol-haritası)
11. [CV / Portfolyo Notları](#-cv--portfolyo-notları)

---

## 💡 Proje Nedir?

**PromptForge (`pf`)**, doğrudan terminalde çalışan ve GitHub/npm üzerinden tek komutla bilgisayara kurulan açık kaynaklı bir geliştirici aracıdır:

1. Kullanıcının yazdığı uygulama fikrini analiz eder ve eksik noktalar için **kısa netleştirici sorular** sorar.
2. Uygun **platform, dil, framework, veritabanı ve açık kaynak eklentileri** çift panelli bir terminal arayüzünde sunar.
3. Önerilen her paketi **GitHub ve npm API'leri üzerinden canlı doğrular** (uydurma paketleri eler; yıldız sayısı, son güncelleme tarihi ve lisansı gösterir).
4. Kullanıcının seçtiklerine göre **Antigravity, Cursor, Claude Code, Lovable** gibi araçlara özel **optimize edilmiş prompt** + **kurulum komutlarını** (`npm install ...`) üretir; panoya kopyalar veya klasöre `PROMPT.md` olarak kaydeder.

---

## 🖥️ Neden Terminal (CLI / TUI) Uygulaması?

- **Geliştiricinin doğal ortamı:** Kodu yazacağın klasörde terminali açıp `pf` yazarsın, çıkan `PROMPT.md` doğrudan proje klasörüne kaydedilir.
- **Tek komutla kurulum:** Sunucu masrafı yoktur; herkes GitHub veya `npx` üzerinden tek satırla kurup deneyebilir.
- **Ajanlarla doğrudan uyum (`pf --skill`):** AI kodlama ajanları bu aracı komut satırından doğrudan çağırabilir.
- **CV'de fark yaratır:** Klasik CRUD web siteleri yerine, modern bir çift panelli TUI (Ink + React) geliştirmek mühendislik açısından çok daha çarpıcıdır.

---

## ⚙️ Nasıl Çalışır?

```mermaid
flowchart LR
    A["1️⃣ pf 'uygulama fikri'"] --> B["2️⃣ Analiz + GitHub/npm Doğrulama"]
    B --> C["3️⃣ TUI'de Yön Tuşlarıyla Seçim"]
    C --> D["4️⃣ PROMPT.md Kaydet / Panoya Kopyala"]
```

---

## 🎨 Terminal Arayüzü (TUI) Önizlemesi

```text
┌─ PromptForge v0.1.0 ─────────────────────────────── [Mod: Gemini / Demo] ─┐
│ Adım 2/3: Teknoloji ve Eklentileri Seç (↑/↓ Gezin • Space Seç • Enter Devam)│
├──────────────────────────────────┬────────────────────────────────────────┤
│ KATEGORİLER & ÖNERİLER           │ DETAY & DOĞRULAMA                      │
│                                  │                                        │
│ ▸ [x] Next.js         (Framework)│ Next.js                                │
│   [ ] Astro           (Framework)│ Kategori : Framework                   │
│   [x] TypeScript      (Dil)      │ Neden?   : Hem arayüz hem API rotaları │
│   [x] Prisma          (ORM/DB)   │            tek projede toplanır.       │
│   [ ] Drizzle ORM     (ORM/DB)   │                                        │
│   [x] Stripe          (Ödeme)    │ Doğrulama: ✅ Doğrulandı               │
│   [ ] LemonSqueezy    (Ödeme)    │ GitHub   : vercel/next.js (⭐ 130k+)   │
│                                  │ npm      : next@15.x                   │
│                                  │ Lisans   : MIT • Güncel (3 gün önce)   │
└──────────────────────────────────┴────────────────────────────────────────┘
```

---

## 🚀 Komutlar ve GitHub'dan Tek Satır Kurulum

Proje GitHub hesabına yüklendikten sonra **hiçbir npm hesabı bile gerekmeden doğrudan GitHub üzerinden 3 farklı yolla** herkesin bilgisayarına kurulabilecek:

```powershell
# Yöntem 1: Windows PowerShell (Tek satır kurulum - GitHub Release'ten indirir ve PATH'e ekler)
irm https://raw.githubusercontent.com/Emiryorukks1/promptforge/main/install.ps1 | iex

# Yöntem 2: Doğrudan GitHub reposundan global kurulum (npm ile)
npm install -g github:Emiryorukks1/promptforge

# Yöntem 3: Hiç kurmadan doğrudan GitHub'dan anında çalıştırma
npx github:Emiryorukks1/promptforge
```

```bash
# macOS / Linux (Tek satır kurulum)
curl -fsSL https://raw.githubusercontent.com/Emiryorukks1/promptforge/main/install.sh | sh
```

### Günlük Kullanım Komutları

```bash
pf                                # Tam ekran etkileşimli sihirbazı başlatır
pf "kuaför randevu uygulaması"    # Fikirle doğrudan analiz başlatır
pf --voice                        # Çevrimdışı Whisper Small ile sesli komut / sesli fikir girişi
pf voice setup                    # Çevrimdışı Whisper Small modelini önceden indirir
pf hotkey start                   # Her yerden Ctrl+Alt+P ile sesli PromptForge açar (Windows)
pf hotkey stop                    # Global kısayol dinleyicisini durdurur
pf scan                           # Mevcut projedeki package.json'ı tarar, eksik/eskimiş paketleri bulur
pf compare prisma drizzle-orm     # İki paketi yıldız, haftalık indirme ve güncellik açısından karşılaştırır
pf rules                          # Seçilen stack için AGENTS.md / GEMINI.md / .cursorrules kural dosyası üretir
pf verify prisma                  # Tek bir paketi GitHub ve npm'den doğrular
pf config                         # Gemini API anahtarı / Ollama / dil ayarları
pf --demo                         # API anahtarı olmadan demo modunda açar
pf --skill                        # AI ajanları (Antigravity/Cursor/Claude) için SKILL.md çıktısı verir
```

---

## 🧠 Çoklu-YZ Orkestrasyonu (Multi-AI Playbook Özelliği)

Geliştiriciler gerçek hayatta tek bir yapay zeka kullanmak yerine her aşamada o işin en iyisini kullanır. PromptForge sonuç ekranında kullanıcıya **iki çıktı seçeneği** sunar:

1. **Tek Parça Master Prompt (`PROMPT.md`):** Tek bir AI aracında baştan sona gitmek isteyenler için.
2. **Aşama Aşama Çoklu-YZ Paketi (`prompts/` klasörü):** Projeyi 4 aşamaya böler, **hangi aşamada hangi YZ'nin neden kullanılması gerektiğini önerir** ve birbirine bağlanan ayrı promptlar üretir:
   - `01-architecture.md` → **Öneri:** *Claude / Gemini Pro / ChatGPT* (Mimari tasarım, veritabanı şeması ve uç durum planlaması)
   - `02-ui-design.md` → **Öneri:** *v0.dev / Lovable / Bolt* (Hızlı görsel arayüz ve Tailwind bileşen üretimi)
   - `03-backend-core.md` → **Öneri:** *Antigravity / Cursor / Claude Code* (Yerel dosya sistemi, terminal ve doğrulanmış GitHub/npm paketlerinin entegrasyonu)
   - `04-test-deploy.md` → **Öneri:** *Antigravity / Claude Code* (Birim testlerini terminalde çalıştırıp hataları otomatik düzeltme ve yayına alma)
   - **Ek Çıktılar:** Seçilen eklentilere göre hazır `.env.example` (API anahtarlarının nereden alınacağı linkleriyle) ve AI asistanının proje boyunca kurallardan sapmamasını sağlayan `AGENTS.md` kural dosyası!

---

## 🔑 Yapay Zeka ve API Anahtarı Seçenekleri

Uygulama **3 farklı modda** çalışacak şekilde tasarlandı:

| Mod | API Anahtarı Gerekir mi? | Nasıl Çalışır? |
|---|---|---|
| **1. Demo Modu (`--demo`)** | ❌ Hayır | Hazır örnek verilerle tüm TUI deneyimini çalıştırır. Hemen test etmek ve CV'den gelen ziyaretçiler için idealdir. |
| **2. Google Gemini API** | ✅ Ücretsiz anahtar | `aistudio.google.com` üzerinden kredi kartsız 1 dakikada alınır. `pf config` ile bir kez kaydedilir (`~/.promptforge/config.json`). |
| **3. Ollama (Yerel AI)** | ❌ Hayır | Bilgisayarda Ollama kuruluysa (`llama3`, `qwen2.5-coder` vb.) tamamen çevrimdışı ve ücretsiz çalışır. |

---

## 🏗️ Mimari ve Teknoloji Yığını

| Katman | Teknoloji | Neden? |
|---|---|---|
| Dil & Çalışma Ortamı | **TypeScript + Node.js** | Tip güvenliği ve `npx` ekosistemiyle kolay dağıtım |
| Terminal Arayüzü (TUI) | **Ink (React for CLIs)** | Claude Code ve Gemini CLI'ın kullandığı modern çift panelli TUI altyapısı |
| CLI Argümanları | **Commander** | Alt komutlar (`config`, `verify`, `--skill`, `--demo`) |
| Şema Doğrulama | **Zod** | LLM'den dönen JSON çıktısını sıkı şekilde doğrulamak |
| LLM İstemcisi | **`@google/genai` + Ollama HTTP** | Ücretsiz bulut veya yerel LLM desteği |
| Paket Doğrulama | **GitHub REST API + npm Registry API** | Halüsinasyon (uydurma paket) engelleme + 24 saatlik yerel önbellek |
| Derleme & Paketleme | **tsup** | Hızlı, tek dosya çalışabilir CLI çıktısı |
| Test & CI | **Vitest + GitHub Actions** | Otomatik birim testleri ve yeşil CI rozeti |

---

## ✅ Başlamadan Önce Gerekenler

Bilgisayarındaki mevcut durum kontrol edildi:
- ✅ **Node.js:** `v24.15.0` (Kurulu)
- ✅ **npm:** `11.12.1` (Kurulu)
- ✅ **Git:** `2.53.0` (Kurulu)

**Ek olarak yapabileceklerin (başlamak için zorunlu değil):**
1. **GitHub hesabı:** Projeyi yayınlamak ve tek satır kurulum linkinin çalışması için gerekli.
2. **Ücretsiz Gemini API anahtarı (isteğe bağlı):** https://aistudio.google.com → *"Get API key"* → *"Create API key"*. (Almasan bile `--demo` moduyla hemen geliştirip kullanabiliriz.)
3. **npm hesabı (isteğe bağlı):** İleride herkesin `npx promptforge` yazarak çalıştırabilmesi için ücretsiz `npmjs.com` hesabı.

---

## 📁 Proje Yapısı (Planlanan)

```text
AIPROMPT/
├── src/
│   ├── cli.tsx               # Komut satırı giriş noktası (pf, pf config, pf verify, pf --skill)
│   ├── core/
│   │   ├── schema.ts         # Zod veri şemaları
│   │   ├── config.ts         # ~/.promptforge/config.json yönetimi
│   │   ├── llm.ts            # Gemini + Ollama + Demo sağlayıcıları
│   │   ├── prompts.ts        # Sistem talimatları
│   │   ├── registry.ts       # GitHub + npm doğrulama ve yerel önbellek
│   │   └── demo.ts           # Anahtarsız demo verileri
│   └── tui/
│       ├── App.tsx           # Adım yöneticisi
│       ├── IdeaStep.tsx      # 1. Adım: Fikir girişi
│       ├── QuestionsStep.tsx # Netleştirici sorular
│       ├── SelectionStep.tsx # 2. Adım: Çift panelli teknoloji/eklenti seçici
│       └── ResultStep.tsx    # 3. Adım: Prompt önizleme, kopyalama ve PROMPT.md kaydetme
├── tests/                    # Vitest birim testleri
├── install.ps1               # Windows tek satır kurulum betiği
├── install.sh                # macOS/Linux tek satır kurulum betiği
├── .github/workflows/ci.yml  # GitHub Actions otomatik test/build
├── package.json
├── README.md
└── PROJE.md                  # Bu dosya
```

---

## 🗺️ Yol Haritası

| Faz | İçerik | Çıktı |
|---|---|---|
| **Faz 1** | CLI altyapısı (`commander`), çekirdek şema, GitHub/npm doğrulama, çift panelli Ink TUI ve Demo modu | Terminalde çalışan `pf` aracı |
| **Faz 2** | Gemini API ve yerel Ollama entegrasyonu + `pf config` | Gerçek AI analizi ve prompt üretimi |
| **Faz 3** | `pf --skill` desteği, `install.ps1` / `install.sh` tek satır kurulum betikleri, Vitest testleri ve GitHub Actions | Tek komutla kurulabilir açık kaynak paket |
| **Faz 4** | GitHub Release ve `npmjs.com` yayını (`npx promptforge`) + ekran kaydı GIF'li `README.md` | CV'ye eklenmeye hazır bitmiş ürün |

---

## 🎯 CV / Portfolyo Notları

**Bu proje hangi mühendislik becerilerini gösteriyor?**
- **Modern TUI / CLI Mimarisi:** React/Ink ile etkileşimli, klavye odaklı çift panelli terminal uygulaması geliştirme.
- **Halüsinasyon Engelleme (Grounding):** LLM çıktısını `zod` şemasıyla sınırlandırıp GitHub ve npm REST API'leriyle doğrulama.
- **Çoklu LLM Sağlayıcı Tasarımı (Provider Pattern):** Bulut (Gemini), yerel (Ollama) ve çevrimdışı (Demo) modları tek arayüz altında soyutlama.
- **Dağıtım ve DevEx:** Çapraz platform kurulum betikleri (`install.ps1`, `install.sh`), `npx` paketlemesi, yerel önbellekleme ve ajan entegrasyonu (`--skill`).

**CV'ye eklenecek örnek satır:**
> **PromptForge (`pf`)** — Uygulama fikirlerini analiz edip GitHub/npm üzerinden doğrulanmış teknoloji önerileri ve optimize edilmiş AI promptları üreten etkileşimli terminal (TUI) aracı. *TypeScript, Node.js, Ink (React CLI), Gemini/Ollama API, Zod, Vitest, GitHub Actions.*

---

<sub>Son güncelleme: 20 Aralık 2026</sub>
