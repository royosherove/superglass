import { variableValue, variableWritten } from '../../src/api/variables.mjs'
import { NAME, NPM_PACKAGE } from '../../src/name.mjs'
import type { Outcome } from '../command'
import { EXIT } from '../errors'
import type { Installed } from '../host/installed'
import type { Io } from '../io'
import { REGISTRY, askLatest } from './ask'
import { updateWay } from './line'
import { newerThan } from './version'

/**
 * The check for a newer version: asks the registry once, and says what came of it in words and as one object.
 *
 * - It asks whom the streams name (`Io.registry`). Handed nobody, it dials nothing and says that no answer came.
 * - With the variable NO_UPDATE_CHECK set, and not to 0, it asks nobody, whoever it is handed.
 * - Of the answer it says one version, which the asker read strictly, and no other text.
 * - It writes no file and starts no program.
 */

/** What `update --check --json` prints. One fact has the key that `version --json` gives it. */
export interface Checked {
  /** The name under which the app is published. */
  package: string
  /** The version of this copy. */
  version: string
  /** How this copy came here. */
  installed: Installed
  check: 'on' | 'off'
  /** Why the check is off: the variable is set. */
  why?: 'variable'
  /** Null where nothing was to be asked. */
  state: 'unknown' | 'current' | 'newer' | null
  latest: string | null
  /** The moment of the request, or null where none was made. */
  asked: string | null
  /** The host that was asked, or would be. */
  registry: string
  /** The command that updates this copy, where a newer version is out and one command does it. */
  line: string | null
  /** The folder that the command is typed in, where it works in that folder alone. */
  folder?: string
}

export interface CheckParts {
  io: Pick<Io, 'env' | 'err' | 'registry'>
  /** The answer goes to a program: nothing is said on standard error. */
  json: boolean
  /** This copy: its version, how it came here and where it lies. */
  copy: { version: string; installed: Installed; root: string }
  now?: () => Date
}

/** The host of the registry of npm, as a sentence and a page name it. */
export const REGISTRY_HOST = new URL(REGISTRY).host

/** Set, and not to 0: as the variable that keeps the browser shut is read. */
function switchedOff(env: Io['env']): boolean {
  const value = variableValue(env, 'NO_UPDATE_CHECK')
  return value !== undefined && value !== '' && value !== '0'
}

export async function checkForNewer({ io, json, copy, now = () => new Date() }: CheckParts): Promise<Outcome> {
  const { version, installed } = copy
  const registry = io.registry === undefined ? REGISTRY_HOST : new URL(io.registry.address).host
  const nothing = { state: null, latest: null, asked: null, registry, line: null }
  const said = (rest: Omit<Checked, 'package' | 'version' | 'installed'>): Checked => ({ package: NPM_PACKAGE, version, installed, ...rest })
  if (switchedOff(io.env)) return { json: said({ check: 'off', why: 'variable', ...nothing }), text: `${variableWritten('NO_UPDATE_CHECK')} is set: nothing was asked.` }

  // Whom it asks and what is said before the request is made. A program reads the host as a key of the object.
  if (io.registry !== undefined && !json) io.err(`Asking ${registry} for the latest version of ${NPM_PACKAGE}.`)
  const asked = io.registry === undefined ? null : now().toISOString()
  const latest = await askLatest({ address: io.registry?.address, dial: io.registry?.dial })
  const state = latest.state === 'known' ? newerThan({ installed: version, latest: latest.version }) : 'unknown'
  // Every way of getting no answer is one state, and the sentence does not say which.
  if (latest.state === 'unknown' || state === 'unknown') return { json: said({ check: 'on', ...nothing, state: 'unknown', asked }), text: `${registry} did not answer.`, exit: EXIT.unavailable }
  if (state === 'current') return { json: said({ check: 'on', ...nothing, state, latest: latest.version, asked }), text: `${NAME.display} ${version} is the newest.` }

  const way = updateWay({ installed, version: latest.version, root: copy.root })
  return {
    json: said({ check: 'on', state, latest: latest.version, asked, registry, line: way.line, ...(way.folder === undefined ? {} : { folder: way.folder }) }),
    text: [`${NAME.display} ${latest.version} is out. You have ${version}.`, way.says, ...(way.line === null ? [] : [way.line])].join('\n'),
  }
}
