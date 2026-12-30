import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Checked } from '../cli/update/checked'
import type { InstallEnd, InstallStep } from '../cli/update/install'
import type { Plan } from '../cli/update/plan'
import { showBare } from '../src/api/fields'
import { NAME } from '../src/name.mjs'
import { handOverWords, STOP_SIGNALS } from './handOver'
import type { HandOverEnd, Laid } from './handOver'
import { pressRefusal } from './ownPage'
import type { PressRefusal } from './ownPage'

/**
 * The press of Update and restart, on the side of the server: whether one is possible, what it runs, and how far
 * it is.
 *
 * - Only the app's own page on this computer can press (`pressRefusal`), and only for the version that the server
 *   keeps as the latest: a request names that version, and no word of it goes any further.
 * - The plan of this copy (`cli/update/plan.ts`) says whether it can be installed. It is made when the server
 *   learns of a newer version and kept, so that saying how things stand reads the memory, and it is made anew at
 *   every press.
 * - A press is answered first, and one whose answer does not leave begins nothing. Once that answer is closed the update begins: the installer of the command line
 *   lays the version, and the server hands its port over to it (./handOver.ts).
 * - Each step goes out to the pages, and the end of one that failed is kept for whoever loads a page later.
 * - A server that stops ends the installer, and waits until it has looked how the copy stands. While it waits, each
 *   further signal is answered in the log and ends nothing.
 * - How an update ended that did not go on to the new version is one line of the log, the last one of a server that stops.
 */

/** What a server is handed so that a press can install (cli/update/byPress.ts). Without it there is no press. */
export interface PressParts {
  /** The plan of an update of the copy that runs to a version. */
  plan: (latest: string) => Promise<Plan>
  /** Why a plan is not carried out; null where its line can be typed. */
  whyNot: (plan: Plan) => string | null
  /** Carries out a plan: `says` hears each step, and `gone` calls it off. */
  install: (plan: Plan, how: { says: (step: InstallStep) => void; gone: AbortSignal }) => Promise<InstallEnd>
  /** What an open session of an agent needs before it has the tools of the version that was installed. */
  refresh: string
  /** What is said to a signal that stops the server in a step of the installer, the first one or one after it. */
  stopping: (step: InstallStep, again: boolean) => string
  /** What leads back to the version that a plan replaced: the words, and the line to type under them. */
  back: (plan: Plan) => { says: string; line: string | null }
}

/** The steps of a press: those of the installer, then the restart. */
export type PressStep = InstallStep | 'restarting'

/** How an update by a press stands. */
export type PressSaid =
  /** A press would begin one. */
  | { state: 'ready' }
  /** None is possible here: why, in a sentence where one helps, and the line to type in its place, where there is one. */
  | { state: 'refused'; says: string | null; line: string | null }
  /** One is under way. `then`: what a person is told once the new version runs. */
  | { state: 'running'; version: string; step: PressStep; then?: string[] }
  /** One failed, and the server goes on: what happened, the line to type where there is one, and whether a press may try again. */
  | { state: 'failed'; version: string; says: string; line: string | null; again: boolean }

/** The steps in which nothing of the copy that runs is touched yet. */
const BEFORE_IT_LAYS: readonly PressStep[] = ['waiting', 'fetching', 'proving']

/** The most bytes of a press: it names one version. */
export const PRESS_MOST_BYTES = 1024
/** How long the answer to a press has to leave, in milliseconds: it is some bytes, and waits only behind another answer of its connection. */
export const ANSWER_LEAVES_WITHIN_MS = 10_000

