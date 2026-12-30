# Red Sun in the Sky — OpenCode plugin

TUI plugin for OpenCode 2 that plays a 20-second clip of **Red Sun in the Sky** whenever a DeepSeek model is selected in the model picker.

Reference: <https://youtu.be/OjNpRbNdR7E>

## Demo

<video controls width="100%" src="https://raw.githubusercontent.com/patchark/opencode-red-sun/main/opencode-red-sky.mp4">
  <a href="https://raw.githubusercontent.com/patchark/opencode-red-sun/main/opencode-red-sky.mp4">Watch opencode-red-sky.mp4</a>
</video>

If the player does not load, [watch opencode-red-sky.mp4 directly](opencode-red-sky.mp4).

## Creator's note

This is purely a joke. It is also, genuinely, a tribute to DeepSeek and the Chinese models that have greatly helped me sort out things other models couldn't.

— [Anatoli Nicolae](https://github.com/anatolinicolae)

## Behaviour

- Watches the prompt's selected model reactively through `context.ui.model.current()`.
- A model counts as DeepSeek when its provider ID or model ID contains `deepseek` (case-insensitive), so `deepseek/...`, `openrouter/deepseek/...`, `vercel/deepseek/...`, `opencode-go/deepseek-...`, and `opencode/deepseek-...` all match.
- The clip plays on a real pick: model picker, recent-model cycle (`F2`), favorite cycle, or agent switch.
- Selecting the same model again or changing only its variant does not replay the clip.
- Leaving DeepSeek stops the clip early; picking a different DeepSeek model restarts it.
- Launching the TUI with DeepSeek already selected stays quiet.
- Missing audio or a missing player shows one warning toast instead of crashing the TUI.

## Install

```sh
git clone https://github.com/patchark/opencode-red-sun.git
cd opencode-red-sun
./install.sh
```

This copies `tui.tsx`, `core.ts`, and `red-sun-in-the-sky.mp3` to:

```text
~/.config/opencode/plugins/red-sun-in-the-sky/
```

OpenCode auto-discovers TUI plugins in that directory, so no `opencode.json` change is needed. Reopen the TUI if it was already running when the plugin was installed.

Manual installation: copy those three files into any directory under `~/.config/opencode/plugins/` (or `.opencode/plugins/` in a project).

## Requirements

- OpenCode 2 (built and tested against `v2.7.0`).
- Audio player:
  - macOS: `afplay` (built in)
  - Linux: `ffplay`, `mpv`, or `mpg123`
  - Custom: set `RED_SUN_PLAYER=/path/to/executable`; the plugin appends the MP3 path as the last argument.

## Configuration

Default audio path:

```text
<plugin directory>/red-sun-in-the-sky.mp3
```

Override the file through plugin options when loading the directory explicitly:

```jsonc
{
  "plugins": [
    {
      "package": "./plugins/red-sun-in-the-sky",
      "options": {
        "sound": "/absolute/path/to/clip.mp3"
      }
    }
  ]
}
```

## Development

```sh
bun install
bun run test
bun run typecheck
```

`tui.tsx` registers the reactive model watcher. `core.ts` holds model matching and the audio player. The MP3 is the 1.0–21.0 second excerpt of the linked video, encoded at 128 kbps with short fade-in/out.

## Disable

Remove the installed directory:

```sh
rm -rf ~/.config/opencode/plugins/red-sun-in-the-sky
```
