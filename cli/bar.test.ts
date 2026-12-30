import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { opsReference } from './vocabulary'

/**
 * A bar as a connector's end, on the command line: `superglass apply` takes
 * "bar" wherever an operation names an end, its help lists it, the catalogue's values have it, and
 * `superglass outline` says an end that is a bar by its name. Run in-process on a file.
 */

let root: string
let file: string

interface Ran {
  code: number
  out: string
  err: string
}

async function arch3d(args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** Applies operations to the file through `superglass apply`. */
async function apply(ops: unknown[]): Promise<Ran> {
  const batch = path.join(root, 'batch.json')
  await writeFile(batch, JSON.stringify(ops))
  return arch3d(['apply', file, batch])
}

const saved = async (): Promise<any> => JSON.parse(await readFile(file, 'utf8'))

const START = [{ op: 'addShape', label: 'Alpha' }, { op: 'addShape', label: 'Beta' }, { op: 'connect', from: 'Alpha', to: 'Beta' }]

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-bar-'))
  await writeFile(path.join(root, 'ends.ops.json'), JSON.stringify(START))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

let made = 0
beforeEach(async () => {
  file = path.join(root, `ends-${++made}.superglass.json`)
  expect((await arch3d(['new', 'Ends', '--file', file, '--from-ops', path.join(root, 'ends.ops.json')])).code).toBe(EXIT.ok)
})

describe('a bar as an end, on the command line', () => {
  it('apply gives an end a bar, and the file has it', async () => {
    const barred = await apply([{ op: 'updateConnector', connector: 'e1', style: { arrowEnd: 'bar' } }])
    expect(barred.err).toBe('')
    expect(barred.code).toBe(EXIT.ok)
    expect((await saved()).edges.e1.style).toMatchObject({ arrowStart: 'none', arrowEnd: 'bar' })
    const made = await apply([{ op: 'connect', from: 'Beta', to: 'Alpha', style: { arrowStart: 'bar', arrowEnd: 'bar' } }])
    expect(made.code).toBe(EXIT.ok)
    expect((await saved()).edges.e2.style).toMatchObject({ arrowStart: 'bar', arrowEnd: 'bar' })
  })

  it('outline says an end that is a bar by its name, and nothing more of a plain connector', async () => {
    expect((await arch3d(['outline', file])).out).toContain('-> n2 "Beta" (e1)')
    await apply([{ op: 'updateConnector', connector: 'e1', style: { arrowStart: 'bar' } }])
    expect((await arch3d(['outline', file])).out).toContain('-> n2 "Beta" (e1, bar at its start)')
    await apply([{ op: 'updateConnector', connector: 'e1', style: { arrowEnd: 'bar' } }])
    const both = (await arch3d(['outline', file])).out
    expect(both).toContain('-> n2 "Beta" (e1, bar at both ends)')
    expect(both).not.toContain('arrows both ways')
  })

  it('refuses a word that is no end in the operation’s own sentence, which lists the four', async () => {
    const refused = await apply([{ op: 'updateConnector', connector: 'e1', style: { arrowEnd: 'bars' } }])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('"style.arrowEnd" must be one of "none", "arrow", "dot", "bar", not "bars". Did you mean "bar"?')
  })

  it('apply --help all and the catalogue list the bar among the ends', async () => {
    const help = await arch3d(['apply', '--help', 'all'])
    expect(help.code).toBe(EXIT.ok)
    expect(help.out).toContain('arrowStart, arrowEnd: none|arrow|dot|bar (a short line across the end)')
    expect(help.out).toContain(opsReference('  '))
    expect(JSON.parse((await arch3d(['catalogue', '--json'])).out).values.arrowHeads).toEqual(['none', 'arrow', 'dot', 'bar'])
  })
})
