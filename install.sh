#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
TARGET="$CONFIG_DIR/plugins/red-sun-in-the-sky"

mkdir -p "$TARGET"
install -m 0644 tui.tsx core.ts red-sun-in-the-sky.mp3 "$TARGET/"

printf 'Installed red-sun-in-the-sky into %s\n' "$TARGET"
printf 'OpenCode TUI picks it up automatically. Reopen the TUI if it was already running.\n'
