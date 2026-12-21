#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.local/bin:$PATH"
mkdir -p "$HOME/.local/bin"

echo "==> Selecting Node version from .nvmrc..."
if [ -s "/usr/local/share/nvm/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "/usr/local/share/nvm/nvm.sh"
  nvm install 22 >/dev/null 2>&1 || true
  nvm alias default 22 >/dev/null 2>&1 || true
  nvm use 22
fi

echo "==> Ensuring Antigravity CLI (agy) is installed..."
if ! command -v agy >/dev/null 2>&1; then
  curl -fsSL https://antigravity.google/cli/install.sh | bash
else
  echo "    agy already installed: $(command -v agy)"
fi

echo "==> Ensuring Claude CLI (claude) is installed..."
if ! command -v claude >/dev/null 2>&1; then
  curl -fsSL https://claude.ai/install.sh | bash
else
  echo "    claude already installed: $(command -v claude)"
fi

echo "==> Ensuring Firebase CLI (firebase-tools@15) is installed..."
if ! command -v firebase >/dev/null 2>&1; then
  npm install -g firebase-tools@15
else
  echo "    firebase already installed: $(firebase --version)"
fi

echo "==> Ensuring ripgrep, fd-find, and shellcheck are installed..."
if command -v apt-get >/dev/null 2>&1; then
  MISSING_APT=()
  command -v rg >/dev/null 2>&1 || MISSING_APT+=(ripgrep)
  command -v fdfind >/dev/null 2>&1 || command -v fd >/dev/null 2>&1 || MISSING_APT+=(fd-find)
  command -v shellcheck >/dev/null 2>&1 || MISSING_APT+=(shellcheck)
  if [ "${#MISSING_APT[@]}" -gt 0 ]; then
    sudo apt-get update -qq
    sudo apt-get install -y -qq "${MISSING_APT[@]}"
  fi
fi
if command -v fdfind >/dev/null 2>&1 && ! command -v fd >/dev/null 2>&1; then
  ln -sf "$(command -v fdfind)" "$HOME/.local/bin/fd"
fi

echo "==> Ensuring actionlint is installed..."
if ! command -v actionlint >/dev/null 2>&1; then
  bash <(curl -fsSL https://raw.githubusercontent.com/rhysd/actionlint/main/scripts/download-actionlint.bash) latest "$HOME/.local/bin"
else
  echo "    actionlint already installed: $(actionlint -version | head -n 1)"
fi

echo "==> Verifying CLI installations..."
node -v
agy --version
claude --version || true
firebase --version
rg --version | head -n 1
fd --version
shellcheck --version | grep '^version:'
actionlint -version | head -n 1

echo "==> Installing workspace and isolated package npm dependencies..."
npm install
npm --prefix functions install
npm --prefix functions-ops install
npm --prefix apps/ops/e2e install
npm --prefix apps/docs install
