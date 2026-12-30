import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { variableNames, variableWritten } from '../../src/api/variables.mjs'
import { NAME, NPM_PACKAGE } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Installed } from '../host/installed'
import { checkForNewer } from './check'
import { says, startRegistry } from './registryStandIn'
import type { Registry } from './registryStandIn'

/**
 * What the check for a newer version says, against a stand-in registry (./registryStandIn.ts): no case here
 * reaches a network, and each hands the check an environment of its own.
 */

let registry: Registry
let host: string

beforeAll(async () => {
  registry = await startRegistry()
  host = `127.0.0.1:${registry.port}`
})
afterAll(() => registry.close())
beforeEach(async () => {
  await registry.allClosed()
  registry.reset()
})

const MOMENT = new Date(Date.UTC(2026, 0, 2, 3, 4, 5))
const OFF = variableWritten('NO_UPDATE_CHECK')
const PROJECT = path.join(path.sep, 'home', 'ada', 'shop')
const IN_A_PROJECT = path.join(PROJECT, 'node_modules', ...NPM_PACKAGE.split('/'))

interface Tried {
  installed?: Installed
  version?: string
  root?: string
  env?: Record<string, string>
  json?: boolean
  /** Whether the check is handed the stand-in to ask. */
  asks?: boolean
}

/** One check of a made-up copy, with what it wrote to standard error and how many requests the stand-in had got at each of those lines. */
async function check({ installed = 'global', version = '0.3.0', root = path.join(path.sep, 'opt', 'copy'), env = {}, json = false, asks = true }: Tried = {}) {
  const err: string[] = []
  const gotWhenSaid: number[] = []
  const outcome = await checkForNewer({
    io: {
      env,
      err: (line) => {
        err.push(line)
        gotWhenSaid.push(registry.got.length)
      },
      registry: asks ? { address: registry.address, dial: registry.dial } : undefined,
    },
    json,
    copy: { version, installed, root },
    now: () => MOMENT,
  })
  return { ...outcome, err, gotWhenSaid }
}

/** Everything that a check printed in either form, as one text. */
const printed = ({ text, json, err }: Awaited<ReturnType<typeof check>>): string => [text, JSON.stringify(json), ...err].join('\n')

describe('checkForNewer: a newer version is out', () => {
  beforeEach(() => registry.latestIs('0.4.0'))

  it('says the version that is out and the version of this copy, and under them the one command on a line of its own', async () => {
    const said = await check()
    expect(said.text).toBe(`${NAME.display} 0.4.0 is out. You have 0.3.0.\nTo update, run:\nnpm install -g ${NPM_PACKAGE}@0.4.0`)
    expect(said.exit ?? EXIT.ok).toBe(EXIT.ok)
  })

  it('says whom it asks and what on standard error, before the request is made', async () => {
    const said = await check()
    expect(said.err).toEqual([`Asking ${host} for the latest version of ${NPM_PACKAGE}.`])
    expect(said.gotWhenSaid).toEqual([0])
    expect(registry.got).toHaveLength(1)
  })

  it('gives one object: the package, this copy, the state, the latest version, the moment, the host and the command', async () => {
    const said = await check({ json: true })
    expect(said.json).toEqual({ package: NPM_PACKAGE, version: '0.3.0', installed: 'global', check: 'on', state: 'newer', latest: '0.4.0', asked: MOMENT.toISOString(), registry: host, line: `npm install -g ${NPM_PACKAGE}@0.4.0`, whatsNew: [] })
    expect(Object.keys(said.json as object)).toEqual(['package', 'version', 'installed', 'check', 'state', 'latest', 'asked', 'registry', 'line', 'whatsNew'])
    expect(said.err).toEqual([])
  })

  it('names the folder to type the command in for a copy in a project, in the sentence and as a key', async () => {
    const said = await check({ installed: 'local', root: IN_A_PROJECT })
    expect(said.text.split('\n').slice(1)).toEqual([`To update, run this in "${PROJECT}":`, `npm install ${NPM_PACKAGE}@0.4.0`])
    expect(said.json).toMatchObject({ installed: 'local', line: `npm install ${NPM_PACKAGE}@0.4.0`, folder: PROJECT })
  })

  it.each(['global', 'local', 'npx', 'source', 'release', 'other'] as const)('gives a %s copy its command alone on the last line, or one sentence and no command', async (installed) => {
    const said = await check({ installed, root: IN_A_PROJECT })
    const { line } = said.json as { line: string | null }
    const lines = said.text.split('\n')
    expect(lines).toHaveLength(line === null ? 2 : 3)
    if (line !== null) expect(lines[2]).toBe(line)
    for (const typed of lines.filter((one) => /^(npm|npx) /.test(one))) expect(typed).toContain(` ${NPM_PACKAGE}@0.4.0`)
    expect(said.text).not.toMatch(/sudo/)
  })

  it('says what is new in each release that this copy does not have yet, the newest first, between the version and the command', async () => {
    const whatsNew = [{ version: '0.4.0', lines: ['Boats have sails.', 'Oars float.'] }, { version: '0.3.1', lines: ['Boats float.'] }, { version: '0.3.0', lines: ['Boats.'] }]
    registry.answerWith(says(200, { 'content-type': 'application/json' }, JSON.stringify({ version: '0.4.0', whatsNew })))
    const said = await check()
    expect(said.text.split('\n')).toEqual([
      `${NAME.display} 0.4.0 is out. You have 0.3.0.`,
      '',
      'What is new in 0.4.0:',
      '- Boats have sails.',
      '- Oars float.',
      '',
      'What is new in 0.3.1:',
      '- Boats float.',
      '',
      'To update, run:',
      `npm install -g ${NPM_PACKAGE}@0.4.0`,
    ])
    expect(said.json).toMatchObject({ whatsNew: whatsNew.slice(0, 2) })
    expect(registry.got).toHaveLength(1)
  })

  it('offers a pre-release only to a copy that is a pre-release itself', async () => {
    registry.latestIs('0.4.0-rc.1')
    expect((await check()).json).toMatchObject({ state: 'current', line: null })
    expect((await check({ version: '0.4.0-rc.0' })).json).toMatchObject({ state: 'newer', latest: '0.4.0-rc.1' })
  })
})

