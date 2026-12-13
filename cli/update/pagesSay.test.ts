import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { NAME, NPM_PACKAGE } from '../../src/name.mjs'
import { REGISTRY, latestPath } from './ask'
import { checkForNewer } from './check'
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
  it.each(['README.md', 'SECURITY.md', 'docs/cli.md', 'skills/superglass/reference.md'])('%s names the command, the host that is asked and the variable that switches it off', (file) => {
    const text = page(file)
    for (const said of [COMMAND, `\`${HOST}\``, SWITCH]) expect(text, said).toContain(said)
  })

  it('SECURITY.md names the package that is asked for', () => {
    expect(page('SECURITY.md')).toContain(`\`${NPM_PACKAGE}\``)
  })

  it('SECURITY.md says the request as it is sent: the method, the path by its two parts, and every header, and the request has no body', () => {
    const text = page('SECURITY.md')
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

  it('the changelog says the command and the switch in its newest part', () => {
    const [, unreleased] = page('docs/changelog.md').split(/^## /m)
    expect(unreleased).toContain(`${COMMAND}\``)
    expect(unreleased).toContain(SWITCH)
  })
})
