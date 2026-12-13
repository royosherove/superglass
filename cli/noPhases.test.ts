import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { noPhasesSaid } from '../src/api/phasesSaid'
import { createDocument } from '../src/model/defaults'
import { scenariosOf } from '../src/model/factory'
import { phasesFixture } from '../src/model/phasesFixture'
import { serializeDocument } from '../src/model/validate'
import { ticketToPullRequest } from '../src/samples/factory/ticketToPullRequest'
import { run } from './run'

/**
 * `superglass view <diagram> scenario <name> --view phases`: on a drawing with no phases the answer ends with
 * what a phase is and how one is added, the lines the MCP tool show_scenario says; on a drawing that has phases
 * nothing is added.
 */

let root: string
let dir: string
let running: RunningServer

async function view(diagram: string, scenario: string, viewId: string): Promise<string> {
  const out: string[] = []
  await run(['view', diagram, 'scenario', scenario, '--view', viewId, '--server', running.url], { out: (text) => out.push(text), err: () => {}, outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: path.join(root, 'home') })
  return out.join('\n')
}

const firstScenario = (document: ReturnType<typeof createDocument>): string => scenariosOf(document)[0].name
const said = noPhasesSaid(createDocument()).join('\n')

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-no-phases-'))
  dir = path.join(root, 'ws')
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, 'three-phases.superglass.json'), serializeDocument(phasesFixture()))
  await writeFile(path.join(dir, 'ticket.superglass.json'), serializeDocument(ticketToPullRequest()))
  running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app') })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('superglass view <diagram> scenario <name> --view phases', () => {
  it('ends, on a drawing with no phases, with what a phase is and how one is added', async () => {
    expect((await view('ticket', firstScenario(ticketToPullRequest()), 'phases')).split('\n').slice(-2).join('\n')).toBe(said)
  })

  it('adds nothing on a drawing that has phases, and nothing for another view', async () => {
    expect(await view('three-phases', firstScenario(phasesFixture()), 'phases')).not.toContain('no phases yet')
    expect(await view('ticket', firstScenario(ticketToPullRequest()), 'story')).not.toContain('no phases yet')
  })
})
