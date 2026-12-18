import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { applyOps } from '../../src/api/ops'
import type { ArchDocument } from '../../src/model/types'
import type { Io } from '../io'
import { ASK_TABLES, readAsks } from './asks'
import type { Ask } from './asks'
import { EXAMPLES } from './examples'
import { added, othersChanged } from './nothingElse'
import { isOrange, scenariosNamed, shapesNamed } from './reading'

const [between, rename, intoZone, oneMoreStep, orange] = ASK_TABLES.everyday
const [drawing] = ASK_TABLES.drawing

const copyOf = (ask: Ask): ArchDocument => {
  if (ask.example === null) throw new Error(`${ask.name} has no example.`)
  return EXAMPLES[ask.example]()
}

/** What a turn left: whether the ask's proof holds, and how many things that are not its own differ. */
const after = (ask: Ask, ops: readonly unknown[]): { done: boolean; differ: number } => {
  const before = copyOf(ask)
  const { doc } = applyOps(before, ops)
  const own = ask.own === 'everything' || ask.own === undefined ? added(before, doc) : ask.own(before, doc)
  return { done: ask.proof?.(before, doc) ?? false, differ: othersChanged(before, doc, own) }
}

/** The fewest operations that do each everyday ask: what one apply_ops call of a quick agent holds. */
const ANSWERS: ReadonlyArray<[Ask, unknown[]]> = [
  [
    between,
    [
      { op: 'addShape', label: 'Security scan', concept: 'step' },
      { op: 'updateConnector', connector: { from: 'Pull request', to: 'CI pipeline' }, to: 'Security scan' },
      { op: 'connect', from: 'Security scan', to: 'CI pipeline' },
    ],
  ],
  [rename, [{ op: 'updateShape', shape: 'Reviewers', label: 'Code reviewers' }]],
  [intoZone, [{ op: 'updateShape', shapes: ['RAG DB', 'AWS context', 'LLM gateway'], in: 'Loaded on demand' }]],
  [oneMoreStep, [{ op: 'setScenario', scenario: 'A ticket becomes a merged pull request', addStep: { hops: [{ connector: { from: 'New ticket', to: 'Coding agent' } }], say: 'The next ticket comes in.' } }]],
  [orange, [{ op: 'updateShape', shape: 'Merge queue', style: { fill: 'orange' } }]],
]

describe('the everyday asks', () => {
  it('are five, and each name an ask uses fits exactly one shape or story of its example', () => {
    expect(ASK_TABLES.everyday).toHaveLength(5)
    for (const ask of ASK_TABLES.everyday) {
      const example = copyOf(ask)
      expect(ask.uses.length, ask.name).toBeGreaterThan(0)
      for (const name of ask.uses) {
        expect(shapesNamed(example, name).length + scenariosNamed(example, name).length, `${ask.name}: ${name}`).toBe(1)
      }
    }
  })

  it.each(ANSWERS)('"$name": the fewest operations leave the drawing as asked and nothing else changed', (ask, ops) => {
    expect(after(ask, ops)).toEqual({ done: true, differ: 0 })
  })

  it.each(ASK_TABLES.everyday)('"$name": the copy as it is made does not hold what is asked', (ask) => {
    expect(after(ask, [])).toEqual({ done: false, differ: 0 })
  })

  it('a shape that only hangs off Pull request is not "after" it: the work still passes it by', () => {
    const hangs = [{ op: 'addShape', label: 'Security scan', concept: 'step' }, { op: 'connect', from: 'Pull request', to: 'Security scan' }]
    expect(after(between, hangs)).toEqual({ done: false, differ: 0 })
    // Joined on to CI pipeline while Pull request still hands on to CI pipeline itself: beside the flow, not in it.
    expect(after(between, [...hangs, { op: 'connect', from: 'Security scan', to: 'CI pipeline' }]).done).toBe(false)
  })

  it('"after" holds too where Pull request\'s connector is removed and two new ones are drawn, and the stories that lost a step are counted', () => {
    const redrawn = [
      { op: 'addShape', label: 'security scan', concept: 'step' },
      { op: 'removeConnector', connector: { from: 'Pull request', to: 'CI pipeline' } },
      { op: 'connect', from: 'Pull request', to: 'security scan' },
      { op: 'connect', from: 'security scan', to: 'CI pipeline' },
    ]
    // The stories that went along the removed connector lost that step: the two of them are what else changed.
    const example = copyOf(between)
    const along = (example.factory?.scenarios ?? []).filter((scenario) => scenario.steps.some((step) => step.hops.some((hop) => example.edges[hop.edge].target.nodeId === 'n_ci' && example.edges[hop.edge].source.nodeId === 'n_pull_request')))
    expect(along).toHaveLength(2)
    expect(after(between, redrawn)).toEqual({ done: true, differ: along.length })
  })

  it('"nothing else" counts a shape that was moved besides, a connector that went and a story that changed', () => {
    const [, answer] = ANSWERS[0]
    expect(after(between, [...answer, { op: 'updateShape', shape: 'Main branch', position: { x: 0, z: 2000 } }])).toEqual({ done: true, differ: 1 })
    expect(after(between, [...answer, { op: 'removeConnector', connector: { from: 'New ticket', to: 'Coding agent' } }]).differ).toBeGreaterThanOrEqual(1)
    expect(after(rename, [{ op: 'updateShape', shape: 'Reviewers', label: 'Code reviewers' }, { op: 'addShape', label: 'Unasked', concept: 'step' }])).toEqual({ done: true, differ: 1 })
  })

  it('a step that goes along another connector, or two steps, is not the step that was asked', () => {
    const step = (from: string, to: string) => ({ hops: [{ connector: { from, to } }], say: 'x' })
    const story = 'A ticket becomes a merged pull request'
    expect(after(oneMoreStep, [{ op: 'setScenario', scenario: story, addStep: step('Coding agent', 'Pull request') }]).done).toBe(false)
    expect(after(oneMoreStep, [{ op: 'setScenario', scenario: story, addStep: step('New ticket', 'Coding agent') }, { op: 'setScenario', scenario: story, addStep: step('New ticket', 'Coding agent') }]).done).toBe(false)
  })
})

