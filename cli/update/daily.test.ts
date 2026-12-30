import { describe, expect, it } from 'vitest'
import { variableNames, variableWritten } from '../../src/api/variables.mjs'
import type { Installed } from '../host/installed'
import { asksByItself, HOUR_MS, FIRST_MS, switchedOff } from './daily'
import type { ServerFacts } from './daily'

/** Whether a server asks by itself for a newer release: every fact is handed in, and no case reads this process's environment. */

const OFF = variableWritten('NO_UPDATE_CHECK')
const HOSTED = variableWritten('HOSTED')

/** A copy that npm installed, started by a person with no switch: the one case in which a server asks. */
const asking = (installed: Installed = 'global'): ServerFacts => ({ installed, flag: false, env: {}, host: undefined, startedBy: undefined, agents: undefined })

/** The hosts on which a server listens for this computer alone, as they are handed: none, and three spellings. */
const HERE = [undefined, '127.0.0.1', 'localhost', '::1']

/** Hosts that are none of those: every address, an address of a network, a name, and every other spelling of this computer. */
const BEYOND = ['0.0.0.0', '::', '192.168.1.20', '192.0.2.1', 'diagrams.example', 'laptop.local', '127.0.0.2', 'LOCALHOST', '[::1]', '0', '', ' 127.0.0.1', '127.0.0.1 ', '0x7f.1', '::ffff:127.0.0.1', '0:0:0:0:0:0:0:1', 'ip6-localhost']

describe('asksByItself', () => {
  it.each(['global', 'local', 'npx'] as const)('asks in a copy that npm installed (%s), started by a person, with no switch', (installed) => {
    expect(asksByItself(asking(installed))).toEqual({ asks: true })
    expect(asksByItself({ ...asking(installed), agents: true, env: { CI: '', [OFF]: '0', PATH: '/usr/bin' } })).toEqual({ asks: true })
  })

  it.each<[why: string, facts: Partial<ServerFacts>]>([
    ['variable', { env: { [OFF]: '1' } }],
    ['flag', { flag: true }],
    ['ci', { env: { CI: 'true' } }],
    ['listening', { host: '0.0.0.0' }],
    ['hosted', { env: { [HOSTED]: 'team' } }],
    ['program', { startedBy: 'mcp' }],
    ['program', { agents: false }],
    ['installed', { installed: 'source' }],
    ['installed', { installed: 'release' }],
    ['installed', { installed: 'other' }],
  ])('does not ask, and says %s, where one fact alone is %j', (why, facts) => {
    expect(asksByItself({ ...asking(), ...facts })).toEqual({ asks: false, why })
  })

  it.each(HERE)('asks where the server listens on this computer alone: the host %j', (host) => {
    expect(asksByItself({ ...asking(), host })).toEqual({ asks: true })
  })

  it.each(BEYOND)('does not ask, and says listening, where the host is %j: the listed hosts alone are this computer', (host) => {
    expect(asksByItself({ ...asking(), host })).toEqual({ asks: false, why: 'listening' })
  })

  it('says the person’s own switch first where several hold: the variable, then the flag, then the rest in the order of the table', () => {
    const all: ServerFacts = { installed: 'source', flag: true, env: { [OFF]: '1', CI: '1', [HOSTED]: 'team' }, host: '0.0.0.0', startedBy: 'mcp', agents: false }
    const said: string[] = []
    const steps: Array<(facts: ServerFacts) => ServerFacts> = [
      (facts) => ({ ...facts, env: { ...facts.env, [OFF]: undefined } }),
      (facts) => ({ ...facts, flag: false }),
      (facts) => ({ ...facts, env: { ...facts.env, CI: undefined } }),
      (facts) => ({ ...facts, host: 'localhost' }),
      (facts) => ({ ...facts, env: {} }),
      (facts) => ({ ...facts, startedBy: undefined, agents: undefined }),
      (facts) => ({ ...facts, installed: 'local' }),
    ]
    let facts = all
    for (const step of steps) {
      const answer = asksByItself(facts)
      said.push(answer.asks ? 'asks' : answer.why)
      facts = step(facts)
    }
    expect(said).toEqual(['variable', 'flag', 'ci', 'listening', 'hosted', 'program', 'installed'])
    expect(asksByItself(facts)).toEqual({ asks: true })
  })

  it('takes CI set to anything but nothing for a run of a build: 0 and false too', () => {
    for (const CI of ['1', 'true', '0', 'false', ' ']) expect(asksByItself({ ...asking(), env: { CI } })).toEqual({ asks: false, why: 'ci' })
    expect(asksByItself({ ...asking(), env: { CI: '' } })).toEqual({ asks: true })
  })
})

describe('switchedOff', () => {
  it('is the variable set, and not to 0, under each of its names', () => {
    for (const name of variableNames('NO_UPDATE_CHECK')) {
      for (const value of ['1', 'true', 'yes', 'no']) expect(switchedOff({ [name]: value })).toBe(true)
      for (const value of ['', '0']) expect(switchedOff({ [name]: value })).toBe(false)
    }
    expect(switchedOff({})).toBe(false)
  })
})

describe('the wait between two questions', () => {
  it('is one hour', () => {
    expect(HOUR_MS).toBe(60 * 60 * 1000)
  })

  it('is a minute before the first question, from when the server listens', () => {
    expect(FIRST_MS).toBe(60 * 1000)
  })
})