describe('checkForNewer: this copy is the newest', () => {
  it.each(['0.3.0', '0.2.9', '0.3.0+build.7'])('says so and gives no command where the latest version is %s', async (latest) => {
    registry.answerWith(says(200, { 'content-type': 'application/json' }, JSON.stringify({ version: latest })))
    const said = await check()
    expect(said.text).toBe(`${NAME.display} 0.3.0 is the newest.`)
    expect(said.exit ?? EXIT.ok).toBe(EXIT.ok)
    expect(said.json).toMatchObject({ check: 'on', state: 'current', line: null })
    expect(said.json).not.toHaveProperty('folder')
  })
})

describe('checkForNewer: no answer came', () => {
  it.each([
    ['refuses', says(500, {})],
    ['knows no such package', says(404, { 'content-type': 'application/json' }, '{"error":"not found"}')],
    ['sends on to another place', says(302, { location: 'http://127.0.0.1:9/' })],
    ['answers what is no JSON', says(200, {}, 'hello')],
  ])('says one sentence, the same whatever went wrong, where the host %s', async (_what, answer) => {
    registry.answerWith(answer)
    const said = await check()
    expect(said.text).toBe(`${host} did not answer.`)
    expect(said.exit).toBe(EXIT.unavailable)
    expect(said.json).toEqual({ package: NPM_PACKAGE, version: '0.3.0', installed: 'global', check: 'on', state: 'unknown', latest: null, asked: MOMENT.toISOString(), registry: host, line: null, whatsNew: [] })
  })

  it('dials nothing where it is handed nobody to ask: it says that nothing was asked and names no host', async () => {
    const said = await check({ asks: false })
    expect(said).toMatchObject({ text: 'Nothing was asked: this run was handed no registry.', exit: EXIT.unavailable, err: [] })
    expect(said.json).toMatchObject({ state: 'unknown', asked: null, registry: null })
    expect(registry.got).toEqual([])
  })
})

describe('checkForNewer: what the answer holds besides the version', () => {
  it('prints none of it: no mark of a terminal, no long text and no second version, in words or as JSON', async () => {
    const escape = String.fromCharCode(27)
    registry.answerWith(says(200, { 'content-type': 'application/json' }, JSON.stringify({ name: `${escape}[31mred`, description: 'y'.repeat(5000), 'dist-tags': { latest: '9.9.9' }, versions: { '9.9.9': {} }, version: '0.4.0' })))
    for (const json of [false, true]) {
      const all = printed(await check({ json }))
      expect(all).toContain('0.4.0')
      expect(all).not.toContain(escape)
      expect(all).not.toMatch(/9\.9\.9|red|yyyy/)
    }
  })

  it('asks once for one check', async () => {
    registry.answerWith(says(200, {}, 'hello'))
    await check()
    expect(registry.got).toHaveLength(1)
  })
})

describe('checkForNewer: the variable that switches it off', () => {
  beforeEach(() => registry.latestIs('0.4.0'))

  it.each(variableNames('NO_UPDATE_CHECK'))('asks nothing with %s set, not even the stand-in that it is handed, and says one sentence that names the variable', async (name) => {
    const said = await check({ env: { [name]: '1' } })
    expect(registry.got).toEqual([])
    expect(said).toMatchObject({ text: `${OFF} is set: nothing was asked.`, err: [] })
    expect(said.exit ?? EXIT.ok).toBe(EXIT.ok)
  })

  it('says the check off, why, and no state of a release in the object', async () => {
    const said = await check({ env: { [OFF]: 'yes' }, json: true })
    expect(said.json).toEqual({ package: NPM_PACKAGE, version: '0.3.0', installed: 'global', check: 'off', why: 'variable', state: null, latest: null, asked: null, registry: host, line: null, whatsNew: [] })
  })

  it.each(['0', ''])('asks where the variable is set to "%s"', async (value) => {
    expect((await check({ env: { [OFF]: value } })).json).toMatchObject({ check: 'on', state: 'newer' })
    expect(registry.got).toHaveLength(1)
  })
})
