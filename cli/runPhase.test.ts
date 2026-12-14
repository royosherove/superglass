import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { createDocument } from '../src/model/defaults'
import { runScenario } from '../src/testing/workedRun'
import { FIXTURE_PHASES, phasesFixture } from '../src/model/phasesFixture'
import { serializeDocument } from '../src/model/validate'
import { EXIT } from './errors'
import { run } from './run'

/**
 * A run as of a phase by two of the doors: `superglass run <diagram> --phase <name>`, worked out in the command's own
 * process, and `POST /api/diagrams/:id/runs` with "phase" (the MCP tool `run_scenario` sends its keys to that route).
 * And the phases of a drawing made, read back, refused and tried by `superglass apply` and `superglass outline`.
 */

let root: string
let dir: string
let running: RunningServer

async function arch3d(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const code = await run(args, { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: path.join(root, 'home') })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-phase-'))
  dir = path.join(root, 'ws')
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, 'three-phases.superglass.json'), serializeDocument(phasesFixture()))
  await writeFile(path.join(dir, 'no-phases.superglass.json'), serializeDocument(createDocument('No phases')))
  running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app') })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('superglass run --phase <name>', () => {
  it('prints the run of the drawing as of that phase, and says so', async () => {
    const pilot = await arch3d(['run', 'three-phases', '--phase', 'Pilot', '--dir', dir])
    expect(pilot.code).toBe(EXIT.ok)
    expect(pilot.out).toContain(runScenario(phasesFixture(), { phase: 'Pilot' }).headline)
    expect(pilot.out).toContain('This run is of the drawing as of “Pilot”.')
  })

  it('says of a run with no phase that it is of all phases at once', async () => {
    const all = await arch3d(['run', 'three-phases', '--dir', dir])
    expect(all.out).toContain('This run is of all phases at once: what a later phase takes away is still in it, and what a later phase changes is as it starts.')
  })

  it('refuses a name that is no phase, and --phase together with --keep, each in words', async () => {
    const none = await arch3d(['run', 'three-phases', '--phase', 'Never', '--dir', dir])
    expect(none.code).not.toBe(EXIT.ok)
    expect(none.err).toContain('No phase “Never”. The phases are “Today”, “Pilot”, “Scale”.')
    expect((await arch3d(['run', 'three-phases', '--phase', 'Pilto', '--dir', dir])).err).toContain('The phases are “Today”, “Pilot”, “Scale”. Did you mean "Pilot"?')
    const kept = await arch3d(['run', 'three-phases', '--phase', 'Pilot', '--keep', 'pilot', '--dir', dir])
    expect(kept.code).not.toBe(EXIT.ok)
    expect(kept.err).toContain('A run as of a phase is not kept yet')
  })
})

describe('superglass outline of a drawing with phases', () => {
  it('names the phases on the line behind the name, the counts and the settings, each by its id and its name', async () => {
    const outline = await arch3d(['outline', 'three-phases', '--dir', dir])
    expect(outline.code).toBe(EXIT.ok)
    expect(outline.out.split('\n')[3]).toBe(`Phases: ${FIXTURE_PHASES.today} "Today", ${FIXTURE_PHASES.pilot} "Pilot", ${FIXTURE_PHASES.scale} "Scale"`)
  })

  it('says in its help where the phases stand', async () => {
    const help = await arch3d(['outline', '--help'])
    expect(help.out.replace(/\s+/g, ' ')).toContain("a drawing's phases stand behind its name, its counts and its settings, by id and name.")
  })
})

