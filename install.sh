#!/usr/bin/env sh
# PromptForge CLI (pf) — macOS / Linux One-Line Installer
# Usage: curl -fsSL https://raw.githubusercontent.com/Emiryorukks1/promptforge/main/install.sh | sh

set -eu

REPO="Emiryorukks1/promptforge"
INSTALL_DIR="$HOME/.promptforge/app"
BIN_DIR="$HOME/.promptforge/bin"

printf "\n  PromptForge CLI (pf) kurulumu baslatiliyor...\n\n"

if ! command -v node >/dev/null 2>&1; then
  printf "  [HATA] Node.js 18+ bulunamadi. Lutfen https://nodejs.org adresinden yukleyin.\n" >&2
  exit 1
fi

NODE_MAJOR=$(node -v | sed 's/^v//' | cut -d. -f1)
if [ "$NODE_MAJOR" -lt 18 ]; then
  printf "  [HATA] Node.js 18+ gerekiyor (mevcut: %s).\n" "$(node -v)" >&2
  exit 1
fi

INSTALLED_FROM_RELEASE=0
DOWNLOAD_URL=$(curl -fsSL -H "User-Agent: promptforge-installer" \
  "https://api.github.com/repos/$REPO/releases/latest" 2>/dev/null \
  | grep -o 'https://[^"]*promptforge-bundle\.tar\.gz' | head -n 1 || true)

if [ -n "$DOWNLOAD_URL" ]; then
  printf "  -> GitHub Release paketi indiriliyor...\n"
  TMP_TAR=$(mktemp)
  if curl -fsSL "$DOWNLOAD_URL" -o "$TMP_TAR"; then
    rm -rf "$INSTALL_DIR"
    mkdir -p "$INSTALL_DIR" "$BIN_DIR"
    tar -xzf "$TMP_TAR" -C "$INSTALL_DIR"
    rm -f "$TMP_TAR"

    cat > "$BIN_DIR/pf" <<EOF
#!/usr/bin/env sh
exec node "$INSTALL_DIR/dist/cli.js" "\$@"
EOF
    chmod +x "$BIN_DIR/pf"
    cp "$BIN_DIR/pf" "$BIN_DIR/promptforge"
    chmod +x "$BIN_DIR/promptforge"

    INSTALLED_FROM_RELEASE=1
    printf "  -> PATH'e eklemek icin shell profilinize (or. ~/.zshrc veya ~/.bashrc) su satiri ekleyin:\n"
    printf "     export PATH=\"\$HOME/.promptforge/bin:\$PATH\"\n"
  fi
fi

if [ "$INSTALLED_FROM_RELEASE" -eq 0 ]; then
  printf "  -> Dogrudan GitHub reposundan npm ile kuruluyor (github:%s)...\n" "$REPO"
  npm install -g "github:$REPO"
fi

printf "\n  [OK] PromptForge kuruldu!\n"
printf "    pf --demo          # Hemen demo modunda calistir\n"
printf "    pf config          # Gemini API anahtari veya Ollama ayarla\n\n"