export const pressWords = {
  needs: {
    'needs-this-computer': `This server answers other computers too, or this request came from one: ${NAME.display} is updated only from the computer the server runs on.`,
    'needs-the-app': `${NAME.display} is updated by a press in the app that this server serves, and by no other page or program. In a terminal, type: ${NAME.command} update`,
  } satisfies Record<PressRefusal, string>,
  body: 'Send { "version": "<the version that GET /api/update names as the latest>" }.',
  notLatest: 'That is not the newest version that this server knows of. Load the page again.',
  /** Before the sentence of why the server did not restart, where the new version is installed already. */
  installed: (version: string, runs: string): string => `${NAME.display} ${showBare(version)} is installed, but ${showBare(runs)} still runs.`,
  /** In the log of a server that was stopped when the new version was laid already. */
  laid: (version: string): string => `${NAME.display} ${showBare(version)} is installed, and the copy is whole: it runs from the next start on.`,
  notLeft: 'The answer to the press did not reach the page, so nothing was begun. Nothing was changed.',
  unforeseen: 'The update stopped at an error that was not foreseen. The log of the server says more.',
} as const

export interface PressDeps {
  parts: PressParts | undefined
  /** What the server knows of a newer version. */
  check: () => Checked
  /** Why this server is never handed over: how it was started. */
  standing: () => string | null
  /** The server answers this computer alone. */
  thisComputerOnly: () => boolean
  /** Why no update can begin now (`RunningServer.whyNotUpdated`). */
  whyNotUpdated: () => string | null
  /** The version of the files on the disk. */
  filesVersion: () => string | null
  update: (install: () => Promise<Laid>) => Promise<HandOverEnd>
  /** An agent's tools asked this server since it started: its session keeps the tools of the version that runs. */
  agentCame: () => boolean
  /** Hands a step on to the pages. */
  tell: (press: PressSaid) => void
  send: (res: ServerResponse, status: number, body: unknown) => void
  readJson: (req: IncomingMessage, limit: number, says: string) => Promise<unknown>
  fail: (status: number, message: string) => never
}

export interface UpdatePress {
  /** Makes the plan for a version that the server has just learnt of. */
  prepare: (latest: string) => Promise<void>
  /** How an update by a press stands; undefined where no newer version is known or nothing installs. */
  says: () => PressSaid | undefined
  /** Whether the files of the app are being replaced, or were and the new version does not answer yet. */
  laying: () => boolean
  /** The answer to a press. */
  press: (req: IncomingMessage, res: ServerResponse) => Promise<void>
  /** Calls off what is under way and waits for its end. */
  close: () => Promise<void>
}

/** Whether an answer is closed within its time, by whichever side. One that is not is cut off. */
function closedInTime(res: ServerResponse): Promise<boolean> {
  if (res.closed) return Promise.resolve(true)
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(false)
      res.destroy()
    }, ANSWER_LEAVES_WITHIN_MS)
    res.once('close', () => {
      clearTimeout(timer)
      resolve(true)
    })
  })
}

