import { whereFrom } from '../../server/agent/place'
import { variableValue } from '../../src/api/variables.mjs'
import type { Installed } from '../host/installed'
import type { WhyOff } from './checked'

/**
 * The question that a server asks by itself: whether it asks at all, and how often. It reads no environment,
 * no disk and no clock of its own, and takes in no code that can ask: every fact is handed in.
 */

/** How long a server waits after one question before it asks again, in milliseconds: one day. */
export const DAY_MS = 24 * 60 * 60 * 1000

/**
 * How long a server waits after it listens before its first question, in milliseconds: one minute. A server that
 * is closed sooner has asked nothing, so one that is started again and again within a minute asks nobody.
 */
export const FIRST_MS = 60 * 1000

/** The variable that switches every such question off is set, and not to 0: as the variable that keeps the browser shut is read. */
export function switchedOff(env: NodeJS.ProcessEnv): boolean {
  const value = variableValue(env, 'NO_UPDATE_CHECK')
  return value !== undefined && value !== '' && value !== '0'
}

/** What decides whether a server asks by itself. */
export interface ServerFacts {
  /** How the copy that runs the server came here. */
  installed: Installed
  /** `--no-update-check` was typed. */
  flag: boolean
  /** The environment that the server is started in. */
  env: NodeJS.ProcessEnv
  /** The host that the server is told to listen on, as it was given. None given is this computer alone. */
  host: string | undefined
  /** The program that started the server for its own use, as the server is told it. */
  startedBy: string | undefined
  /** False for a server that a program starts with no agents, for one job of its own. */
  agents: boolean | undefined
}

/**
 * The hosts on which a server listens for this computer alone: none given, and these three, written so. The list
 * is closed: any other host, and any other spelling of these, is taken to reach beyond this computer.
 */
const THIS_COMPUTER: ReadonlyArray<string | undefined> = [undefined, '127.0.0.1', 'localhost', '::1']

/** The copies that npm installed: one command of npm updates them. */
const BY_NPM: readonly Installed[] = ['global', 'local', 'npx']

/**
 * Whether a server asks by itself for a newer release, and why not: the first line of this table that holds.
 * A person's own switch is said first. Only a copy that npm installed, which a person started on this computer
 * alone, asks.
 */
export function asksByItself({ installed, flag, env, host, startedBy, agents }: ServerFacts): { asks: true } | { asks: false; why: WhyOff } {
  const table: Array<[why: WhyOff, holds: boolean]> = [
    ['variable', switchedOff(env)],
    ['flag', flag],
    ['ci', (env.CI ?? '') !== ''],
    ['listening', !THIS_COMPUTER.includes(host)],
    ['hosted', whereFrom(env).place === 'hosted'],
    ['program', startedBy !== undefined || agents === false],
    ['installed', !BY_NPM.includes(installed)],
  ]
  const [why] = table.find(([, holds]) => holds) ?? []
  return why === undefined ? { asks: true } : { asks: false, why }
}
