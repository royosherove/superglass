import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from './app'
import type { RunningServer } from './app'

/**
 * The header in which an export says the phase that it is of. A name of a phase is a person's or a program's
 * text: an operation takes one that holds half of a pair of surrogates, which no header can carry as it is.
 */

/** The first half of a pair, alone. */
const HALF = String.fromCodePoint(0xd83d)
/** What stands in a text for a letter that could not be read. */
const UNREADABLE = String.fromCodePoint(0xfffd)

let dir: string
let running: RunningServer

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'phase-header-'))
  running = await startServer({ dir, port: 0, watch: false, agents: false })
  await running.workspace.create({
    id: 'halved',
    name: 'Halved',
    ops: [
      { op: 'addShape', concept: 'service', label: 'Orders' },
      { op: 'setPhase', name: `Pilot${HALF}` },
      { op: 'setPhase', name: `${HALF}Scale` },
    ],
  })
})

afterAll(async () => {
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('an export as of a phase whose name holds half of a pair', () => {
  it.each([
    [`Pilot${HALF}`, `Pilot${UNREADABLE}`],
    [`${HALF}Scale`, `${UNREADABLE}Scale`],
  ])('is made, says the phase in a header that decodes, and names its file after it (%j)', async (phase, said) => {
    const response = await fetch(`${running.url}/api/diagrams/halved/export`, { method: 'POST', body: JSON.stringify({ format: 'svg', options: { phase } }) })
    expect(response.status, await response.clone().text()).toBe(200)
    expect(decodeURIComponent(response.headers.get('x-superglass-phase') ?? '')).toBe(said)
    expect(response.headers.get('content-disposition')).toMatch(/filename="Halved, as of [^"]*(Pilot|Scale)[^"]*\.svg"/)
    expect(await response.text()).toContain('<svg')
  })
})