describe('POST /api/diagrams/:id/runs with "phase"', () => {
  const runs = async (body: unknown): Promise<{ status: number; body: { text?: string; error?: string; totals?: unknown } }> => {
    const response = await fetch(`${running.url}/api/diagrams/three-phases/runs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { status: response.status, body: await response.json() }
  }

  it('answers the run of the drawing as of that phase', async () => {
    const scale = await runs({ phase: 'Scale' })
    expect(scale.status).toBe(200)
    expect(scale.body.totals).toEqual(runScenario(phasesFixture(), { phase: 'Scale' }).totals)
    expect(scale.body.text).toContain('This run is of the drawing as of “Scale”.')
  })

  it('refuses a name that is no phase with the phases there are', async () => {
    const none = await runs({ phase: 'Never' })
    expect(none.status).toBe(400)
    expect(none.body.error).toBe('No phase “Never”. The phases are “Today”, “Pilot”, “Scale”.')
  })
})

describe('superglass apply with the operations and the fields of phases', () => {
  const NO_PHASES = 'Phases: none. To add one, apply the operation setPhase with a "name".'
  /** Applies a list of operations from a file, as a person at a terminal does. */
  const apply = async (diagram: string, ops: unknown[], ...flags: string[]): Promise<{ code: number; out: string; err: string }> => {
    const file = path.join(root, 'ops.json')
    await writeFile(file, JSON.stringify(ops))
    return arch3d(['apply', diagram, file, '--dir', dir, ...flags])
  }
  const outline = async (diagram: string): Promise<string> => (await arch3d(['outline', diagram, '--dir', dir])).out

  it('the outline of a drawing with no phases says in one line how to add one', async () => {
    expect((await outline('no-phases')).split('\n')[3]).toBe(NO_PHASES)
  })

  it('a word that is no phase and a name that is no operation are refused with the way: the nearest name, and setPhase', async () => {
    const off = await apply('three-phases', [{ op: 'addShape', label: 'Late', phase: 'Pilto' }])
    expect(off.code).not.toBe(EXIT.ok)
    expect(off.err).toContain('"phase": No phase “Pilto”. The phases are “Today”, “Pilot”, “Scale”. Did you mean "Pilot"?')
    const none = await apply('no-phases', [{ op: 'addShape', label: 'Late', phase: 'Pilot' }])
    expect(none.err).toContain('This drawing has no phases. To add one, apply the operation setPhase with a "name".')
    const wrongName = await apply('no-phases', [{ op: 'addPhase', name: 'Pilot' }])
    expect(wrongName.code).not.toBe(EXIT.ok)
    expect(wrongName.err).toContain('there is no operation called "addPhase". A phase is made, renamed and moved by the operation setPhase')
    expect((await outline('no-phases')).split('\n')[3]).toBe(NO_PHASES)
  })

  it('a dry run of removePhase with "into" names what would be deleted, and the drawing is unchanged', async () => {
    const tried = await apply('three-phases', [{ op: 'removePhase', phase: 'Pilot', into: 'after' }], '--dry-run')
    expect(tried.code).toBe(EXIT.ok)
    expect(tried.out).toContain('It was merged into p_scale “Scale”.')
    expect(tried.out).toContain('Deleted with it, being in no other phase: n_reviewer_agent_checklist "Checklist" in g_reviewer_agent')
    const after = await outline('three-phases')
    expect(after.split('\n')[3]).toBe(`Phases: ${FIXTURE_PHASES.today} "Today", ${FIXTURE_PHASES.pilot} "Pilot", ${FIXTURE_PHASES.scale} "Scale"`)
    expect(after).toContain('n_reviewer_agent_checklist "Checklist"')
  })

  it('one batch makes the phases and the shapes in them, and the outline reads them back', async () => {
    const made = await apply('no-phases', [
      { op: 'setPhase', name: 'Usual way' },
      { op: 'setPhase', name: 'Software factory' },
      { op: 'addShape', label: 'Developer', until: 'Software factory' },
      { op: 'addShape', label: 'Coding agent', phase: 'software factory' },
    ])
    expect(made.code).toBe(EXIT.ok)
    expect(made.out).toContain('Added the phase p2 “Software factory”: it is phase 2 of 2')
    const read = await outline('no-phases')
    expect(read.split('\n')[3]).toBe('Phases: p1 "Usual way", p2 "Software factory"')
    expect(read).toMatch(/n1 "Developer" [^\n]*, gone from p2/)
    expect(read).toMatch(/n2 "Coding agent" [^\n]*, comes in with p2/)
  })
})
