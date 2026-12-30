import { once } from 'node:events'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { NPM_PACKAGE, TECH } from '../../src/name.mjs'
import { REGISTRY, askLatest, dial, dialOptions, latestPath } from './ask'
import type { Latest } from './ask'
import { deafDial, says, startRegistry } from './registryStandIn'
import type { Registry } from './registryStandIn'

/**
 * The one request that asks which release is the latest, against a stand-in registry (./registryStandIn.ts): no
 * case here reaches a network.
 */

/** The path of the app's own package, written out from its name: the name with its one slash as %2F, then /latest. */
const PATH = `/${NPM_PACKAGE.split('/').join('%2F')}/latest`

/** The sign that stands between a name with a password and a host. */
const AT = String.fromCharCode(64)

let registry: Registry

beforeAll(async () => {
  registry = await startRegistry()
})
afterAll(() => registry.close())
// A case begins when the connections of the case before it have closed: none leaves one behind.
beforeEach(async () => {
  await registry.allClosed()
  registry.reset()
})

const ask = (): Promise<Latest> => askLatest({ address: registry.address, dial: registry.dial })

const json = (body: string) => says(200, { 'content-type': 'application/json' }, body)

describe('latestPath: the path that answers the latest release', () => {
  it('is the name with its @ kept and its slash written %2F, then /latest', () => {
    expect(latestPath('@scope/name')).toBe('/@scope%2Fname/latest')
  })

  it('is the name and /latest for a name without a scope', () => {
    expect(latestPath('name')).toBe('/name/latest')
  })

  it('is a path of a scope and a name for the app', () => {
    expect(PATH).toMatch(/^\/@[a-z0-9-]+%2F[a-z0-9-]+\/latest$/)
    expect(latestPath(NPM_PACKAGE)).toBe(PATH)
  })
})

describe('askLatest: the request', () => {
  it('answers the version that the registry says', async () => {
    registry.latestIs('0.4.0')
    expect(await ask()).toEqual({ state: 'known', version: '0.4.0' })
  })

  it('sends one GET of the path of the app, five headers, no body and nothing else', async () => {
    await ask()
    await registry.allClosed()
    expect(registry.got).toEqual([
      {
        method: 'GET',
        path: PATH,
        headers: [
          ['host', `127.0.0.1:${registry.port}`],
          ['accept', 'application/json'],
          ['accept-encoding', 'identity'],
          ['user-agent', TECH.word],
          ['connection', 'close'],
        ],
        bodyBytes: 0,
      },
    ])
  })

  it('names the package in the path alone', async () => {
    await ask()
    await registry.allClosed()
    const [scope, name] = NPM_PACKAGE.split('/')
    for (const [, value] of registry.got[0].headers) {
      expect(value).not.toContain(scope)
      expect(value).not.toContain('%2F')
      if (value !== TECH.word) expect(value).not.toContain(name)
    }
  })

  it('begins one request for one answer, and closes its connection', async () => {
    await ask()
    await registry.allClosed()
    expect(registry.dialled).toHaveLength(1)
    expect(registry.got).toHaveLength(1)
    expect(registry.closed).toHaveLength(1)
  })

  it('does not ask again where the answer is no version', async () => {
    registry.answerWith(says(404, {}, ''))
    expect(await ask()).toEqual({ state: 'unknown', why: 'host-said' })
    await registry.allClosed()
    expect(registry.dialled).toHaveLength(1)
    expect(registry.got).toHaveLength(1)
  })
})

describe('askLatest: handed no address or no dial, it asks nothing', () => {
  it('answers that nothing was asked where it is handed no address', async () => {
    expect(await askLatest({ address: undefined, dial: registry.dial })).toEqual({ state: 'unknown', why: 'not-asked' })
    expect(registry.dialled).toHaveLength(0)
  })

  it('answers that nothing was asked where it is handed no dial', async () => {
    expect(await askLatest({ address: registry.address, dial: undefined })).toEqual({ state: 'unknown', why: 'not-asked' })
    expect(registry.got).toHaveLength(0)
  })

  it('answers that nothing was asked where it is handed neither', async () => {
    expect(await askLatest({ address: undefined, dial: undefined })).toEqual({ state: 'unknown', why: 'not-asked' })
    expect(registry.got).toHaveLength(0)
  })
})