describe('orange', () => {
  it.each(['#ff9a3d', '#ff8800', '#f6a23c', '#e8590c', '#f80', '#F93'])('%s is orange', (color) => expect(isOrange(color)).toBe(true))
  it.each(['#2da44e', '#ff0000', '#ffff00', '#ffffff', '#1a0d00', '#8a7a6a', '#f00', '#f8', 'orange', 'auto'])('%s is not', (color) => expect(isOrange(color)).toBe(false))
})

describe('the drawing ask', () => {
  const empty = applyOps(copyOf(rename), [{ op: 'removeShape', shapes: Object.keys(copyOf(rename).nodes) }]).doc
  const shapes = ['Inbox', 'Triage agent', 'Answer', 'Customer'].map((label) => ({ op: 'addShape', label, concept: 'step' }))
  const chain = [{ op: 'connect', from: 'Inbox', to: 'Triage agent' }, { op: 'connect', from: 'Triage agent', to: 'Answer' }]

  it('is on an empty diagram, and the whole drawing is its own', () => {
    expect(drawing).toMatchObject({ example: null, own: 'everything', message: "Draw a factory for: a help desk that answers customers' emails." })
  })

  it('holds with four shapes that are each joined by a connector, and not with one left alone or with three', () => {
    expect(drawing.proof?.(empty, applyOps(empty, [...shapes, ...chain, { op: 'connect', from: 'Answer', to: 'Customer' }]).doc)).toBe(true)
    expect(drawing.proof?.(empty, applyOps(empty, [...shapes, ...chain]).doc)).toBe(false)
    expect(drawing.proof?.(empty, applyOps(empty, [...shapes.slice(0, 3), ...chain]).doc)).toBe(false)
  })
})

describe('--asks', () => {
  const io = async (): Promise<Io> => {
    const cwd = await mkdtemp(path.join(tmpdir(), 'arch3d-asks-'))
    return { out: () => undefined, err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd, home: cwd }
  }

  it('takes a table by its name', async () => {
    expect(await readAsks('everyday', await io())).toEqual({ table: 'everyday', asks: ASK_TABLES.everyday })
    expect((await readAsks('drawing', await io())).asks).toEqual([drawing])
  })

  it('takes a name of every object for a file, as any word that is no table', async () => {
    for (const name of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__']) {
      await expect(readAsks(name, await io())).rejects.toThrow(`--asks takes ${Object.keys(ASK_TABLES).join(' or ')}, or a file: there is no file`)
    }
  })

  it('takes a file of asks: each has no proof, and what its turn adds is its own', async () => {
    const at = await io()
    await writeFile(path.join(at.cwd, 'mine.json'), JSON.stringify([{ message: 'fake:add', example: 'review-bottleneck' }, { message: 'fake:hello' }]))
    const { table, asks } = await readAsks('mine.json', at)
    expect(table).toBe(path.join(at.cwd, 'mine.json'))
    expect(asks).toEqual([
      { name: 'fake:add', example: 'review-bottleneck', message: 'fake:add', uses: [] },
      { name: 'fake:hello', example: null, message: 'fake:hello', uses: [] },
    ])
  })

  it('refuses a name that is no table and no file, a file that is no list of asks, and an example there is not', async () => {
    const at = await io()
    await expect(readAsks('everday', at)).rejects.toThrow(/--asks takes everyday or drawing, or a file: there is no file .*everday/)
    await writeFile(path.join(at.cwd, 'not.json'), '{"message": "x"}')
    await expect(readAsks('not.json', at)).rejects.toThrow(/not\.json is not a JSON list of asks/)
    await writeFile(path.join(at.cwd, 'where.json'), JSON.stringify([{ message: 'x', example: 'nowhere' }]))
    await expect(readAsks('where.json', at)).rejects.toThrow(/names the example "nowhere"\. The examples there are: ticket-to-pull-request, review-bottleneck, ai-software-factory\./)
  })
})
