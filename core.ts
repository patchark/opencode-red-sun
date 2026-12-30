import { spawn, type ChildProcess } from "node:child_process"
import { existsSync } from "node:fs"
import path from "node:path"

export type ModelSelection = {
  readonly providerID?: string
  readonly modelID?: string
}

/** Stable identity for a model pick. Variant changes intentionally do not change it. */
export function modelSelectionKey(model: ModelSelection | undefined): string | undefined {
  if (!model?.providerID || !model.modelID) return undefined
  return `${model.providerID}/${model.modelID}`
}

/** Matches DeepSeek under any provider (deepseek, OpenRouter, Vercel, OpenCode Go, ...). */
export function isDeepSeekSelection(key: string | undefined): boolean {
  return typeof key === "string" && key.toLowerCase().includes("deepseek")
}

export type PlaybackCommand = {
  readonly command: string
  readonly args: readonly string[]
}

export type PlaybackEnvironment = {
  readonly platform?: NodeJS.Platform
  readonly env?: NodeJS.ProcessEnv
  readonly exists?: (file: string) => boolean
}

function executableOnPath(name: string, env: NodeJS.ProcessEnv, exists: (file: string) => boolean): boolean {
  return (env.PATH ?? "")
    .split(path.delimiter)
    .some((directory) => directory.length > 0 && exists(path.join(directory, name)))
}

/**
 * Pick a native audio command. `RED_SUN_PLAYER` overrides it with an executable
 * that accepts the audio file as its final argument (useful for tests or custom
 * players).
 */
export function resolvePlaybackCommand(
  envInput: PlaybackEnvironment = {},
): PlaybackCommand | undefined {
  const platform = envInput.platform ?? process.platform
  const env = envInput.env ?? process.env
  const exists = envInput.exists ?? existsSync

  const override = env.RED_SUN_PLAYER?.trim()
  if (override) return { command: override, args: [] }

  if (platform === "darwin") {
    return { command: exists("/usr/bin/afplay") ? "/usr/bin/afplay" : "afplay", args: [] }
  }

  if (platform === "linux") {
    if (executableOnPath("ffplay", env, exists)) {
      return { command: "ffplay", args: ["-nodisp", "-autoexit", "-loglevel", "quiet"] }
    }
    if (executableOnPath("mpv", env, exists)) {
      return { command: "mpv", args: ["--no-video", "--really-quiet"] }
    }
    if (executableOnPath("mpg123", env, exists)) {
      return { command: "mpg123", args: ["-q"] }
    }
  }

  return undefined
}

/** One-shot audio player: starting a new clip stops the previous one. */
export class AudioPlayer {
  private child: ChildProcess | undefined

  constructor(
    private readonly soundPath: string,
    private readonly onError: (message: string) => void,
    private readonly env: NodeJS.ProcessEnv = process.env,
  ) {}

  play(): boolean {
    this.stop()

    if (!existsSync(this.soundPath)) {
      this.onError(`Audio file not found: ${this.soundPath}`)
      return false
    }

    const launch = resolvePlaybackCommand({ env: this.env })
    if (!launch) {
      this.onError("No supported audio player found. Set RED_SUN_PLAYER to an audio executable.")
      return false
    }

    let child: ChildProcess
    try {
      child = spawn(launch.command, [...launch.args, this.soundPath], { stdio: "ignore" })
    } catch (error) {
      this.onError(`Could not start ${launch.command}: ${errorMessage(error)}`)
      return false
    }

    this.child = child
    child.once("error", (error) => {
      if (this.child === child) this.child = undefined
      this.onError(`Could not play with ${launch.command}: ${error.message}`)
    })
    child.once("exit", () => {
      if (this.child === child) this.child = undefined
    })
    return true
  }

  stop(): void {
    const child = this.child
    this.child = undefined
    if (!child || child.exitCode !== null || child.signalCode !== null) return
    try {
      child.kill("SIGTERM")
    } catch {
      // The player may have exited between the check and the signal.
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
