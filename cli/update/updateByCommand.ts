import { existsSync } from 'node:fs'
import path from 'node:path'
import { typedLine } from '../ask'
import type { Outcome } from '../command'
import { EXIT } from '../errors'
import type { Io } from '../io'
import type { Checked } from './checked'
import { installUpdate } from './install'
import type { InstallEnd, InstallStep } from './install'
import { beforeSaid, endSaid, NOTHING_WAS_INSTALLED, QUESTION, REFRESH, stepSaid, stoppingSaid } from './installSaid'
import type { Because, Plan } from './plan'
import { appFirst, whyNot } from './planSaid'

/**
 * `superglass update`: from the answer of the check to an installed version. It asks once before it begins,
 * unless a yes was typed with the command, and begins only where the plan says that the app installs it and no
 * app of this copy runs.
 */

export interface ByCommand {
  io: Io
  json: boolean
  /** A yes was typed with the command. */
  yes: boolean
  /** What the check answered. */
  said: Outcome
  /** Makes the plan, anew at every call. */
  planned: () => Promise<Plan>
  windows?: boolean
}

/** What `--json` has beside the keys of the check. */
type Updated =
  | { state: 'nothing' }
  | { state: 'refused'; because: Because | 'check-off' | 'app-runs' | 'said-no'; says: string }
  | (Extract<InstallEnd, { state: 'installed' }> & { picturesLost: boolean; refresh: string })
  | Extract<InstallEnd, { state: 'failed' }>

/** The signals by which a person or the system ends a command: Ctrl+C, a terminal that closes, a request to end. */
const ENDS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

/** What is written to a terminal that has closed fails, and an error that nobody listens to ends the process at once, and npm with it. */
const unheard = (): void => undefined

/** Runs a piece of work that such a signal calls off instead of ending this process in the middle of it. `heard` is told of every one, and whether it was called off before (`again`): a second one ends nothing. */
async function calledOffBySignal<T>(heard: (again: boolean) => void, work: (gone: AbortSignal) => Promise<T>): Promise<T> {
  const off = new AbortController()
  const end = (): void => {
    const again = off.signal.aborted
    off.abort()
    heard(again)
  }
  for (const signal of ENDS) process.on(signal, end)
  // They stay to the end of the process: the last lines are written after the work.
  for (const to of [process.stdout, process.stderr]) if (!to.listeners('error').includes(unheard)) to.on('error', unheard)
  try {
    return await work(off.signal)
  } finally {
    for (const signal of ENDS) process.off(signal, end)
  }
}

export async function updateByCommand({ io, json, yes, said, planned, windows = process.platform === 'win32' }: ByCommand): Promise<Outcome> {
  const checked = said.json as Checked
  const answer = (update: Updated, text: string, exit: Outcome['exit'], plan?: Plan): Outcome => ({ json: { ...checked, ...(plan === undefined ? {} : { plan }), update }, text, exit })
  if (checked.check === 'off') return answer({ state: 'refused', because: 'check-off', says: said.text }, `${said.text} ${NOTHING_WAS_INSTALLED}`, EXIT.refused)
  if (checked.state !== 'newer') return answer({ state: 'nothing' }, said.text, said.exit ?? EXIT.ok)

  const [isOut = '', ...way] = said.text.split('\n')
  /** What a person types instead: in a workspace the line of the tool that keeps it, and none where the reason names the tool. */
  const instead = ({ because, workspace }: Plan): string[] => (because === 'other-tool' ? [] : workspace === null ? way : [...way.slice(0, -1), workspace.line])
  /** Why this plan is not installed, where it is not. */
  const refused = (plan: Plan): Outcome | null => {
    const why = whyNot(plan)
    if (why !== null) return answer({ state: 'refused', because: plan.because!, says: why }, [isOut, why, ...instead(plan)].join('\n'), EXIT.refused, plan)
    if (plan.app === null) return null
    const first = appFirst(plan.app, io.env)
    return answer({ state: 'refused', because: 'app-runs', says: first.join('\n') }, [isOut, ...first].join('\n'), EXIT.refused, plan)
  }

  let plan = await planned()
  const before = refused(plan)
  if (before !== null) return before
  if (!json) io.err(`${isOut}\n${beforeSaid(plan)}`)
  if (!yes) {
    io.err(QUESTION)
    if ((await typedLine()).trim().toLowerCase() !== 'y') return answer({ state: 'refused', because: 'said-no', says: NOTHING_WAS_INSTALLED }, NOTHING_WAS_INSTALLED, EXIT.refused, plan)
    // A person may answer much later: an app may run by now, or the copy may be another.
    plan = await planned()
    const since = refused(plan)
    if (since !== null) return since
  }
  if (io.installer === undefined) {
    const says = `This run was handed nothing that installs. ${NOTHING_WAS_INSTALLED}`
    return answer({ state: 'failed', at: 'waiting', changed: 'nothing', says, repair: null }, says, EXIT.unavailable, plan)
  }

  const run = io.installer
  const pictures = path.join(plan.root, 'node_modules', 'playwright-core')
  const hadPictures = existsSync(pictures)
  let at: InstallStep = 'waiting'
  const says = (step: InstallStep): void => {
    at = step
    if (!json) for (const line of stepSaid(step, plan, windows)) io.err(line)
  }
  const end = await calledOffBySignal(
    (again) => (json ? undefined : io.err(stoppingSaid(at, again))),
    (gone) => installUpdate(plan, { says, run, env: io.env, gone, windows }),
  )
  const picturesLost = end.state === 'installed' && hadPictures && !existsSync(pictures)
  return answer(end.state === 'installed' ? { ...end, picturesLost, refresh: REFRESH } : end, endSaid(end, plan, picturesLost), end.state === 'installed' ? EXIT.ok : EXIT.failed, plan)
}
