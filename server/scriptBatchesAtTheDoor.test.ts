import { readdirSync, readFileSync, statSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MAX_OPS } from '../src/api/ops'
import { SCRIPT_BOUNDS } from '../src/api/takeScript'
import { ORCHARD, seededScript } from '../src/api/testing/seededScripts'
import { startServer } from './app'
import type { RunningServer } from './app'

/**
 * The export of a recording refuses a script that holds a step with operations, whatever the step holds, and
 * the saved drawing keeps its bytes and its revision. A server of the row with no agents and no built app: no
 * browser is asked.
 */

const BATCHES_NOT_TAKEN = (step: number): string => `steps[${step}]: a step with "ops" is a batch of operations, and batches are not taken yet: a script takes the view commands view, showOnly, showAll, focusLayers, openDiagram and closeDiagram.`
const TOO_DEEP = 'A script nests lists and objects 8 deep at the most, itself counted: its steps, their view commands, and what a view command holds.'
const TOO_HEAVY = 'A script is 2 MB of text at the most.'

let dir: string
let running: RunningServer

/** Every file of the workspace with its bytes. */
function filesKept(): Record<string, string> {
  const names = (readdirSync(dir, { recursive: true }) as string[]).filter((name) => statSync(path.join(dir, name)).isFile())
  return Object.fromEntries(names.sort().map((name) => [name, readFileSync(path.join(dir, name)).toString('base64')]))
}

async function revision(): Promise<unknown> {
  const answer = await fetch(`${running.url}/api/diagrams/orchard`)
  return ((await answer.json()) as { revision: unknown }).revision
}

/** The answer of the export of a recording as mp4 to this script: its status and its sentence. */
async function filmOf(script: unknown): Promise<{ status: number; error: unknown }> {
  const answer = await fetch(`${running.url}/api/diagrams/orchard/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'mp4', options: { what: 'recording', script } }) })
  return { status: answer.status, error: ((await answer.json()) as { error?: unknown }).error }
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'script-batches-'))
  running = await startServer({ dir, port: 0, appDir: path.join(dir, 'no-app'), watch: false, agents: false })
  await running.workspace.create({ id: 'orchard', name: 'Orchard', document: ORCHARD })
})

afterAll(async () => {
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

const ALL = { at: 0, actions: [{ type: 'showAll' }] }
const relabels = (count: number): unknown[] => Array.from({ length: count }, (_, n) => ({ op: 'updateShape', shape: 'press', label: `P${n}` }))
const batches = (count: number): unknown[] => Array.from({ length: count }, (_, n) => ({ at: n, ops: relabels(1) }))
/** A batch whose operation nests this deep, the script counted. */
const nested = (deep: number): unknown => {
  let share: unknown = 1
  for (let depth = deep; depth > 10; depth -= 1) share = [share]
  return { at: 1, ops: [{ op: 'setScenario', scenario: 'Harvest', whatIfs: [{ name: 'A slower press', changes: [{ shape: 'press', set: { outcomes: { done: share } } }] }] }] }
}

describe('a script with a step with ops at the export of a recording', () => {
  it('is answered 400 in the sentence of the door, and the saved drawing keeps its bytes and its revision', async () => {
    const before = { files: filesKept(), revision: await revision() }
    expect(Object.keys(before.files).length).toBeGreaterThan(0)

    for (let seed = 1; seed <= 20; seed += 1) {
      const script = seededScript(seed)
      const first = script.findIndex((step) => step.ops)
      expect(await filmOf(script)).toEqual({ status: 400, error: BATCHES_NOT_TAKEN(first) })
    }

    // At each bound of a step with operations and one past it: such steps, the operations of one step and of all.
    for (const script of [batches(60), batches(61), [ALL, { at: 1, ops: relabels(MAX_OPS) }], [ALL, { at: 1, ops: relabels(MAX_OPS + 1) }], [ALL, { at: 1, ops: relabels(5000) }, { at: 2, ops: relabels(5001) }]]) {
      const first = (script as Array<{ ops?: unknown }>).findIndex((step) => step.ops)
      expect(await filmOf(script)).toEqual({ status: 400, error: BATCHES_NOT_TAKEN(first) })
    }
    // What an operation nests deeper than a view step, and a script past its weight, are told so by the walk of the door.
    expect(await filmOf([ALL, { at: 1, ops: [{ op: 'removeShape', shape: 'press' }] }])).toEqual({ status: 400, error: BATCHES_NOT_TAKEN(1) })
    for (const deep of [10, 12, 13]) expect(await filmOf([ALL, nested(deep)])).toEqual({ status: 400, error: TOO_DEEP })
    expect(await filmOf([ALL, { at: 1, ops: [{ op: 'updateShape', shape: 'press', label: 'x'.repeat(SCRIPT_BOUNDS.bytes) }] }])).toEqual({ status: 400, error: TOO_HEAVY })

    expect(await revision()).toBe(before.revision)
    expect(filesKept()).toEqual(before.files)
  })
})