describe('askLatest: an address is taken only where it is the registry or a port of this computer in numbers', () => {
  const port = (): number => registry.port

  it.each<[string, () => string]>([
    ['another host', () => 'https://registry.example.com'],
    ['the registry by http', () => REGISTRY.replace('https:', 'http:')],
    ['a host that only begins with the registry', () => `${REGISTRY}.example.com`],
    ['a host that only ends with the registry', () => REGISTRY.replace('https://', 'https://example.')],
    ['the registry as a name before another host', () => `${REGISTRY}${AT}example.com`],
    ['the registry with a name and a password', () => REGISTRY.replace('https://', `https://name:word${AT}`)],
    ['the registry with a slash after it', () => `${REGISTRY}/`],
    ['the registry with a path of its own', () => `${REGISTRY}/mirror`],
    ['the registry with a query', () => `${REGISTRY}?to=elsewhere`],
    ['the registry with a fragment', () => `${REGISTRY}#x`],
    ['the registry with its usual port written', () => `${REGISTRY}:443`],
    ['the registry with another port', () => `${REGISTRY}:8443`],
    ['the registry in capital letters', () => REGISTRY.toUpperCase()],
    ['the registry with a dot after it', () => `${REGISTRY}.`],
    ['the registry with a blank before it', () => ` ${REGISTRY}`],
    ['the registry with a line break after it', () => `${REGISTRY}\n`],
    ['this computer without a port', () => 'http://127.0.0.1'],
    ['this computer with a slash after the port', () => `http://127.0.0.1:${port()}/`],
    ['this computer with a path of its own', () => `http://127.0.0.1:${port()}/mirror`],
    ['this computer with a query', () => `http://127.0.0.1:${port()}?to=elsewhere`],
    ['this computer with a name', () => `http://name${AT}127.0.0.1:${port()}`],
    ['this computer by https', () => `https://127.0.0.1:${port()}`],
    ['this computer by its name', () => `http://localhost:${port()}`],
    ['this computer in a short form', () => `http://127.1:${port()}`],
    ['this computer as one number', () => `http://2130706433:${port()}`],
    ['this computer in another base', () => `http://0x7f.0.0.1:${port()}`],
    ['this computer with a leading zero', () => `http://127.0.0.01:${port()}`],
    ['another address of the loopback', () => `http://127.0.0.2:${port()}`],
    ['every address of this computer', () => `http://0.0.0.0:${port()}`],
    ['loopback written as IPv4 inside IPv6', () => `http://[::ffff:127.0.0.1]:${port()}`],
    ['loopback of IPv6 written long', () => `http://[0:0:0:0:0:0:0:1]:${port()}`],
    ['loopback of IPv6 with a zone', () => `http://[::1%25lo]:${port()}`],
    ['a number of a private network', () => `http://10.0.0.5:${port()}`],
    ['a number of a home network', () => `http://192.168.1.1:${port()}`],
    ['a number of a link-local network', () => 'http://169.254.169.254:80'],
    ['a public number', () => 'http://203.0.113.7:80'],
    ['port 0', () => 'http://127.0.0.1:0'],
    ['a port past the last', () => 'http://127.0.0.1:65536'],
    ['a port with a leading zero', () => `http://127.0.0.1:0${port()}`],
    ['a port and more digits', () => `http://127.0.0.1:${port()}0000`],
    ['a file', () => 'file:///etc/hosts'],
    ['an empty text', () => ''],
    ['a text that is no address', () => 'registry'],
  ])('refuses %s, and the dial is not called', async (_what, address) => {
    const deaf = deafDial()
    expect(dialOptions(address())).toBeNull()
    expect(await askLatest({ address: address(), dial: deaf.dial })).toEqual({ state: 'unknown', why: 'address-refused' })
    expect(deaf.dialled).toHaveLength(0)
    expect(registry.got).toHaveLength(0)
  })

  it('refuses an address that is no text', async () => {
    const deaf = deafDial()
    const list = [registry.address] as unknown as string
    expect(await askLatest({ address: list, dial: deaf.dial })).toEqual({ state: 'unknown', why: 'address-refused' })
    expect(deaf.dialled).toHaveLength(0)
  })

  it('takes a port of this computer by either loopback number', () => {
    expect(dialOptions('http://127.0.0.1:8080')).toMatchObject({ protocol: 'http:', host: '127.0.0.1', port: 8080 })
    expect(dialOptions('http://[::1]:65535')).toMatchObject({ protocol: 'http:', host: '::1', port: 65535, headers: { host: '[::1]:65535' } })
  })
})

