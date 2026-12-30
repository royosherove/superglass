import { variableWritten } from '../../src/api/variables.mjs'
import { NAME, NPM_PACKAGE } from '../../src/name.mjs'
import type { Outcome } from '../command'
import { EXIT } from '../errors'
import type { Installed } from '../host/installed'
import type { Io } from '../io'
import { REGISTRY, askLatest } from './ask'
import type { Latest } from './ask'
import { checkedOf } from './checked'
import { switchedOff } from './daily'
import { updateWay } from './line'
import type { ReleaseNews } from './whatsNew'

/**
 * The check for a newer version: asks the registry once, and says what came of it in words and as one object.
 *
 * - It asks whom the streams name (`Io.registry`). Handed nobody, it dials nothing, says so and names no host.
 * - With the variable NO_UPDATE_CHECK set, and not to 0, it asks nobody, whoever it is handed.
 * - Of the answer it says one version and what is new up to it, which the asker read strictly, and no other text.
 * - What it says as one object is made by `checkedOf`, as for everyone who says it.
 * - It writes no file and starts no program.
 */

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

/** The host that the streams name to ask, as a sentence and the object name it. Null where they name nobody. */
export function hostOf(registry: Io['registry']): string | null {
  return registry === undefined ? null : new URL(registry.address).host
}

/** The one question, of whom the streams name: handed nobody, it dials nothing. `gone` ends it early. */
export function askerOf(registry: Io['registry']): (gone?: AbortSignal) => Promise<Latest> {
  return (gone) => askLatest({ address: registry?.address, dial: registry?.dial, gone })
}

/** What is new, in a block for each release with an empty line before it and after the last: no line at all where nothing is known. */
function newsLines(whatsNew: readonly ReleaseNews[]): string[] {
  if (whatsNew.length === 0) return []
  return [...whatsNew.flatMap(({ version, lines }) => ['', `What is new in ${version}:`, ...lines.map((line) => `- ${line}`)]), '']
}

export async function checkForNewer({ io, json, copy, now = () => new Date() }: CheckParts): Promise<Outcome> {
  const registry = hostOf(io.registry)
  if (switchedOff(io.env)) return { json: checkedOf({ copy, off: 'variable', latest: null, asked: null, registry }), text: `${variableWritten('NO_UPDATE_CHECK')} is set: nothing was asked.` }

  // Whom it asks and what is said before the request is made. A program reads the host as a key of the object.
  if (io.registry !== undefined && !json) io.err(`Asking ${registry} for the latest version of ${NPM_PACKAGE}.`)
  const asked = io.registry === undefined ? null : now().toISOString()
  const latest = await askerOf(io.registry)()
  const newest = latest.state === 'known' ? latest.version : null
  const checked = checkedOf({ copy, latest: newest, whatsNew: latest.state === 'known' ? latest.whatsNew : undefined, asked, registry })
  if (checked.state === 'current') return { json: checked, text: `${NAME.display} ${copy.version} is the newest.` }
  // The sentence does not say which way no answer came.
  if (checked.state !== 'newer' || newest === null) return { json: checked, text: registry === null ? 'Nothing was asked: this run was handed no registry.' : `${registry} did not answer.`, exit: EXIT.unavailable }

  const way = updateWay({ installed: copy.installed, version: newest, root: copy.root })
  return { json: checked, text: [`${NAME.display} ${newest} is out. You have ${copy.version}.`, ...newsLines(checked.whatsNew), way.says, ...(way.line === null ? [] : [way.line])].join('\n') }
}
