import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * The command line says where a connector goes in and comes out, and unwraps a shape:
 * `superglass apply` takes "fromInside", "toInside" and unwrapShape and prints the operations' own
 * sentences; `connect` and `update-connector` take `--from-inside` and `--to-inside`. Run in-process on a file.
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

const LINE = [
  { op: 'addShape', label: 'Ticket', concept: 'trigger' },
  { op: 'addShape', label: 'Build', concept: 'step' },
  { op: 'addShape', label: 'Lint', concept: 'step' },
  { op: 'addShape', label: 'Review', concept: 'reviewer' },
  { op: 'connect', from: 'Ticket', to: 'Build' },
  { op: 'connect', from: 'Build', to: 'Lint' },
  { op: 'connect', from: 'Lint', to: 'Review' },
]
const WRAP = { op: 'wrapShapes', shapes: ['Build', 'Lint'], concept: 'ci-pipeline', label: 'CI pipeline' }

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-inside-'))
  await writeFile(path.join(root, 'line.ops.json'), JSON.stringify(LINE))
})

let made = 0
beforeEach(async () => {
  file = path.join(root, `line-${++made}.superglass.json`)
  expect((await arch3d(['new', 'Line', '--file', file, '--from-ops', path.join(root, 'line.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('superglass apply: "fromInside", "toInside" and unwrapShape', () => {
  it('prints each operation’s own sentence, and the file holds what was said', async () => {
    const wrapped = await apply([WRAP])
    expect(wrapped.code).toBe(EXIT.ok)
    expect(wrapped.out).toContain('Wrapped 2 shapes in "CI pipeline" (n5): they are its diagram inside, "Inside CI pipeline" (g1). 2 connectors now end at it, and each still leads to the shape it led to')
    expect((await saved()).edges.e1.target).toEqual({ nodeId: 'n5', side: 'auto', inside: 'n2' })

    const moved = await apply([{ op: 'updateConnector', connector: 'e1', toInside: 'Lint' }])
    expect(moved.code).toBe(EXIT.ok)
    expect(moved.out).toContain('Updated e1 ("Ticket" to "CI pipeline"); it now goes in at "Lint"')
    expect((await saved()).edges.e1.target.inside).toBe('n3')

    const connected = await apply([{ op: 'addShape', label: 'Hook', concept: 'trigger' }, { op: 'connect', from: 'Hook', to: 'CI pipeline', toInside: 'Build' }])
    expect(connected.out).toContain('Connected "Hook" to "CI pipeline" (e4); it goes in at "Build"')

    const gone = await apply([{ op: 'removeShape', shape: 'Build', diagram: 'g1' }])
    expect(gone.out).toMatch(/Removed n2 \(and 1 connector: e2\); 1 connector no longer says where it goes in/)
    expect((await saved()).edges.e4.target).toEqual({ nodeId: 'n5', side: 'auto' })

    const unwrapped = await apply([{ op: 'unwrapShape', shape: 'CI pipeline' }])
    expect(unwrapped.code).toBe(EXIT.ok)
    expect(unwrapped.out).toMatch(/Unwrapped “CI pipeline” \(n5\): 1 shape is (back )?on “Line”/)
    const after = await saved()
    expect(after.diagrams).toBeUndefined()
    expect(Object.keys(after.nodes).sort()).toEqual(['n1', 'n3', 'n4', 'n6'])
    expect(after.edges.e1.target.nodeId).toBe('n3')
    expect(after.edges.e1.target.inside).toBeUndefined()
  })

  it('wrap, then unwrap: the shapes, the connectors and their ends are the ones the file had', async () => {
    const before = await saved()
    expect((await apply([WRAP, { op: 'unwrapShape', shape: 'CI pipeline' }])).code).toBe(EXIT.ok)
    const after = await saved()
    expect(after.nodes).toEqual(before.nodes)
    expect(after.edges).toEqual(before.edges)
    expect(after.layers).toEqual(before.layers)
    expect(after.diagrams).toBeUndefined()
  })

  it('moveInto puts shapes into the diagram inside a shape, and one undo brings them back', async () => {
    await apply([WRAP])
    const before = await saved()
    const moved = await apply([{ op: 'moveInto', shapes: ['Review'], into: 'CI pipeline' }])
    expect(moved.code).toBe(EXIT.ok)
    expect(moved.out).toContain('Moved "Review" (n4) into the diagram inside "CI pipeline" (n5). The diagram is "Inside CI pipeline" (g1). 1 connector (e3) to "CI pipeline" (n5) now joins "Lint" (n3) inside')
    expect(Object.keys((await saved()).diagrams.g1.nodes).sort()).toEqual(['n2', 'n3', 'n4'])
    expect((await arch3d(['undo', file])).code).toBe(EXIT.ok)
    const { updatedAt: _then, ...was } = before
    const { updatedAt: _now, ...is } = await saved()
    expect(is).toEqual(was)
    expect((await arch3d(['apply', '--help', 'all'])).out).toContain('{"op":"moveInto","shapes":["Orders","Payments"],"into":"Shipping"}')
  })

  it('a refusal says what is there, and the file is as it was', async () => {
    await apply([WRAP])
    const before = await readFile(file, 'utf8')
    const refused = await apply([{ op: 'connect', from: 'Ticket', to: 'CI pipeline', toInside: 'Lnt' }])
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('No shape "Lnt" inside "CI pipeline". Inside it: "Build", "Lint".')
    const none = await apply([{ op: 'unwrapShape', shape: 'Review' }])
    expect(none.code).toBe(EXIT.refused)
    expect(none.err).toContain('"Review" (n4) has no diagram inside, so there is nothing to unwrap.')
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it('the help of superglass apply lists the two fields and unwrapShape, with an example', async () => {
    const help = (await arch3d(['apply', '--help', 'all'])).out
    expect(help).toContain('unwrapShape: unwrap a shape, the reverse of wrapShapes')
    expect(help).toContain('{"op":"unwrapShape","shape":"Payments"}')
    expect(help.match(/fromInside, toInside/g)?.length).toBe(2)
  })
})

describe('superglass connect and update-connector: --from-inside and --to-inside', () => {
  it('say which shape inside the connector goes in at and comes out of', async () => {
    await apply([WRAP, { op: 'addShape', label: 'Hook', concept: 'trigger' }])
    const connected = await arch3d(['connect', file, 'Hook', 'CI pipeline', '--to-inside', 'Lint'])
    expect(connected.code).toBe(EXIT.ok)
    expect(connected.out).toContain('Connected "Hook" to "CI pipeline" (e4); it goes in at "Lint"')
    expect((await saved()).edges.e4.target).toEqual({ nodeId: 'n5', side: 'auto', inside: 'n3' })

    const changed = await arch3d(['update-connector', file, 'e3', '--from-inside', 'Build'])
    expect(changed.code).toBe(EXIT.ok)
    expect(changed.out).toContain('Updated e3 ("CI pipeline" to "Review"); it now comes out of "Build"')
    expect((await saved()).edges.e3.source.inside).toBe('n2')

    const refused = await arch3d(['connect', file, 'Hook', 'Review', '--to-inside', 'Lint'])
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('"Review" has no diagram inside, so "toInside" names nothing.')
  })

  it('both commands name the two options in their help', async () => {
    for (const command of ['connect', 'update-connector']) {
      const help = (await arch3d([command, '--help'])).out
      expect(help).toContain('--from-inside <shape>')
      expect(help).toContain('--to-inside <shape>')
    }
  })
})
