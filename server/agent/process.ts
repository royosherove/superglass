import { spawn } from 'node:child_process'
import { withoutKeys } from './harnesses'

/**
 * Starting an agent harness, and stopping it for good.
 *
 * A harness is started from an argument array, never through a shell, so nothing in an argument is ever
 * interpreted: a message that reads `$(rm -rf ~)` is a message. On macOS and Linux it gets a process group of
 * its own, which is what lets `kill` take down everything it started (the MCP server, sub-agents) in one go;
 * on Windows `taskkill /T` does the same by walking the tree.
 */

export interface Exit {
  /** Null when a signal ended it, or when it never started. */
  code: number | null
  signal: NodeJS.Signals | null
  /** Set when the program could not be started at all (not found, not allowed). */
  error?: Error
}

export interface RunningProgram {
  pid: number | undefined
  /** What it writes, as text. */
  onOutput: (listener: (chunk: string) => void) => void
  onErrorOutput: (listener: (chunk: string) => void) => void
  /** Ends the program and everything it started: asked once, forced after `killAfter`. Safe to call twice: it is not asked again. */
  kill: () => void
  /** Ends all of it this instant, without asking: for when this process itself is on its way out. */
  killNow: () => void
  /** Settles when the program has ended or could not start. Never rejects. */
  exited: Promise<Exit>
}

export interface StartOptions {
  cwd: string
  env: NodeJS.ProcessEnv
  /** Written to its standard input, which is then closed. */
  stdin?: string
  /** How long this program gets to end by itself after being asked, in milliseconds: `KILL_AFTER_MS` where nothing is said. */
  killAfter?: number
}

/** How long a program gets to end by itself after being asked, before it is forced. */
export const KILL_AFTER_MS = 2000
/** How long to wait for its output to close once it has exited (something it started may still hold it). */
const CLOSE_AFTER_MS = 1500

/**
 * The environment of a program that is started in the folder `cwd`: `PWD` names that folder, as a shell that
 * went there would have set it, and there is no `OLDPWD`. The server's own two name the folder the server was
 * started in and the one it was in before: a program that asks its environment where it stands is told the
 * folder it does stand in. Windows keeps no such variable: there the environment is the one that was handed.
 */
export function standingIn(cwd: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): NodeJS.ProcessEnv {
  if (platform === 'win32') return env
  const { OLDPWD: _before, ...rest } = env
  return { ...rest, PWD: cwd }
}

export function startProgram(program: string, args: readonly string[], options: StartOptions): RunningProgram {
  const posix = process.platform !== 'win32'
  const child = spawn(program, [...args], {
    // The working folder, and what the environment says of it: one value, here.
    cwd: options.cwd,
    env: standingIn(options.cwd, options.env),
    shell: false,
    // A process group of its own, so the whole tree can be signalled at once.
    detached: posix,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  })
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')

  let ended = false
  let force: ReturnType<typeof setTimeout> | null = null

  const signalTree = (signal: NodeJS.Signals): void => {
    const pid = child.pid
    if (pid === undefined) return
    try {
      if (posix) process.kill(-pid, signal)
      else spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, env: withoutKeys(process.env) }).on('error', () => undefined)
    } catch {
      // Nothing left to signal.
    }
  }

  const kill = (): void => {
    if (ended || force) return
    // Windows can only force: a program that was given a time of its own is left to finish in it.
    if (posix || options.killAfter === undefined) signalTree('SIGTERM')
    force = setTimeout(() => signalTree('SIGKILL'), options.killAfter ?? KILL_AFTER_MS)
    force.unref()
  }

  const exited = new Promise<Exit>((resolve) => {
    let settled = false
    const settle = (exit: Exit): void => {
      if (settled) return
      settled = true
      ended = true
      resolve(exit)
    }
    child.once('error', (error) => {
      if (force) clearTimeout(force)
      settle({ code: null, signal: null, error })
    })
    child.once('exit', (code, signal) => {
      // Whatever it left behind in its group goes with it: asked now, forced shortly after.
      signalTree('SIGTERM')
      if (force) clearTimeout(force)
      const sweep = setTimeout(() => signalTree('SIGKILL'), KILL_AFTER_MS)
      sweep.unref()
      const late = setTimeout(() => settle({ code, signal }), CLOSE_AFTER_MS)
      late.unref()
      child.once('close', () => {
        clearTimeout(late)
        settle({ code, signal })
      })
    })
  })

  // A program that ends without reading its input must not take the server down with an EPIPE.
  child.stdin.on('error', () => undefined)
  child.stdin.end(options.stdin ?? '')

  return {
    pid: child.pid,
    onOutput: (listener) => {
      child.stdout.on('data', listener)
    },
    onErrorOutput: (listener) => {
      child.stderr.on('data', listener)
    },
    kill,
    killNow: () => signalTree('SIGKILL'),
    exited,
  }
}