export function updatePress({ parts, check, standing, thisComputerOnly, whyNotUpdated, filesVersion, update, agentCame, tell, send, readJson, fail }: PressDeps): UpdatePress {
  let plan: Plan | null = null
  /** The press that is under way, or the end of one that failed. */
  let now: Extract<PressSaid, { state: 'running' | 'failed' }> | null = null
  /** A press is being answered or carried out. */
  let taken = false
  let working: Promise<void> = Promise.resolve()
  const closing = new AbortController()

  const planned = async (by: PressParts, latest: string): Promise<Plan> => (plan = await by.plan(latest))

  const refusedBy = ({ whyNot }: PressParts, made: Plan, line: string | null): PressSaid => ({
    state: 'refused',
    // How a copy was installed is what the line itself follows from.
    says: made.because === 'not-global' ? null : whyNot(made),
    line: made.because === 'other-tool' ? null : (made.workspace?.line ?? line),
  })

  const says = (): PressSaid | undefined => {
    const { state, latest, line } = check()
    if (now?.state === 'running') return now
    if (parts === undefined || state !== 'newer' || latest === null) return undefined
    if (now?.version === latest) return now
    if (plan === null || plan.to !== latest) return undefined
    const never = standing()
    if (never !== null) return { state: 'refused', says: never, line }
    return plan.does === 'install' || filesVersion() === latest ? { state: 'ready' } : refusedBy(parts, plan, line)
  }

  const goesOn = (next: NonNullable<typeof now>): void => {
    now = next
    tell(next)
  }

  /** Installs a version and hands the port over to it. `made` is null where its files are laid already. */
  const carriedOut = async (by: PressParts, version: string, made: Plan | null): Promise<void> => {
    const step = (at: PressStep, then: string[] = []): void => goesOn({ state: 'running', version, step: at, ...(then.length > 0 && { then }) })
    let failure: Extract<InstallEnd, { state: 'failed' }> | undefined
    let laid = false
    const install = async (): Promise<Laid> => {
      const end = made && (await by.install(made, { says: step, gone: closing.signal }))
      if (end?.state === 'failed') {
        failure = end
        return { says: end.says }
      }
      laid = true
      const skills = (end?.skills ?? []).flatMap(({ line }) => line ?? [])
      step('restarting', [...skills, ...(agentCame() ? [by.refresh] : [])])
      return { version }
    }
    const end = await update(install).catch((error: unknown): HandOverEnd => {
      console.error(error)
      return { state: 'stayed', says: pressWords.unforeseen }
    })
    if (end.state === 'taken') return
    // Where the new version is there and does not run, a person can go back. A restart that was only put off needs no way back.
    const back = plan !== null && [handOverWords.notReady(version), handOverWords.late(version)].includes(end.says) ? by.back(plan) : null
    const line = failure?.repair ?? back?.line ?? null
    const why = laid ? [pressWords.installed(version, check().version), end.says, ...(back?.line ? [back.says] : [])].join(' ') : end.says
    console.error(laid && closing.signal.aborted ? pressWords.laid(version) : line === null ? why : `${why} ${line}`)
    goesOn({
      state: 'failed',
      version,
      says: why,
      line,
      again: failure === undefined || failure.changed === 'nothing',
    })
  }

  return {
    prepare: async (latest) => {
      if (parts === undefined) return
      // A plan that cannot be made leaves the page with the line that it has.
      await planned(parts, latest).catch(() => (plan = null))
    },
    says,
    laying: () => now?.state === 'running' && !BEFORE_IT_LAYS.includes(now.step),
    press: async (req, res) => {
      const notPressed = pressRefusal(req, thisComputerOnly())
      if (notPressed !== null) {
        req.resume()
        return fail(403, pressWords.needs[notPressed])
      }
      const body = await readJson(req, PRESS_MOST_BYTES, pressWords.body)
      const asked = typeof body === 'object' && body !== null ? (body as { version?: unknown }).version : undefined
      if (typeof asked !== 'string') return fail(400, pressWords.body)
      const { state, latest } = check()
      if (parts === undefined || state !== 'newer' || latest === null || asked !== latest) return fail(409, pressWords.notLatest)
      const busy = taken ? handOverWords.underWay : whyNotUpdated()
      if (busy !== null) return fail(409, busy)
      taken = true
      let begins = false
      try {
        const made = filesVersion() === latest ? null : await planned(parts, latest)
        // The plan took a moment, in which work may have begun or the server been told to stop.
        const since = closing.signal.aborted ? handOverWords.closed : whyNotUpdated()
        if (since !== null) return fail(409, since)
        if (made !== null && made.does !== 'install') return fail(409, parts.whyNot(made) ?? pressWords.notLatest)
        begins = true
        goesOn({ state: 'running', version: latest, step: made === null ? 'restarting' : 'waiting' })
        // The update begins once this answer is closed: a request that is under way would hold the port.
        working = closedInTime(res)
          .then((left) => (left ? carriedOut(parts, latest, made) : goesOn({ state: 'failed', version: latest, says: pressWords.notLeft, line: null, again: true })))
          .finally(() => (taken = false))
        send(res, 202, now)
      } finally {
        if (!begins) taken = false
      }
    },
    close: async () => {
      closing.abort()
      if (!taken) return
      const say = (again: boolean): void => {
        if (now?.state === 'running' && now.step !== 'restarting') console.error(parts?.stopping(now.step, again))
      }
      say(false)
      const again = (): void => say(true)
      for (const signal of STOP_SIGNALS) process.on(signal, again)
      try {
        await working
      } finally {
        for (const signal of STOP_SIGNALS) process.off(signal, again)
      }
    },
  }
}
