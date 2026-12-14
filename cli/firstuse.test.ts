import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import { parseDocument } from '../src/model/validate'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * The gaps a first-time agent user found in the command line: the step-by-step route ended as soon as something
 * needed fixing, hints told an agent to block its shell, and the workspace moved with the current folder.
 */

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-firstuse-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

interface Ran {
  code: number
  out: string
  err: string
  json: () => any
}

/** Runs one command line. Nothing listens on port 1, so no test finds a server it was not pointed at. */
async function arch3d(args: string[], options: { cwd?: string; stdin?: string; env?: NodeJS.ProcessEnv } = {}): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => options.stdin ?? '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1', ...options.env },
    cwd: options.cwd ?? root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

async function folder(name: string): Promise<string> {
  const dir = path.join(root, name)
  await mkdir(dir, { recursive: true })
  return dir
}

describe('fixing a diagram step by step, without writing JSON', () => {
  const file = (): string => path.join(root, 'loop.superglass.json')
  const read = async () => parseDocument(JSON.parse((await arch3d(['show', file()])).out)).doc

  it('names a layer, routes a connector by its sides, explodes a shape and changes a connector', async () => {
    expect((await arch3d(['new', 'Loop', '--file', file()])).code).toBe(EXIT.ok)
    expect((await arch3d(['rename-layer', file(), 'Layer 1', 'Agent loop'])).out).toContain('Updated layer l1')
    for (const label of ['Plan', 'Act', 'Reflect']) await arch3d(['add-shape', file(), '--kind', 'roundedBox', '--label', label])
    await arch3d(['connect', file(), 'Plan', 'Act'])
    await arch3d(['connect', file(), 'Act', 'Reflect'])
    // What the first-time user typed, and was told did not exist.
    const back = await arch3d(['connect', file(), 'Reflect', 'Plan', '--label', 'not yet', '--dashed', '--from-side', 's', '--to-side', 's'])
    expect(back.code).toBe(EXIT.ok)
    let doc = await read()
    expect(doc.layers[0].name).toBe('Agent loop')
    expect(doc.edges.e3).toMatchObject({ label: 'not yet', source: { side: 's' }, target: { side: 's' } })

    expect((await arch3d(['update-connector', file(), 'Reflect', 'Plan', '--from-side', 'n', '--to-side', 'n', '--waypoints', '440,-120 0,-120'])).out).toContain('Updated connector e3')
    doc = await read()
    expect(doc.edges.e3).toMatchObject({ source: { side: 'n' }, target: { side: 'n' }, waypoints: [{ x: 440, z: -120 }, { x: 0, z: -120 }] })
    expect((await arch3d(['update-connector', file(), 'not yet', '--clear-waypoints', '--label', 'again'])).code).toBe(EXIT.ok)
    expect((await read()).edges.e3.waypoints).toBeUndefined()
    expect((await arch3d(['update-connector', file(), 'e3'])).code).toBe(EXIT.usage)
    expect((await arch3d(['connect', file(), 'Plan', 'Reflect', '--from-side', 'sideways'])).err).toMatch(/--from-side must be one of/)

    const exploded = await arch3d(['explode', file(), 'Act', '--name', 'Inside the agent loop'])
    expect(exploded.out).toContain('Created sub-diagram g1')
    expect((await arch3d(['add-shape', file(), '--concept', 'step', '--label', 'Call a tool', '--in', 'g1'])).code).toBe(EXIT.ok)
    expect((await arch3d(['update-connector', file(), 'Plan', 'Act', '--remove'])).out).toContain('Removed connector e1')
  })

  it('puts a shape in a zone', async () => {
    await arch3d(['add-shape', file(), '--kind', 'zone', '--label', 'Sandbox'])
    const added = await arch3d(['add-shape', file(), '--kind', 'roundedBox', '--label', 'Worker', '--zone', 'Sandbox'])
    expect(added.code).toBe(EXIT.ok)
    const doc = await read()
    const zone = Object.values(doc.nodes).find((n) => n.label === 'Sandbox')!
    const worker = Object.values(doc.nodes).find((n) => n.label === 'Worker')!
    expect(Math.abs(worker.position.x - zone.position.x)).toBeLessThan(zone.size.width / 2)
    expect(Math.abs(worker.position.z - zone.position.z)).toBeLessThan(zone.size.depth / 2)
  })

  it('checks in words, with an exit code a script can stop on', async () => {
    const clean = path.join(root, 'clean.superglass.json')
    await arch3d(['new', 'Clean', '--file', clean])
    await arch3d(['add-shape', clean, '--kind', 'roundedBox', '--label', 'A', '--at', '0,0'])
    await arch3d(['add-shape', clean, '--kind', 'roundedBox', '--label', 'B', '--at', '400,0'])
    const fine = await arch3d(['check', clean])
    expect(fine.code).toBe(EXIT.ok)
    expect(fine.out).toMatch(/^Nothing to fix/)
    await arch3d(['add-shape', clean, '--kind', 'roundedBox', '--label', 'C', '--at', '40,20'])
    const found = await arch3d(['check', clean])
    expect(found.code).toBe(EXIT.refused)
    expect(found.out).toMatch(/1 thing to look at: 1 shape overlaps another\.\n- "A" \(n1\) and "C" \(n3\) overlap/)
    expect((await arch3d(['check', clean, '--json'])).json().findings[0]).toMatchObject({ kind: 'overlap', shapes: ['n1', 'n3'] })
  })

  it('tries a layout without changing anything, leaves a tidy diagram alone, and takes a change back', async () => {
    const tidy = path.join(root, 'tidy.superglass.json')
    await arch3d(['new', 'Tidy', '--file', tidy])
    await arch3d(['add-shape', tidy, '--kind', 'roundedBox', '--label', 'A', '--at', '0,0'])
    await arch3d(['add-shape', tidy, '--kind', 'roundedBox', '--label', 'B', '--at', '0,400'])
    const before = (await arch3d(['show', tidy])).out

    const kept = await arch3d(['layout', tidy])
    expect(kept.out).toContain('Left the arrangement as it is')
    expect(kept.err).toMatch(/Add "force": true to arrange it anyway/)
    expect((await arch3d(['show', tidy])).out).toBe(before)

    const tried = await arch3d(['layout', tidy, '--force', '--dry-run'])
    expect(tried.out).toMatch(/Arranged 1 layer \(moved \d shapes?\)\nDry run: nothing was changed\./)
    expect((await arch3d(['show', tidy])).out).toBe(before)

    expect((await arch3d(['layout', tidy, '--force'])).out).toMatch(/Arranged 1 layer/)
    expect((await arch3d(['show', tidy])).out).not.toBe(before)
    expect((await arch3d(['undo', tidy])).out).toContain('Took back the last change')
    expect((await arch3d(['show', tidy])).out).toBe(before)
    // Each undo goes one step further back, to the diagram before its second shape and then before its first.
    await arch3d(['undo', tidy])
    await arch3d(['undo', tidy])
    const nothing = await arch3d(['undo', tidy])
    expect(nothing.code).toBe(EXIT.refused)
    expect(nothing.err).toContain('nothing to undo')
  })

  it('names the connectors whose sides a layout sets back to automatic, in a dry run before anything moves', async () => {
    const sided = path.join(root, 'sided.superglass.json')
    await arch3d(['new', 'Sided', '--file', sided])
    await arch3d(['add-shape', sided, '--kind', 'roundedBox', '--label', 'A', '--at', '0,0'])
    await arch3d(['add-shape', sided, '--kind', 'roundedBox', '--label', 'B', '--at', '37,300'])
    await arch3d(['connect', sided, 'A', 'B', '--from-side', 'e', '--to-side', 'w'])
    const ends = async (): Promise<string[]> => {
      const edge = (await arch3d(['show', sided, '--json'])).json().document.edges.e1
      return [edge.source.side, edge.target.side]
    }

    const tried = await arch3d(['layout', sided, '--force', '--dry-run'])
    expect(tried.out).toMatch(/Arranged 1 layer \(moved \d shapes?, 1 connector back on automatic sides\)\nDry run: nothing was changed\./)
    expect(tried.err).toContain('starts again from automatic sides (e1)')
    expect(await ends()).toEqual(['e', 'w'])

    const done = await arch3d(['layout', sided, '--force'])
    expect(done.out).toMatch(/Arranged 1 layer \(moved \d shapes?, 1 connector back on automatic sides\)/)
    expect(done.err).toContain('starts again from automatic sides (e1)')
    expect(await ends()).toEqual(['auto', 'auto'])
  })
})

