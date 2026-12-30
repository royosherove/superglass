import type { PressParts } from '../../server/updatePress'
import type { Io } from '../io'
import { packageVersion } from '../paths'
import { installUpdate } from './install'
import { stoppingSaid, wayBack } from './installSaid'
import { planHere } from './planHere'
import { whyNot } from './planSaid'

/** What an open session of an agent needs, in one line of the page: the command says it at more length (`REFRESH` of ./installSaid.ts). */
export const OPEN_SESSION = 'Reconnect open agent sessions: /mcp in Claude Code, a new session elsewhere.'

/**
 * What the command line hands the server that it runs, so that a press in the page updates this copy by the plan
 * and the installer of the command `update`. Undefined where nothing starts a program: that server installs nothing.
 */
export function byPress({ installer: run, env, home, registry }: Pick<Io, 'installer' | 'env' | 'home' | 'registry'>): PressParts | undefined {
  if (run === undefined) return undefined
  // The app that runs is the server that is pressed: nobody is asked for it.
  const app = { url: '', health: async () => null, mine: () => false }
  return {
    plan: (latest) => planHere({ version: packageVersion(), latest, registry: registry?.address ?? null, run, env, home, app }),
    whyNot,
    install: (plan, { says, gone }) => installUpdate(plan, { says, run, env, gone }),
    refresh: OPEN_SESSION,
    stopping: stoppingSaid,
    back: wayBack,
  }
}
