import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import { show, showLines } from '../src/api/fields'
import { variableNames } from '../src/api/variables.mjs'
import { marksWrittenOut } from '../src/testing/marks'
import { ArchClient, defaultServerUrl, LONGEST_ADDRESS, normalizeServerUrl } from './client'
import { EXIT, toCliError, UsageError } from './errors'
import type { Io } from './io'
import { expandHome, forgivingId, openDiagram, parseDiagramRef, resolveWhere, shown } from './where'

function io(cwd: string, env: NodeJS.ProcessEnv = {}): Io {
  return { out: () => undefined, err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_PORT: '1', ...env }, cwd, home: '/home/ada' }
}

describe('parseDiagramRef', () => {
  const ref = (written: string) => parseDiagramRef(written, '/work', '/home/ada')

  it('takes a bare word, or a name, as a workspace id', () => {
    expect(ref('checkout')).toEqual({ kind: 'id', id: 'checkout' })
    expect(ref('checkout-flow_2')).toEqual({ kind: 'id', id: 'checkout-flow_2' })
    expect(ref('  Checkout flow ')).toEqual({ kind: 'id', id: 'Checkout flow' })
  })

  it('takes anything that looks like a path as a file', () => {
    expect(ref('checkout.superglass.json')).toEqual({ kind: 'file', path: '/work/checkout.superglass.json' })
    expect(ref('checkout.JSON')).toEqual({ kind: 'file', path: '/work/checkout.JSON' })
    expect(ref('./checkout')).toEqual({ kind: 'file', path: '/work/checkout' })
    expect(ref('docs/checkout')).toEqual({ kind: 'file', path: '/work/docs/checkout' })
    expect(ref('../other/x.superglass.json')).toEqual({ kind: 'file', path: '/other/x.superglass.json' })
    expect(ref('/abs/x.superglass.json')).toEqual({ kind: 'file', path: '/abs/x.superglass.json' })
    expect(ref('~/diagrams/x.superglass.json')).toEqual({ kind: 'file', path: '/home/ada/diagrams/x.superglass.json' })
  })

  it('refuses an empty argument', () => {
    expect(() => ref('  ')).toThrow(UsageError)
  })
})

describe('paths for people', () => {
  it('expandHome', () => {
    expect(expandHome('~', '/home/ada')).toBe('/home/ada')
    expect(expandHome('~/x', '/home/ada')).toBe('/home/ada/x')
    expect(expandHome('~x', '/home/ada')).toBe('~x')
    expect(expandHome('/abs', '/home/ada')).toBe('/abs')
  })

  it('shown: relative inside the current folder, absolute outside it', () => {
    expect(shown('/work/a/b.json', '/work')).toBe(path.join('a', 'b.json'))
    expect(shown('/other/b.json', '/work')).toBe('/other/b.json')
    expect(shown('/work', '/work')).toBe('/work')
  })
})

describe('forgivingId', () => {
  const notFound = (): Error => Object.assign(new Error('no such diagram'), { status: 404 })

  it('uses an id as it is, and nothing else', async () => {
    const tried: string[] = []
    const id = forgivingId('my_diagram')
    await expect(
      id.run(async (name) => {
        tried.push(name)
        throw notFound()
      }),
    ).rejects.toThrow('no such diagram')
    expect(tried).toEqual(['my_diagram'])
  })

  it('finds a diagram by its name, and remembers which id worked', async () => {
    const tried: string[] = []
    const id = forgivingId('Checkout flow')
    expect(id.current()).toBe('checkout-flow')
    const action = async (name: string): Promise<string> => {
      tried.push(name)
      if (name !== 'Checkout flow') throw notFound()
      return name
    }
    expect(await id.run(action)).toBe('Checkout flow')
    expect(id.current()).toBe('Checkout flow')
    await id.run(action)
    expect(tried).toEqual(['checkout-flow', 'Checkout flow', 'Checkout flow'])
  })

  it('makes no id out of a name with no letter or digit in it', async () => {
    const tried: string[] = []
    await expect(
      forgivingId('???').run(async (name) => {
        tried.push(name)
        throw notFound()
      }),
    ).rejects.toThrow('no such diagram')
    expect(tried).toEqual(['???'])
  })

  it('does not try another name after a refusal', async () => {
    const tried: string[] = []
    await expect(
      forgivingId('Checkout flow').run(async (name) => {
        tried.push(name)
        throw Object.assign(new Error('refused'), { status: 400 })
      }),
    ).rejects.toThrow('refused')
    expect(tried).toEqual(['checkout-flow'])
  })
})