describe('which workspace a command uses', () => {
  it('says so, loudly, when it falls back to ./diagrams of the current folder', async () => {
    const here = await folder('somewhere')
    const made = await arch3d(['new', 'Checkout'], { cwd: here })
    expect(made.code).toBe(EXIT.ok)
    expect(made.err).toContain(`Note: no Superglass server is running, so this command works on the folder ${path.join(here, 'diagrams')}`)
    expect(made.err).toContain('--dir <folder>, set SUPERGLASS_DIR')
    // The result itself is unchanged, and JSON output stays JSON.
    expect((await arch3d(['list', '--json'], { cwd: here })).json().diagrams).toHaveLength(1)
  })

  it('stays quiet when the folder was chosen: --dir, SUPERGLASS_DIR or a file', async () => {
    const chosen = await folder('chosen')
    expect((await arch3d(['new', 'A', '--dir', chosen])).err).toBe('')
    expect((await arch3d(['list'], { env: { SUPERGLASS_DIR: chosen } })).err).toBe('')
    expect((await arch3d(['outline', path.join(chosen, 'a.superglass.json')])).err).toBe('')
  })

  it('names the agent session whose server it is leaving alone', async () => {
    const theirs = await folder('agent-session')
    const session = await startServer({ dir: theirs, port: 0, watch: false, startedBy: 'mcp' })
    try {
      const env = { SUPERGLASS_PORT: String(session.port) }
      const mine = await folder('mine')
      const listed = await arch3d(['list'], { cwd: mine, env })
      expect(listed.err).toContain(`belongs to an agent session and serves ${theirs}`)
      expect(listed.err).toContain(`--server ${session.url}`)
      const status = await arch3d(['status'], { cwd: mine, env })
      expect(status.code).toBe(EXIT.ok)
      expect(status.out).toContain(`Commands run from this folder do NOT use it: they work on ${path.join(mine, 'diagrams')}`)
      expect(status.out).toContain(`(process ${process.pid})`)
      // Asking for a server here is not answered with "already running": the one there serves another folder.
      const serve = await arch3d(['serve', '--background'], { cwd: mine, env })
      expect(serve.code).toBe(EXIT.refused)
      expect(serve.err).toContain('serving another folder')
      expect(serve.err).toContain('--port 0 --background')
      // And it is not this command's to stop.
      const stop = await arch3d(['stop'], { cwd: mine, env })
      expect(stop.code).toBe(EXIT.refused)
      expect(stop.err).toContain('stops with it')
      expect(await new (await import('./client')).ArchClient(session.url).health()).not.toBeNull()
    } finally {
      await session.close()
    }
  })
})

