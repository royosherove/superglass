import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { NAME, NPM_PACKAGE } from '../../src/name.mjs'
import { updateCommand } from '../commands/update'
import { REGISTRY, latestPath } from './ask'
import { checkForNewer } from './check'
import { asksByItself, FIRST_MS, HOUR_MS } from './daily'
import { FETCHED_MOST_GB } from './fetchBound'
import { NPM_REMOVES } from './planSaid'
import { startRegistry } from './registryStandIn'
import type { Asked, Registry } from './registryStandIn'

/** What the pages say of the one request that the app makes, held against the code and against the request as a stand-in registry got it. */

const page = (file: string): string => readFileSync(fileURLToPath(new URL(`../../${file}`, import.meta.url)), 'utf8')
const HOST = new URL(REGISTRY).host
const SWITCH = `\`${variableWritten('NO_UPDATE_CHECK')}=1\``
const COMMAND = `\`${NAME.command} update --check`

let registry: Registry
let asked: Asked

beforeAll(async () => {
  registry = await startRegistry()
  registry.latestIs('0.4.0')
  await checkForNewer({ io: { env: {}, err: () => undefined, registry: { address: registry.address, dial: registry.dial } }, json: true, copy: { version: '0.3.0', installed: 'global', root: '/' } })
  ;[asked] = registry.got
})
afterAll(() => registry.close())

describe('the pages on the check for a newer version', () => {
  it.each(['SECURITY.md', 'docs/cli.md', 'skills/superglass/run-and-commands.md'])('%s names the command, the host that is asked and the variable that switches it off', (file) => {
    const text = page(file)
    for (const said of [COMMAND, `\`${HOST}\``, SWITCH]) expect(text, said).toContain(said)
  })

  it('SECURITY.md names the package that is asked for', () => {
    expect(page('SECURITY.md')).toContain(`\`${NPM_PACKAGE}\``)
  })

  it('SECURITY.md says the request as it is sent: the method, the path by its two parts, and every header, and the request has no body', () => {
    const text = page('SECURITY.md').replace(/\s+/g, ' ')
    expect(text).toContain(`one \`${asked.method}\` of that name with \`/latest\` after it`)
    expect(asked.path).toBe(latestPath(NPM_PACKAGE))
    expect(asked.headers.map(([name]) => name)).toEqual(['host', 'accept', 'accept-encoding', 'user-agent', 'connection'])
    // Two headers are said by their names: the host is the one that is asked, and the user agent is the app's name in small letters.
    const byName: Record<string, string> = { host: `127.0.0.1:${registry.port}`, 'user-agent': NAME.display.toLowerCase() }
    for (const [name, value] of asked.headers) {
      if (name in byName) expect(value, name).toBe(byName[name])
      expect(text, name).toContain(name in byName ? `\`${name}\`` : `\`${name}: ${value}\``)
    }
    expect(text).toContain('and five headers:')
    expect(asked.bodyBytes).toBe(0)
  })

  // One why of the code stands for a kind of server that no page of this repository describes: the page leaves it out.
  it('docs/cli.md says every why of a check that is off that a page describes, and the pages name the hosts that are this computer alone as the code holds them', () => {
    const [keys = ''] = page('docs/cli.md').split('\n').filter((line) => line.startsWith('| `update --check` |'))
    for (const why of ['variable', 'flag', 'ci', 'listening', 'program', 'installed']) expect(keys, why).toContain(`\`${why}\``)
    expect(keys).toContain('`program` (`superglass mcp` or an export started the server for itself)')
    const here = ['127.0.0.1', 'localhost', '::1']
    const named = `\`--host\` with anything but \`${here[0]}\`, \`${here[1]}\` or \`${here[2]}\``
    for (const file of ['docs/cli.md', 'docs/api.md', 'SECURITY.md']) expect(page(file).replace(/\s+/g, ' '), file).toContain(named)
    expect(page('docs/api.md').replace(/\s+/g, ' ')).toContain(`A server that listens beyond this computer (${named}) never looks: \`why\` is \`listening\`.`)
    // The hosts that the pages name, and none given, ask; one that they do not name does not.
    const person = { installed: 'global', flag: false, env: {}, startedBy: undefined, agents: undefined } as const
    for (const host of [undefined, ...here]) expect(asksByItself({ ...person, host }), String(host)).toEqual({ asks: true })
    expect(asksByItself({ ...person, host: '0.0.0.0' })).toEqual({ asks: false, why: 'listening' })
  })

  it.each(['SECURITY.md', 'docs/cli.md', 'docs/api.md'])('%s says that a server first asks about a minute after it starts, as the code waits, and nowhere that it asks when it starts', (file) => {
    const text = page(file).replace(/\s+/g, ' ')
    expect(FIRST_MS).toBe(60 * 1000)
    expect(text).toMatch(/about a minute after (its server|the server|it) starts/)
    expect(text).not.toMatch(/once when (its server|the server|it) starts/)
  })

  it.each(['SECURITY.md', 'docs/cli.md', 'docs/api.md'])('%s says that a server then asks at most once an hour, as the code waits, and nowhere that it asks once a day', (file) => {
    const text = page(file).replace(/\s+/g, ' ')
    expect(HOUR_MS).toBe(60 * 60 * 1000)
    expect(text).toMatch(/about a minute after (its server|the server|it) starts,? (and )?then at most once an hour/)
    expect(text).not.toMatch(/then at most once (a day|every 24 hours)/)
  })

  it('the pages say the bound of a fetch, and what npm removes in a project as the command says it', () => {
    expect(page('SECURITY.md')).toContain(`more than ${FETCHED_MOST_GB} GB`)
    expect(page('docs/running.md').replace(/\s+/g, ' ')).toContain(NPM_REMOVES.replace('its node_modules', '`node_modules`').replace('its package.json', '`package.json`').slice('npm also '.length))
  })

  it('the help of the command and docs/cli.md say that on Windows the words of the npm command stand one on each line', () => {
    const [row = ''] = page('docs/cli.md').split('\n').filter((line) => line.startsWith(`| \`${NAME.command} update --check`))
    for (const text of [updateCommand.help ?? '', row]) expect(text.replace(/\s+/g, ' ')).toContain('(on Windows its words, one on each line')
  })
})