describe('where a command works', () => {
  let dir: string

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'arch3d-where-'))
  })

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('falls back to the workspace folder when no server answers', async () => {
    const where = await resolveWhere({}, io(dir))
    expect(where).toMatchObject({ kind: 'folder' })
    expect(where.kind === 'folder' && where.workspace.dir).toBe(path.join(dir, 'diagrams'))
    const fromEnv = await resolveWhere({}, io(dir, { SUPERGLASS_DIR: '~/shared' }))
    expect(fromEnv.kind === 'folder' && fromEnv.workspace.dir).toBe('/home/ada/shared')
  })

  it('--dir wins over the environment; --server wins over --dir', async () => {
    const where = await resolveWhere({ dir: 'mine' }, io(dir, { SUPERGLASS_SERVER: 'http://127.0.0.1:1' }))
    expect(where.kind === 'folder' && where.workspace.dir).toBe(path.join(dir, 'mine'))
    await expect(resolveWhere({ server: 'http://127.0.0.1:1', dir: 'mine' }, io(dir))).rejects.toMatchObject({ exit: EXIT.unavailable })
  })

  it('uses the server a person runs; one that an agent session started only for that session\'s folder', async () => {
    const served = path.join(dir, 'served', 'diagrams')
    const person = await startServer({ dir: served, port: 0, watch: false })
    const env = { SUPERGLASS_PORT: String(person.port) }
    expect(await resolveWhere({}, io(dir, env))).toMatchObject({ kind: 'server', health: { workspace: served } })
    await person.close()

    const agent = await startServer({ dir: served, port: 0, watch: false, startedBy: 'mcp' })
    const agentEnv = { SUPERGLASS_PORT: String(agent.port) }
    // From another folder the command works on its own files...
    const other = await resolveWhere({}, io(dir, agentEnv))
    expect(other.kind === 'folder' && other.workspace.dir).toBe(path.join(dir, 'diagrams'))
    // ...from the folder that server serves, it goes through the server, so the app shows the change.
    expect((await resolveWhere({}, io(path.join(dir, 'served'), agentEnv))).kind).toBe('server')
    expect((await resolveWhere({}, io(dir, { ...agentEnv, SUPERGLASS_DIR: served }))).kind).toBe('server')
    // Asked for by address, it is used from anywhere.
    expect((await resolveWhere({ server: agent.url }, io(dir))).kind).toBe('server')
    await agent.close()
  })

  it('a file needs no workspace at all', async () => {
    const handle = await openDiagram('./x.superglass.json', { server: 'http://127.0.0.1:1' }, io(dir))
    expect(handle.kind).toBe('file')
    expect(handle.file()).toBe(path.join(dir, 'x.superglass.json'))
    expect(handle.describe()).toBe('x.superglass.json')
    expect(handle.id()).toBeNull()
    expect(handle.url()).toBeNull()
    await expect(handle.read()).rejects.toMatchObject({ exit: EXIT.notFound })
  })
})

