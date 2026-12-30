import type { Exit } from '../../server/agent/process'
import { startProgram } from '../../server/agent/process'

/**
 * Runs one program to its end: from a list of arguments that no shell reads, in a folder, with the environment
 * that it is handed and nothing more, and no longer than a bound. A program that is not done by then, or whose
 * run is called off, is ended with everything that it started.
 */

export interface ProgramRun {
  /** The program, by its whole path. */
  file: string
  args: readonly string[]
  cwd: string
  env: NodeJS.ProcessEnv
  /** The most time that it has, in milliseconds. */
  ms: number
  /** Calls the run off. */
  gone?: AbortSignal
  /** How long the program has to end by itself once it is asked to, in milliseconds. Where nothing is said: what every program of the app has. */
  endsWithin?: number
}

export interface Ended {
  /** How it ended: by itself, at its bound of time, called off, or it never started. */
  by: 'itself' | 'time' | 'called-off' | 'not-started'
  /** Null where no code was given: a signal ended it, or it never started. */
  code: number | null
  /** The first of what it wrote to standard output. */
  out: string
  /** The last of what it wrote to standard error. */
  tail: string
}

export type RunProgram = (run: ProgramRun) => Promise<Ended>

/** The most letters that are kept of each of the two. */
export const KEPT_MOST = 16_384

export const runProgram: RunProgram = async ({ file, args, cwd, env, ms, gone, endsWithin }) => {
  if (gone?.aborted === true) return { by: 'called-off', code: null, out: '', tail: '' }
  const program = startProgram(file, args, { cwd, env, killAfter: endsWithin })
  let [out, tail] = ['', '']
  program.onOutput((text) => {
    if (out.length < KEPT_MOST) out = (out + text).slice(0, KEPT_MOST)
  })
  program.onErrorOutput((text) => {
    tail = (tail + text).slice(-KEPT_MOST)
  })
  let by: Ended['by'] = 'itself'
  const end = (why: Ended['by']) => (): void => {
    if (by === 'itself') by = why
    program.kill()
  }
  const calledOff = end('called-off')
  const bound = setTimeout(end('time'), ms)
  gone?.addEventListener('abort', calledOff, { once: true })
  // Where this process itself ends first, the program is not left running.
  process.once('exit', program.killNow)
  let exit: Exit
  try {
    exit = await program.exited
  } finally {
    clearTimeout(bound)
    gone?.removeEventListener('abort', calledOff)
    process.off('exit', program.killNow)
  }
  return { by: exit.error === undefined ? by : 'not-started', code: exit.code, out, tail }
}
