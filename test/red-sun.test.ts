import { afterEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { createSignal } from "solid-js"
import { isDeepSeekSelection, modelSelectionKey, resolvePlaybackCommand } from "../core.ts"
import plugin from "../tui.tsx"

type Selection = { providerID: string; modelID: string; variant?: string } | undefined

const cleanupFns: Array<() => void> = []
const originalPlayer = process.env.RED_SUN_PLAYER
const originalLog = process.env.RED_SUN_LOG

afterEach(() => {
  while (cleanupFns.length > 0) cleanupFns.pop()!()
  if (originalPlayer === undefined) delete process.env.RED_SUN_PLAYER
  else process.env.RED_SUN_PLAYER = originalPlayer
  if (originalLog === undefined) delete process.env.RED_SUN_LOG
  else process.env.RED_SUN_LOG = originalLog
})

function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "red-sun-test-"))
  cleanupFns.push(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

/** Fake player: logs its PID and audio path, then sleeps until the plugin kills it. */
function installFakePlayer(): string {
  const dir = tempDir()
  const log = path.join(dir, "player.log")
  const player = path.join(dir, "fake-player.sh")
  writeFileSync(player, `#!/bin/sh\nprintf 'start %s %s\\n' "$$" "$1" >> "$RED_SUN_LOG"\nexec sleep 30\n`)
  chmodSync(player, 0o755)
  writeFileSync(log, "")
  process.env.RED_SUN_PLAYER = player
  process.env.RED_SUN_LOG = log
  return log
}

function starts(log: string): Array<{ pid: number; file: string }> {
  if (!existsSync(log)) return []
  return readFileSync(log, "utf8")
    .split("\n")
    .filter((line) => line.startsWith("start "))
    .map((line) => {
      const [, pid, file] = line.split(" ")
      return { pid: Number(pid), file }
    })
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function waitFor(condition: () => boolean, timeoutMs = 2_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for condition")
    await Bun.sleep(10)
  }
}

function activate(context: any): () => void {
  const cleanup = plugin.setup(context)
  if (typeof cleanup !== "function") throw new Error("Expected plugin.setup to return a cleanup function")
  return cleanup
}

function makeContext(initial: Selection, options: Record<string, unknown> = {}) {
  const [selection, setSelection] = createSignal<Selection>(initial)
  const toasts: Array<{ title?: string; message: string; variant?: string }> = []
  const context = {
    options,
    ui: {
      model: {
        current: () => {
          const current = selection()
          return current ? { ...current } : undefined
        },
      },
      toast: {
        show: (toast: { title?: string; message: string; variant?: string }) => {
          toasts.push(toast)
        },
      },
    },
  }
  return { context: context as any, setSelection, toasts }
}

describe("selection helpers", () => {
  test("builds a stable key from provider and model, ignoring variant", () => {
    expect(modelSelectionKey(undefined)).toBeUndefined()
    expect(modelSelectionKey({ providerID: "openrouter" })).toBeUndefined()
    expect(modelSelectionKey({ providerID: "openrouter", modelID: "deepseek/deepseek-v4.1-flash" })).toBe(
      "openrouter/deepseek/deepseek-v4.1-flash",
    )
  })

  test("matches DeepSeek in the provider or the model ID, case-insensitively", () => {
    expect(isDeepSeekSelection("deepseek/deepseek-chat")).toBe(true)
    expect(isDeepSeekSelection("openrouter/deepseek/deepseek-v4.1-flash")).toBe(true)
    expect(isDeepSeekSelection("vercel/DeepSeek-R1")).toBe(true)
    expect(isDeepSeekSelection("opencode-go/~deepseek/deepseek-flash-latest")).toBe(true)
    expect(isDeepSeekSelection("openai/gpt-5")).toBe(false)
    expect(isDeepSeekSelection(undefined)).toBe(false)
  })

  test("resolves an audio command per platform and honours RED_SUN_PLAYER", () => {
    const none = () => false
    const all = () => true

    expect(resolvePlaybackCommand({ platform: "darwin", env: {}, exists: none })).toEqual({
      command: "afplay",
      args: [],
    })
    expect(
      resolvePlaybackCommand({ platform: "darwin", env: { RED_SUN_PLAYER: "/custom/player" }, exists: all }),
    ).toEqual({ command: "/custom/player", args: [] })
    expect(
      resolvePlaybackCommand({ platform: "linux", env: { PATH: "/usr/bin" }, exists: all }),
    ).toEqual({ command: "ffplay", args: ["-nodisp", "-autoexit", "-loglevel", "quiet"] })
    expect(
      resolvePlaybackCommand({
        platform: "linux",
        env: { PATH: "/usr/bin" },
        exists: (file) => file.endsWith("/mpv"),
      }),
    ).toEqual({ command: "mpv", args: ["--no-video", "--really-quiet"] })
    expect(resolvePlaybackCommand({ platform: "freebsd", env: {}, exists: none })).toBeUndefined()
  })
})

describe("audio selection effect", () => {
  test("plays only when DeepSeek is newly selected, then keeps the baseline quiet", async () => {
    const log = installFakePlayer()
    const { context, setSelection } = makeContext({ providerID: "sqrd", modelID: "gpt-6-astra" })

    const cleanup = activate(context)
    cleanupFns.push(cleanup)

    await Bun.sleep(40)
    expect(starts(log)).toEqual([])

    setSelection({ providerID: "opencode-go", modelID: "deepseek-v4.1-flash" })
    await waitFor(() => starts(log).length === 1)
    expect(starts(log)[0]!.file.endsWith("red-sun-in-the-sky.mp3")).toBe(true)

    // Changing only the variant is not a new model pick.
    setSelection({ providerID: "opencode-go", modelID: "deepseek-v4.1-flash", variant: "high" })
    await Bun.sleep(40)
    expect(starts(log).length).toBe(1)

    // Choosing the same model again does not retrigger.
    setSelection({ providerID: "opencode-go", modelID: "deepseek-v4.1-flash", variant: "high" })
    await Bun.sleep(40)
    expect(starts(log).length).toBe(1)
  })

  test("launching with DeepSeek already selected stays quiet, then plays on the next DeepSeek pick", async () => {
    const log = installFakePlayer()
    const { context, setSelection } = makeContext({ providerID: "vercel", modelID: "deepseek/deepseek-v4.1-flash" })

    const cleanup = activate(context)
    cleanupFns.push(cleanup)
    await Bun.sleep(80)
    expect(starts(log)).toEqual([])

    setSelection({ providerID: "openai", modelID: "gpt-5" })
    await Bun.sleep(40)
    setSelection({ providerID: "vercel", modelID: "deepseek/deepseek-v4-pro" })
    await waitFor(() => starts(log).length === 1)
    expect(starts(log)[0]!.file.endsWith("red-sun-in-the-sky.mp3")).toBe(true)
  })

  test("stops the clip when leaving DeepSeek and replaces it when choosing another DeepSeek model", async () => {
    const log = installFakePlayer()
    const { context, setSelection } = makeContext({ providerID: "openai", modelID: "gpt-5" })

    const cleanup = activate(context)
    cleanupFns.push(cleanup)
    await Bun.sleep(40)

    setSelection({ providerID: "openrouter", modelID: "deepseek/deepseek-v4.1-flash" })
    await waitFor(() => starts(log).length === 1)
    const first = starts(log)[0]!
    expect(isAlive(first.pid)).toBe(true)

    setSelection({ providerID: "openrouter", modelID: "deepseek/deepseek-v4-pro" })
    await waitFor(() => starts(log).length === 2)
    const second = starts(log)[1]!
    expect(second.pid).not.toBe(first.pid)
    await waitFor(() => !isAlive(first.pid))
    expect(isAlive(second.pid)).toBe(true)

    setSelection({ providerID: "openai", modelID: "gpt-5" })
    await waitFor(() => !isAlive(second.pid))
    expect(starts(log).length).toBe(2)
  })

  test("kills an in-flight clip on plugin cleanup", async () => {
    const log = installFakePlayer()
    const { context, setSelection } = makeContext({ providerID: "openai", modelID: "gpt-5" })

    const cleanup = activate(context)
    await Bun.sleep(40)
    setSelection({ providerID: "vercel", modelID: "deepseek/deepseek-v4.1-flash" })
    await waitFor(() => starts(log).length === 1)
    const pid = starts(log)[0]!.pid
    expect(isAlive(pid)).toBe(true)

    cleanup()
    await waitFor(() => !isAlive(pid))
  })

  test("does not play during the startup undefined -> DeepSeek hydration, but plays a later pick", async () => {
    const log = installFakePlayer()
    const { context, setSelection } = makeContext(undefined)

    const cleanup = activate(context)
    cleanupFns.push(cleanup)
    await Bun.sleep(40)

    // Simulates the model catalog arriving after setup and restoring a DeepSeek default.
    setSelection({ providerID: "opencode", modelID: "deepseek-v4.1-flash-free" })
    await Bun.sleep(80)
    expect(starts(log)).toEqual([])

    setSelection({ providerID: "openai", modelID: "gpt-5" })
    await Bun.sleep(40)
    setSelection({ providerID: "opencode", modelID: "deepseek-v4.1-flash-free" })
    await waitFor(() => starts(log).length === 1)
  })

  test("warns once and stays quiet when the audio file is missing", async () => {
    const { context, setSelection, toasts } = makeContext(
      { providerID: "openai", modelID: "gpt-5" },
      { sound: "/definitely/missing/red-sun.mp3" },
    )

    const cleanup = activate(context)
    cleanupFns.push(cleanup)
    await Bun.sleep(40)

    setSelection({ providerID: "deepseek", modelID: "deepseek-chat" })
    await waitFor(() => toasts.length === 1)
    expect(toasts[0]!.variant).toBe("warning")
    expect(toasts[0]!.message).toContain("Audio file not found")

    setSelection({ providerID: "openai", modelID: "gpt-5" })
    setSelection({ providerID: "deepseek", modelID: "deepseek-chat" })
    await Bun.sleep(60)
    expect(toasts.length).toBe(1)
  })
})

describe("audio asset", () => {
  test("ships the 20-second MP3 beside the plugin", () => {
    const file = path.join(import.meta.dir, "..", "red-sun-in-the-sky.mp3")
    expect(existsSync(file)).toBe(true)
    const bytes = readFileSync(file)
    expect(bytes.subarray(0, 3).toString()).toBe("ID3")
    expect(bytes.byteLength).toBeGreaterThan(100_000)
  })
})