describe('the server address', () => {
  it('an address of more than 200 units as it is written is refused, named in sixty', () => {
    expect(LONGEST_ADDRESS).toBe(200)
    expect(() => normalizeServerUrl(`http://127.0.0.1:1/${'m'.repeat(182)}`)).toThrow(`"http://127.0.0.1:1/${'m'.repeat(41)}…" is not a server address: one has 200 characters at the most.`)
    expect(normalizeServerUrl(`http://127.0.0.1:1/${'m'.repeat(181)}`)).toHaveLength(200)
  })

  it('an address of more than 200 units as it is read is refused by the same sentence', () => {
    // A host in letters of its own and a letter with an accent are longer as they are read: 28 units become 40.
    expect(normalizeServerUrl('http://bücher.example:4317/é')).toBe('http://xn--bcher-kva.example:4317/%C3%A9')
    // Sixty such letters are 79 units as written and 379 as read.
    const accents = `http://127.0.0.1:1/${'é'.repeat(60)}`
    expect(accents).toHaveLength(79)
    expect(() => normalizeServerUrl(accents)).toThrow(`${show(accents)} is not a server address: one has 200 characters at the most.`)
    expect(normalizeServerUrl(`http://127.0.0.1:1/${'é'.repeat(30)}`)).toHaveLength(199)
  })

  it('an address as it is read holds no mark that a terminal obeys or that no person sees, in its host or after it', () => {
    // A tab and a line break are kept by a message of several lines: an address holds neither.
    const marks = [...marksWrittenOut(), '\t', '\n']
    expect(marks.length).toBeGreaterThan(6_000)
    const read = (written: string): string | null => {
      try {
        return normalizeServerUrl(written)
      } catch {
        return null
      }
    }
    const kept = marks.flatMap((mark) => [`http://a${mark}b.example:1/x`, `http://127.0.0.1:1/a${mark}b`]).filter((written) => {
      const address = read(written)
      return address !== null && (showLines(address) !== address || /[\t\n]/.test(address))
    })
    expect(kept).toEqual([])
    // What follows the host is written in percent signs; a host with such a mark is refused, or read without it.
    expect(read(`http://127.0.0.1:1/a${String.fromCharCode(0x9b)}b`)).toBe('http://127.0.0.1:1/a%C2%9Bb')
    expect(read(`http://a${String.fromCharCode(0x9b)}b.example:1/x`)).toBeNull()
    expect(read(`http://a${String.fromCharCode(0x200b)}b.example:1/x`)).toBe('http://ab.example:1/x')
  })

  it('normalizeServerUrl', () => {
    expect(normalizeServerUrl('127.0.0.1:4317')).toBe('http://127.0.0.1:4317')
    expect(normalizeServerUrl(' http://localhost:4317/ ')).toBe('http://localhost:4317')
    expect(normalizeServerUrl('https://arch.example/base/')).toBe('https://arch.example/base')
    expect(() => normalizeServerUrl('ftp://x')).toThrow(/only http and https/)
    expect(() => normalizeServerUrl('http://')).toThrow(/is not a server address/)
  })

  it('defaultServerUrl follows SUPERGLASS_PORT', () => {
    expect(defaultServerUrl({})).toBe('http://127.0.0.1:4317')
    expect(defaultServerUrl({ SUPERGLASS_PORT: '5000' })).toBe('http://127.0.0.1:5000')
    expect(defaultServerUrl({ SUPERGLASS_PORT: 'nope' })).toBe('http://127.0.0.1:4317')
  })

  it('defaultServerUrl follows the port\'s variable under today\'s word before the earlier one', () => {
    const [todays, earlier] = variableNames('PORT')
    expect(defaultServerUrl({ [earlier]: '5000' })).toBe('http://127.0.0.1:5000')
    expect(defaultServerUrl({ [todays]: '6000', [earlier]: '5000' })).toBe('http://127.0.0.1:6000')
    // Set to nothing, today's name is still the one that is read: it names no port.
    expect(defaultServerUrl({ [todays]: '', [earlier]: '5000' })).toBe('http://127.0.0.1:4317')
  })

  it('urlOf', () => {
    const client = new ArchClient('localhost:4317/')
    expect(client.urlOf('checkout')).toBe('http://localhost:4317/?doc=checkout')
    expect(client.urlOf('My Diagram', '2d')).toBe('http://localhost:4317/?doc=My%20Diagram&mode=2d')
  })

  it('health is null where nothing listens, and requests say so', async () => {
    const client = new ArchClient('http://127.0.0.1:1')
    expect(await client.health()).toBeNull()
    await expect(client.list()).rejects.toThrow(/No Superglass server is answering at http:\/\/127\.0\.0\.1:1 \(nothing is listening there\)/)
    expect(toCliError(await client.list().catch((error: unknown) => error)).exit).toBe(EXIT.unavailable)
  })
})
