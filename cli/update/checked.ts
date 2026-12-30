import { NPM_PACKAGE } from '../../src/name.mjs'
import type { Installed } from '../host/installed'
import { updateWay } from './line'
import { newerThan } from './version'
import { newsBetween } from './whatsNew'
import type { ReleaseNews } from './whatsNew'

/**
 * The one object that says whether a newer version is out: what `update --check --json` prints. Whoever says
 * it makes it here, from what they know. It asks nobody and reads nothing.
 */

/**
 * Why nothing is asked: the variable is set; `--no-update-check` was typed; CI is set; the server listens beyond
 * this computer; the server is a hosted one; a program started the server for its own use; the copy was not
 * installed by npm. The command knows the first alone: the others are a server's.
 */
export type WhyOff = 'variable' | 'flag' | 'ci' | 'listening' | 'hosted' | 'program' | 'installed'

/** What `update --check --json` prints. One fact has the key that `version --json` gives it. */
export interface Checked {
  /** The name under which the app is published. */
  package: string
  /** The version of this copy. */
  version: string
  /** How this copy came here. */
  installed: Installed
  check: 'on' | 'off'
  /** Why the check is off. */
  why?: WhyOff
  /** Null where nothing was to be asked. */
  state: 'unknown' | 'current' | 'newer' | null
  latest: string | null
  /** The moment of the request, or null where none was made. */
  asked: string | null
  /** The host that was asked, or would be. Null where nobody was handed to ask. */
  registry: string | null
  /** The command that updates this copy, where a newer version is out and one command does it. */
  line: string | null
  /** What is new in each release that this copy does not have yet, the newest first. Empty where none is known. */
  whatsNew: ReleaseNews[]
  /** The folder that the command is typed in, where it works in that folder alone. */
  folder?: string
}

/** What the object is made from. */
export interface CheckedFacts {
  /** This copy: its version and how it came here. Where it lies is handed only by who may name a folder of the disk. */
  copy: { version: string; installed: Installed; root?: string }
  /** Why nothing is asked. Unset where the check is on. */
  off?: WhyOff
  /** The version that the registry named, as the asker read it. Null where none came. */
  latest: string | null
  /** What the registry said is new in the last releases, as the asker read it. Unset where it said nothing. */
  whatsNew?: readonly ReleaseNews[]
  /** The moment of the request, or null where none was made. */
  asked: string | null
  registry: string | null
}

export function checkedOf({ copy, off, latest, whatsNew = [], asked, registry }: CheckedFacts): Checked {
  const { version, installed, root } = copy
  const head = { package: NPM_PACKAGE, version, installed }
  if (off !== undefined) return { ...head, check: 'off', why: off, state: null, latest: null, asked: null, registry, line: null, whatsNew: [] }
  // Every way of getting no answer is one state, and so is an answer that cannot be held against this copy.
  const state = latest === null ? 'unknown' : newerThan({ installed: version, latest })
  if (latest === null || state !== 'newer') return { ...head, check: 'on', state, latest: state === 'current' ? latest : null, asked, registry, line: null, whatsNew: [] }
  // The command does not turn on where the copy lies; the folder that it is typed in does.
  const way = updateWay({ installed, version: latest, root: root ?? '' })
  return { ...head, check: 'on', state, latest, asked, registry, line: way.line, whatsNew: newsBetween(whatsNew, { installed: version, latest }), ...(root === undefined || way.folder === undefined ? {} : { folder: way.folder }) }
}