describe('hints never tell an agent to run something that does not return', () => {
  it('status, new and open all say "serve --background"', async () => {
    const here = await folder('hints')
    const status = await arch3d(['status'], { cwd: here })
    expect(status.code).toBe(EXIT.unavailable)
    expect(status.out).toContain('superglass serve --background')
    const made = await arch3d(['new', 'Checkout'], { cwd: here })
    expect(made.out).toContain('"npx superglass serve --background"')
    const open = await arch3d(['open', 'checkout', '--print'], { cwd: here })
    expect(open.code).toBe(EXIT.unavailable)
    expect(open.err).toMatch(/superglass serve --dir ".*" --background/)
    const stop = await arch3d(['stop'], { cwd: here })
    expect(stop.code).toBe(EXIT.unavailable)
    expect(stop.out).toContain('there is nothing to stop')
  })
})

describe('the catalogue for someone placing by hand', () => {
  it('finds concepts by the words of a request, with sizes and colours, and exits with 3 when nothing matches', async () => {
    const nightly = await arch3d(['catalogue', '--search', 'nightly schedule'])
    expect(nightly.code).toBe(EXIT.ok)
    expect(nightly.out).toMatch(/CONCEPT\s+SHAPE\s+SIZE\s+COLOUR\s+WHAT IT IS\nschedule\s+\w+\s+\d+x\d+\s+#[0-9a-f]{6}/)
    const none = await arch3d(['catalogue', '--search', 'zzzzqq'])
    expect(none.code).toBe(EXIT.notFound)
    const concept = (await arch3d(['catalogue', '--json'])).json().concepts.find((c: { id: string }) => c.id === 'webhook')
    expect(concept.size).toMatchObject({ width: expect.any(Number), depth: expect.any(Number), height: expect.any(Number) })
    expect(concept.fill).toMatch(/^#[0-9a-f]{6}$/)
  })
})
