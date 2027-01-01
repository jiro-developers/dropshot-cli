#!/bin/sh
# Run the installer only after the shell has parsed the complete function.
install_dropshot() (
  set -eu
  if command -v dropshot >/dev/null 2>&1; then
    printf 'Already on PATH: %s\nUse your original package manager to upgrade.\n' "$(command -v dropshot)"
    exit 0
  fi

  if command -v brew >/dev/null 2>&1; then
    brew install jiro-developers/tap/dropshot </dev/null
    bin="$(brew --prefix)/bin/dropshot"
  else
    if ! command -v npm >/dev/null 2>&1 || ! node -e '
      const [major, minor, patch] = process.versions.node.split(".").map(Number)
      process.exit(major > 22 || (major === 22 && (minor > 22 || (minor === 22 && patch >= 3))) ? 0 : 1)
    '; then
      echo 'Install Homebrew or Node.js 22.22.3+ with npm, then try again.' >&2
      exit 1
    fi
    bin="$HOME/.local/bin/dropshot"
    if [ -e "$bin" ] || [ -L "$bin" ]; then
      printf 'Refusing to replace %s. Check your PATH.\n' "$bin" >&2
      exit 1
    fi
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    cd "$tmp"
    curl -qfsSL --proto '=https' --proto-redir '=https' \
      https://github.com/jiro-developers/dropshot-cli/releases/download/v0.1.0-rc.1/dropshot-cli-0.1.0-rc.1.tgz -o cli.tgz
    node -e '
      const hash = require("node:crypto").createHash("sha256").update(require("node:fs").readFileSync("cli.tgz")).digest("hex")
      if (hash !== "b15eeacff29c11a40c5a50a199e1c2f6685ede6bd4abe745fca20156300f4a9a") throw Error("Release checksum mismatch")
    '
    npm install --global --prefix "$HOME/.local" --ignore-scripts --no-audit --no-fund ./cli.tgz </dev/null
    if ! command -v dropshot >/dev/null 2>&1; then
      echo 'To use dropshot, run this in your shell and add it to your profile:'
      # Print the literal command for the parent shell.
      # shellcheck disable=SC2016
      echo 'export PATH="$HOME/.local/bin:$PATH"'
    fi
  fi
  "$bin" --version
  "$bin"
  echo 'Next: dropshot login'
)
install_dropshot