describe('dialOptions: what the request to the registry is made with', () => {
  const options = dialOptions(REGISTRY)!

  it('is https, the host of the registry and no path of its own', () => {
    expect(REGISTRY).toBe('https://registry.npmjs.org')
  })

  it('names these options and no other: no proxy, no lookup, no socket of another kind, no certificate of its own', () => {
    expect(Object.keys(options).sort()).toEqual(['agent', 'headers', 'host', 'method', 'path', 'port', 'protocol', 'rejectUnauthorized'])
  })

  it('asks the registry by https on port 443, for the path of the app, by a connection of its own', () => {
    expect(options).toMatchObject({ protocol: 'https:', method: 'GET', host: 'registry.npmjs.org', port: 443, path: PATH, agent: false })
  })

  it('checks the certificate against the roots that Node trusts, whatever the environment says of leaving the check out', () => {
    expect(options.rejectUnauthorized).toBe(true)
  })

  it('sends five headers and no other', () => {
    expect(options.headers).toEqual({ host: 'registry.npmjs.org', accept: 'application/json', 'accept-encoding': 'identity', 'user-agent': TECH.word, connection: 'close' })
  })

  it('differs for a stand-in by where it goes alone', () => {
    const standIn = dialOptions(registry.address)!
    expect(Object.keys(standIn).sort()).toEqual(Object.keys(options).sort())
    expect({ ...standIn, headers: { ...standIn.headers, host: null } }).toEqual({
      ...options,
      protocol: 'http:',
      host: '127.0.0.1',
      port: registry.port,
      headers: { ...options.headers, host: null },
    })
  })
})

describe('dial: the request of the system', () => {
  it('speaks https where the options say https: a plain web server reads no request from it', async () => {
    const going = dial({ ...dialOptions(REGISTRY)!, host: '127.0.0.1', port: registry.port })
    going.end()
    const [failed] = (await once(going, 'error')) as [Error]
    expect(failed).toBeInstanceOf(Error)
    await registry.allClosed()
    expect(registry.got).toHaveLength(0)
  })
})

