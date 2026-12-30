import { onDisk } from '../host/installed'
import { packageRoot, skillDir } from '../paths'
import { askGit } from './gitAsked'
import { planOf } from './plan'
import type { Plan, PlanFacts } from './plan'
import type { RunProgram } from './programRun'

/** What a plan for the copy that runs is made from, where the rest is read from this process. */
export interface PlanHere extends Pick<PlanFacts, 'latest' | 'registry' | 'home' | 'app'> {
  /** The version that runs. */
  version: string
  /** What starts git for a copy in a repository. Undefined where nothing starts a program. */
  run: RunProgram | undefined
  env: NodeJS.ProcessEnv
}

/** The plan of an update of the copy that this process runs: the command `update` and the server that a page asks make the same one. */
export function planHere({ version, run, env, ...facts }: PlanHere): Promise<Plan> {
  return planOf({
    ...facts,
    copy: { version, root: packageRoot(), skill: skillDir() },
    node: onDisk(process.execPath),
    windows: process.platform === 'win32',
    uncommitted: run && askGit(run, env),
    asRoot: process.getuid?.() === 0,
  })
}
