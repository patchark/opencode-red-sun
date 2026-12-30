import { Plugin } from "@opencode/plugin/tui"
import { createEffect, createRoot, on } from "solid-js"
import { fileURLToPath } from "node:url"
import { AudioPlayer, isDeepSeekSelection, modelSelectionKey } from "./core"

const DEFAULT_SOUND = fileURLToPath(new URL("./red-sun-in-the-sky.mp3", import.meta.url))
// During TUI startup the model catalog can arrive after plugin setup. Ignore that
// initial undefined -> default-model hydration so launching on DeepSeek is quiet.
const HYDRATION_GRACE_MS = 5_000

export default Plugin.define({
  id: "red-sun-in-the-sky",
  setup(context) {
    const configured = context.options.sound
    const soundPath = typeof configured === "string" && configured.trim() ? configured : DEFAULT_SOUND

    let warned = false
    const player = new AudioPlayer(soundPath, (message) => {
      if (warned) return
      warned = true
      context.ui.toast.show({
        title: "Red Sun in the Sky",
        message,
        variant: "warning",
        duration: 8_000,
      })
    })

    const activatedAt = Date.now()
    let previousKey = modelSelectionKey(context.ui.model.current())

    const disposeRoot = createRoot((dispose) => {
      createEffect(
        on(
          () => modelSelectionKey(context.ui.model.current()),
          (key) => {
            if (key === previousKey) return
            const hydrating = previousKey === undefined && Date.now() - activatedAt < HYDRATION_GRACE_MS
            previousKey = key

            // A new pick (including switching away from DeepSeek) replaces the old clip.
            player.stop()
            if (hydrating || !isDeepSeekSelection(key)) return
            player.play()
          },
          { defer: true },
        ),
      )
      return dispose
    })

    return () => {
      disposeRoot()
      player.stop()
    }
  },
})