describe('askLatest: of the answer one version is taken, and what is new where it says so', () => {
  it('hands on the version written anew, without its build part', async () => {
    registry.latestIs('0.4.0-beta.2+build.77')
    expect(await ask()).toEqual({ state: 'known', version: '0.4.0-beta.2' })
  })

  it('hands on nothing else of the answer', async () => {
    registry.answerWith(json(JSON.stringify({ name: 'another', version: '2.0.0', description: 'words of a stranger', dist: { tarball: 'https://elsewhere.example/x.tgz' } })))
    const came = await ask()
    expect(came).toEqual({ state: 'known', version: '2.0.0' })
    expect(Object.keys(came).sort()).toEqual(['state', 'version'])
  })

  it('hands on what is new in the last releases, by its two keys and no other', async () => {
    const whatsNew = [{ version: '2.0.0', lines: ['Boats have sails.', 'Oars float.'] }, { version: '1.9.0', lines: ['Boats float.'] }]
    registry.answerWith(json(JSON.stringify({ version: '2.0.0', whatsNew: whatsNew.map((one) => ({ ...one, link: 'https://elsewhere.example' })), description: 'words of a stranger' })))
    expect(await ask()).toEqual({ state: 'known', version: '2.0.0', whatsNew })
    expect(registry.got).toHaveLength(1)
  })

  it.each<[what: string, whatsNew: string]>([
    ['a text', '"Boats have sails."'],
    ['an empty list', '[]'],
    ['a release above a newer one', '[{"version":"1.0.0","lines":["One."]},{"version":"2.0.0","lines":["Two."]}]'],
    ['a line with a control letter, written as JSON writes one', '[{"version":"2.0.0","lines":["Red\\u001b[31m."]}]'],
    ['a line with a mark of direction', '[{"version":"2.0.0","lines":["Sails\\u202e."]}]'],
    ['seven lines', '[{"version":"2.0.0","lines":["1","2","3","4","5","6","7"]}]'],
  ])('knows the version all the same where what is new has another form, and hands nothing of it on: %s', async (_what, whatsNew) => {
    registry.answerWith(json(`{"version":"2.0.0","whatsNew":${whatsNew}}`))
    const came = await ask()
    expect(came).toEqual({ state: 'known', version: '2.0.0' })
    expect(Object.keys(came).sort()).toEqual(['state', 'version'])
  })

  it('takes nothing of what is new where the answer has no version', async () => {
    registry.answerWith(json('{"whatsNew":[{"version":"2.0.0","lines":["Boats have sails."]}]}'))
    expect(await ask()).toEqual({ state: 'unknown', why: 'no-version' })
  })

  it('takes the last of two keys version, as JSON is read', async () => {
    registry.answerWith(json('{"version":"1.0.0","version":"2.0.0"}'))
    expect(await ask()).toEqual({ state: 'known', version: '2.0.0' })
  })

  it.each([
    ['a key Version', '{"Version":"1.2.3"}'],
    ['a key VERSION', '{"VERSION":"1.2.3"}'],
    ['a key version with a blank after it', '{"version ":"1.2.3"}'],
    ['a key version with a blank before it', '{" version":"1.2.3"}'],
    ['a key whose e is a letter of another alphabet (U+0435)', '{"v\\u0435rsion":"1.2.3"}'],
    ['a key with a mark that is not seen (U+200B)', '{"version\\u200b":"1.2.3"}'],
    ['version only inside another object', '{"latest":{"version":"1.2.3"}}'],
    ['version only inside dist-tags', '{"dist-tags":{"latest":"1.2.3"},"versions":{"1.2.3":{"version":"1.2.3"}}}'],
    ['version reached only through __proto__', '{"__proto__":{"version":"1.2.3"}}'],
    ['version reached only through constructor.prototype', '{"constructor":{"prototype":{"version":"1.2.3"}}}'],
    ['an object without keys', '{}'],
    ['a body that is a list', '[{"version":"1.2.3"}]'],
    ['a body that is a list with a key of its own', '["1.2.3"]'],
    ['a body that is a text', '"1.2.3"'],
    ['a body that is a number', '123'],
    ['a body that is null', 'null'],
    ['a body that is true', 'true'],
    ['a version that is a number', '{"version":1}'],
    ['a version that is null', '{"version":null}'],
    ['a version that is a list', '{"version":["1.2.3"]}'],
    ['a version that is an object', '{"version":{"version":"1.2.3"}}'],
    ['a version that is an empty text', '{"version":""}'],
    ['a version of 100,000 letters', `{"version":"1.2.3-${'a'.repeat(100_000)}"}`],
    ['v1.2.3', '{"version":"v1.2.3"}'],
    ['1.2', '{"version":"1.2"}'],
    ['1.2.3.4', '{"version":"1.2.3.4"}'],
    ['01.2.3', '{"version":"01.2.3"}'],
    ['a blank before the version', '{"version":" 1.2.3"}'],
    ['a blank after the version', '{"version":"1.2.3 "}'],
    ['a line break after the version', '{"version":"1.2.3\\n"}'],
    ['a line break before the version', '{"version":"\\n1.2.3"}'],
    ['a mark that is not seen in the version (U+200B)', '{"version":"1.2.3\\u200b"}'],
    ['digits of another alphabet (U+0661)', '{"version":"\\u0661.2.3"}'],
    ['a number too large to be held exactly', '{"version":"9007199254740992.0.0"}'],
    ['a range', '{"version":"^1.2.3"}'],
    ['a tag', '{"version":"latest"}'],
  ])('finds no version in %s', async (_what, body) => {
    registry.answerWith(json(body))
    expect(await ask()).toEqual({ state: 'unknown', why: 'no-version' })
  })

  it.each([
    ['an empty body', ''],
    ['a page', '<!doctype html><title>1.2.3</title>'],
    ['an object that is cut off', '{"version":"1.2.3"'],
    ['two objects', '{"version":"1.2.3"}{"version":"1.2.4"}'],
    ['a byte order mark before the object (U+FEFF)', '\ufeff{"version":"1.2.3"}'],
    ['a comment in the object', '{"version":"1.2.3"/* */}'],
    ['brackets that open and never close', '['.repeat(200_000)],
  ])('reads no JSON from %s', async (_what, body) => {
    registry.answerWith(json(body))
    expect(await ask()).toEqual({ state: 'unknown', why: 'not-json' })
  })

  it('finds no version in 256 KB of brackets inside brackets', async () => {
    const deep = 131_072
    registry.answerWith(json('['.repeat(deep) + ']'.repeat(deep)))
    expect(await ask()).toEqual({ state: 'unknown', why: 'no-version' })
  })

  it('reads the key version of the answer itself alone: not one that every object of the program has', async () => {
    registry.answerWith(json('{"name":"another"}'))
    Object.defineProperty(Object.prototype, 'version', { value: '9.9.9', configurable: true })
    try {
      expect(await ask()).toEqual({ state: 'unknown', why: 'no-version' })
    } finally {
      delete (Object.prototype as { version?: string }).version
    }
  })

  it('says nothing of the answer in what it hands on', async () => {
    const marks = ['secret-of-the-host', 'x-told', 'elsewhere.example']
    for (const answer of [
      says(200, { 'content-type': 'application/json', 'x-told': 'secret-of-the-host' }, '{"version":"secret-of-the-host"}'),
      says(200, { 'x-told': 'secret-of-the-host' }, 'secret-of-the-host'),
      says(404, { 'x-told': 'secret-of-the-host' }, 'secret-of-the-host'),
      says(302, { location: 'https://elsewhere.example/secret-of-the-host' }, 'secret-of-the-host'),
      says(500, { 'x-told': 'secret-of-the-host' }, 'secret-of-the-host'),
    ]) {
      registry.answerWith(answer)
      const came = await ask()
      expect(came.state).toBe('unknown')
      for (const mark of marks) expect(JSON.stringify(came)).not.toContain(mark)
      expect(Object.keys(came).sort()).toEqual(['state', 'why'])
    }
  })
})
