import { describe, expect, it, vi } from 'vitest'
import { createNode } from '../model/defaults'
import type { ArchDocument, EdgeItem, NodeItem } from '../model/types'
import { readYaml, YAML_LIMITS } from '../yaml'
import { acrossFiles } from './acrossFiles'
import { drawFactory } from './draw'
import { FIELDS, GATE_SAYS, STAGE_SAYS, UNNAMED } from './fields'
import type { Drawn } from './fields'
import { folderByHand } from './folderByHand'
import type { HandNotWritten, HandRefused } from './folderByHand'
import { handRefusedAnswer, handRefusedLines } from './handSaid'
import { FACTORY_DRAWING_LIMITS, FACTORY_FOLDER_LIMITS } from './limits'
import type { Factory, OpenedFile } from './model'
import { readFactory } from './read'
import { specChecked } from './schema'
import { mapOf, valueOf, wordOf } from './value'

vi.mock('./read', async (original) => {
  const actual = await original<typeof import('./read')>()
  return { ...actual, readFactory: vi.fn(actual.readFactory) }
})

/**
 * The workflow of a factory that was drawn by hand: a start, stages, an end and the lines between them become
 * the blueprint of factory.yaml, the reader draws the written folder as the same drawing, and each thing that
 * a file does not take is refused by a kind of its own or counted as not written.
 */

type Drawing = Pick<ArchDocument, 'nodes' | 'edges' | 'diagrams'>

const code = (...points: number[]): string => String.fromCodePoint(...points)
const LINE_BREAK = code(0x0a)

let made = 0
function shape(kind: Drawn | null, label?: string, facts?: Record<string, string>): NodeItem {
  made += 1
  const node = createNode({ ...(kind === null ? {} : { concept: FIELDS[kind].concept }), layerId: 'floor', id: `shape-${made}` })
  return { ...node, ...(label === undefined ? {} : { label }), ...(facts === undefined ? {} : { factory: { facts } }) }
}

/** A line between two shapes, with the words that it bears. */
function line(from: NodeItem, to: NodeItem, label = ''): EdgeItem {
  made += 1
  return { id: `line-${made}`, source: { nodeId: from.id, side: 'auto' }, target: { nodeId: to.id, side: 'auto' }, label } as EdgeItem
}

const drawing = (shapes: readonly NodeItem[], lines: readonly EdgeItem[] = []): Drawing => ({ nodes: Object.fromEntries(shapes.map((one) => [one.id, one])), edges: Object.fromEntries(lines.map((one) => [one.id, one])) })

const card = (): NodeItem => shape('configuration', 'Clay yard', { 'workerDefaults.harness.type': 'bench', 'workerDefaults.harness.model': 'fable-large' })
const stage = (label: string, facts: Record<string, string> = { prompt: 'Shape it.' }): NodeItem => shape('stage', label, facts)
const gate = (label: string, facts: Record<string, string> = { prompt: 'Is it good?', outputs: 'yes or no' }): NodeItem => shape('gate', label, facts)

const decoder = new TextDecoder('utf-8', { fatal: true })
const textOf = (files: readonly OpenedFile[], path: string): string => decoder.decode(files.find((file) => file.path === path)?.bytes)

function madeOf(doc: Drawing): { files: OpenedFile[]; notWritten: HandNotWritten[] } {
  const answer = folderByHand(doc)
  if ('refused' in answer) throw new Error(`refused: ${JSON.stringify(answer.refused).slice(0, 600)}`)
  return answer
}

function refusedOf(doc: Drawing, limits = FACTORY_FOLDER_LIMITS): { found: number; kept: HandRefused[] } {
  const answer = folderByHand(doc, limits)
  if ('files' in answer) throw new Error(`made: ${answer.files.map((file) => file.path).join(', ')}`)
  return answer.refused
}

/** A pottery with a start, four stages, a way back, a way from a stage to itself, two ways on with words and an end; `names`: the names of its four stages. */
function pottery(names: readonly [string, string, string, string] = ['wedge', 'throw', 'trim', 'fire']) {
  const yard = card()
  const lead = shape('foreman', 'yard lead')
  const thrower = shape('worker', 'thrower')
  const glazer = shape('worker', 'glazer')
  const start = shape('start')
  const wedge = stage(names[0], { prompt: 'Knead the clay until no air is left in it.' })
  const thrown = stage(names[1], { prompt: 'Raise the wall on the wheel.', inputs: 'one ball of clay' })
  const trim = stage(names[2], { prompt: 'Cut the foot.', outputs: 'a pot that stands' })
  const fire = stage(names[3], { prompt: 'Glaze it and fire it.' })
  const end = shape('end')
  const without = [yard, lead, thrower, glazer]
  const shapes = [...without, start, wedge, thrown, trim, fire, end]
  const lines = [
    line(start, wedge),
    line(wedge, thrown),
    line(thrown, trim, 'the wall is even'),
    line(thrown, thrown, 'the wall wobbles'),
    line(trim, wedge, 'it cracked'),
    line(trim, fire, 'it holds'),
    line(fire, end),
    line(wedge, lead),
    line(thrown, thrower),
    line(trim, thrower),
    line(fire, glazer),
  ]
  return { doc: drawing(shapes, lines), without: drawing(without), shapes, lines, parts: { yard, lead, thrower, glazer, start, wedge, thrown, trim, fire, end } }
}

const lines = (...all: string[]): string => all.map((one) => `${one}${LINE_BREAK}`).join('')

const POTTERY_YAML = lines(
  'schemaVersion: "0.1"',
  'name: Clay yard',
  'repositories: []',
  'workerDefaults:',
  '  harness:',
  '    type: bench',
  '    model: fable-large',
  'blueprint:',
  '  worker: yard lead',
  '  start:',
  '    to: wedge',
  '  stages:',
  '    wedge:',
  '      worker: yard lead',
  '      prompt: Knead the clay until no air is left in it.',
  '      to: throw',
  '    throw:',
  '      worker: thrower',
  '      prompt: Raise the wall on the wheel.',
  '      inputs: one ball of clay',
  '      to:',
  '        - stage: trim',
  '          when: the wall is even',
  '        - stage: throw',
  '          when: the wall wobbles',
  '    trim:',
  '      worker: thrower',
  '      prompt: Cut the foot.',
  '      outputs: a pot that stands',
  '      to:',
  '        - stage: wedge',
  '          when: it cracked',
  '        - stage: fire',
  '          when: it holds',
  '    fire:',
  '      worker: glazer',
  '      prompt: Glaze it and fire it.',
  '      to: end',
)

describe('a start, four stages and an end become the blueprint of factory.yaml', () => {
  it('writes the worker of the blueprint, the start, the stages in the order of the shapes and the ways on in the order of the lines, to the letter', () => {
    const { files, notWritten } = madeOf(pottery().doc)
    expect(textOf(files, 'factory.yaml')).toBe(POTTERY_YAML)
    expect(notWritten).toEqual([{ why: 'noRepository' }])
  })

  it('adds no file and no path to the files of the same drawing without its workflow, whatever a stage is named', () => {
    const paths = madeOf(pottery().without).files.map((file) => file.path)
    expect(paths).toEqual(['factory.yaml', 'workers/yard lead/worker.md', 'workers/thrower/worker.md', 'workers/glazer/worker.md'])
    for (const names of [['x..', 'a~b', 'x-rf', 'no way'], ['v0.1', 'nullable', '__proto__', 'constructor']] as const) {
      const { files } = madeOf(pottery(names).doc)
      expect(files.map((file) => file.path)).toEqual(paths)
      const stages = mapOf(valueOf(mapOf(valueOf(mapOf((readYaml(textOf(files, 'factory.yaml')) as { value: never }).value), 'blueprint')), 'stages'))
      expect(stages?.entries.map((entry) => entry.key)).toEqual(names)
    }
  })

  it('lays each gate under the stage whose line leads to it, in the order of the lines, the words of that line as its when', () => {
    const { shapes, lines: drawn, parts } = pottery()
    const [look, weigh] = [gate('look it over', { prompt: 'Is the glaze even?', outputs: 'yes or no' }), gate('weigh', { prompt: 'How heavy is it?', outputs: 'a number of grams' })]
    const { files, notWritten } = madeOf(drawing([...shapes, weigh, look], [...drawn, line(parts.fire, look, 'the pot is for sale'), line(parts.fire, weigh), line(look, parts.end)]))
    expect(textOf(files, 'factory.yaml')).toBe(
      POTTERY_YAML + lines('      gates:', '        look it over:', '          when: the pot is for sale', '          prompt: "Is the glaze even?"', '          outputs: yes or no', '        weigh:', '          prompt: "How heavy is it?"', '          outputs: a number of grams'),
    )
    expect(notWritten).toEqual([{ why: 'lines', lines: 1 }, { why: 'noRepository' }])
    const factory = readFactory(files) as Factory
    expect([specChecked(factory).found, acrossFiles(factory, { notWhole: [], leftOut: [] }).found]).toEqual([0, 0])
  })

  it.each([['two dots and a slash', '../'], ['the whole path of a file of the system', '/etc/hosts']])('refuses a stage named %s, and gives no file at all', (_, name) => {
    const answer = folderByHand(pottery([name, 'throw', 'trim', 'fire']).doc)
    expect(answer).toEqual({ refused: { found: 1, kept: [{ why: 'stageNameWithSlash', shape: name }] } })
  })

  it('gives a factory.yaml of which the reader refuses nothing and in which its two checks find nothing', () => {
    const factory = readFactory(madeOf(pottery().doc).files) as Factory
    expect('refused' in factory).toBe(false)
    expect(factory.unread).toEqual([])
    expect(specChecked(factory)).toEqual({ files: 4, found: 0, kept: [] })
    expect(acrossFiles(factory, { notWhole: [], leftOut: [] })).toEqual({ found: 0, kept: [] })
  })

  it('holds the labels that a drawing of a folder gives a start and an end against the two shapes of the pack', () => {
    expect([shape('start').label, shape('end').label]).toEqual([UNNAMED.start, UNNAMED.end])
  })
})

/** Numbers from a seed: the same row on any day. */
function seeded(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 0x1_0000_0000) * below)
  }
}

const STAGE_NAMES = ['wedge', 'Throw pots', 'trim-2', 'a~b', 'x..', 'no way', 'v0.1', 'nullable', '__proto__', 'constructor', 'x-rf', 'toString', 'x---', `gla${code(0xe7)}ure`, 'Wedge']
const WORDS = ['the wall is even', 'it cracked: twice', 'no', '- a dash', '12', `two${LINE_BREAK}lines`, `an escape ${code(0x1b)}[2J`, '"quoted"', "it's dry", '#', 'x'.repeat(300), `caf${code(0xe9)} `]
const HANDS = ['thrower', 'glazer', 'kiln hand']

interface Seeded {
  doc: Drawing
  /** The stages in the order of the drawing, each with its ways on in the order of the lines and who does it. */
  stages: Array<{ name: string; says: Record<string, string>; ways: Array<{ to: string; when?: string }>; gates: Array<{ name: string; when?: string; says: Record<string, string> }>; worker: string }>
  start: Array<{ to: string; when?: string }>
  shapes: string[]
  left: number
}

/** A made drawing with a workflow that the maker takes: the end is reached from every stage, several ways on bear words, and some lines say no part of it. */
function seededDrawing(next: (below: number) => number): Seeded {
  const lead = shape('foreman', 'yard lead')
  const hands = HANDS.slice(0, next(HANDS.length + 1)).map((name) => shape('worker', name))
  const names = [...STAGE_NAMES].sort(() => next(3) - 1).slice(0, 1 + next(5))
  const says = (): Record<string, string> => ({ prompt: WORDS[next(WORDS.length)], ...(next(3) === 0 ? { inputs: WORDS[next(WORDS.length)] } : {}), ...(next(3) === 0 ? { outputs: WORDS[next(WORDS.length)] } : {}) })
  const stages = names.map((name) => ({ name, says: says(), node: undefined as unknown as NodeItem, ways: [] as Seeded['stages'][number]['ways'], gates: [] as Seeded['stages'][number]['gates'], worker: '' }))
  const gateShapes: NodeItem[] = []
  for (const one of stages) one.node = stage(one.name, one.says)
  const start = shape('start')
  const end = shape('end')
  const all: EdgeItem[] = []
  const way = (from: NodeItem, to: number, words: boolean): { to: string; when?: string } => {
    const when = words ? WORDS[next(WORDS.length)] : undefined
    all.push(line(from, to === stages.length ? end : stages[to].node, when))
    return { to: to === stages.length ? 'end' : stages[to].name, ...(when === undefined ? {} : { when }) }
  }
  const startWays = next(3) === 0 && stages.length > 1 ? [way(start, 0, true), way(start, 1 + next(stages.length - 1), true)] : [way(start, 0, next(4) === 0)]
  let left = 0
  stages.forEach((one, nth) => {
    const more = next(3)
    // The first way on leads to the next stage or to the end, so the end is reached; the others lead anywhere, back and to the stage itself too.
    one.ways.push(way(one.node, nth + 1, more > 0 || next(4) === 0))
    for (let extra = 0; extra < more; extra += 1) one.ways.push(way(one.node, next(stages.length + 1), true))
    for (const name of next(3) === 0 ? ['sign-off', 'a~b', 'nullable'].slice(0, 1 + next(3)) : []) {
      const said = { prompt: WORDS[next(WORDS.length)], outputs: WORDS[next(WORDS.length)] }
      const when = next(2) === 0 ? WORDS[next(WORDS.length)] : undefined
      const waits = gate(name, said)
      gateShapes.push(waits)
      all.push(line(one.node, waits, when))
      one.gates.push({ name, says: said, ...(when === undefined ? {} : { when }) })
    }
    const who = [lead, ...hands][next(hands.length + 1)]
    one.worker = who.label
    all.push(line(one.node, who))
    if (next(4) === 0) {
      all.push(line(who, one.node, 'not a way on'))
      left += 1
    }
  })
  const yard = card()
  if (next(2) === 0) {
    all.push(line(yard, lead), line(end, start))
    left += 2
  }
  const shapes = [yard, lead, ...hands, start, ...stages.map((one) => one.node), ...gateShapes, end]
  return { doc: drawing(shapes, all), stages: stages.map(({ name, says: said, ways, gates, worker }) => ({ name, says: said, ways, gates, worker })), start: startWays, shapes: shapes.map((one) => `${one.concept} ${one.label}`), left }
}

describe('the round trip of a workflow loses nothing', () => {
  it('draws, of each of 200 seeded drawings, the same shapes, the stages in their order and the same lines, each way on in its order, and keeps every word that is not drawn in the file', () => {
    const next = seeded(8125)
    for (let nth = 0; nth < 200; nth += 1) {
      const { doc, stages, start, shapes, left } = seededDrawing(next)
      const { files, notWritten } = madeOf(doc)
      const factory = readFactory(files) as Factory
      const ops = drawFactory(factory).ops
      const drawn = ops.flatMap((op) => (op.op === 'addShape' ? [op] : []))
      const named = new Map(drawn.map((op) => [op.id, `${op.concept} ${op.label ?? shape(op.concept === FIELDS.start.concept ? 'start' : 'end').label}`]))
      expect([...named.values()].sort()).toEqual([...shapes].sort())
      expect(drawn.filter((op) => op.concept === FIELDS.stage.concept).map((op) => op.label)).toEqual(stages.map((one) => one.name))
      // A folder that is read draws no fact on a stage: a prompt never becomes a fact of a drawing.
      expect(drawn.filter((op) => op.concept === FIELDS.stage.concept && op.factory !== undefined)).toEqual([])

      const to = (name: string): string => (name === 'end' ? `${FIELDS.end.concept} ${UNNAMED.end}` : `${FIELDS.stage.concept} ${name}`)
      const owed = [
        ...start.map((way) => [`${FIELDS.start.concept} ${UNNAMED.start}`, to(way.to)]),
        ...stages.flatMap((one) => [
          ...one.ways.map((way) => [to(one.name), to(way.to)]),
          ...one.gates.map((waits) => [to(one.name), `${FIELDS.gate.concept} ${waits.name}`]),
          [to(one.name), `${one.worker === 'yard lead' ? FIELDS.foreman.concept : FIELDS.worker.concept} ${one.worker}`],
        ]),
      ]
      expect(ops.flatMap((op) => (op.op === 'connect' ? [[named.get(op.from), named.get(op.to)]] : []))).toEqual(owed)
      expect(notWritten.filter((one) => one.why === 'lines')).toEqual(left === 0 ? [] : [{ why: 'lines', lines: left }])

      expect(factory.blueprint?.start.map(({ to: target, when }) => ({ to: target, ...(when === undefined ? {} : { when }) }))).toEqual(start)
      const written = mapOf(valueOf(mapOf(valueOf(factory.settings, 'blueprint')), 'stages'))
      stages.forEach((one, at) => {
        expect(factory.blueprint?.stages[at].to.map(({ to: target, when }) => ({ to: target, ...(when === undefined ? {} : { when }) }))).toEqual(one.ways)
        const entry = mapOf(valueOf(written, one.name))
        for (const key of STAGE_SAYS) expect(wordOf(valueOf(entry, key)), `${key} of ${one.name}`).toBe(one.says[key])
        const gates = mapOf(valueOf(entry, 'gates'))
        expect(gates?.entries.map((waits) => waits.key) ?? []).toEqual(one.gates.map((waits) => waits.name))
        for (const waits of one.gates) {
          expect(wordOf(valueOf(mapOf(valueOf(gates, waits.name)), 'when'))).toBe(waits.when)
          for (const key of GATE_SAYS) expect(wordOf(valueOf(mapOf(valueOf(gates, waits.name)), key))).toBe(waits.says[key])
        }
      })
    }
  })
})

describe('what of a workflow is refused, each by a kind of its own, and no file is given', () => {
  const yard = (more: (parts: { lead: NodeItem; hand: NodeItem; start: NodeItem; end: NodeItem }) => { shapes: NodeItem[]; lines?: EdgeItem[] }): Drawing => {
    const parts = { lead: shape('foreman', 'yard lead'), hand: shape('worker', 'thrower'), start: shape('start'), end: shape('end') }
    const { shapes, lines: drawnLines } = more(parts)
    return drawing([card(), parts.lead, parts.hand, ...shapes], drawnLines)
  }
  /** One stage between a start and an end, done by the foreman; `name` and `facts` are those of the stage, `more` adds lines. */
  const oneStage = (name = 'wedge', facts?: Record<string, string>, more: (parts: { lead: NodeItem; hand: NodeItem; start: NodeItem; end: NodeItem; wedge: NodeItem }) => EdgeItem[] = () => [], toTheEnd = '', others: NodeItem[] = []): Drawing =>
    yard((parts) => {
      const wedge = stage(name, facts)
      return { shapes: [parts.start, wedge, parts.end, ...others], lines: [line(parts.start, wedge), line(wedge, parts.end, toTheEnd), line(wedge, parts.lead), ...more({ ...parts, wedge })] }
    })
  const LONG = 'w'.repeat(YAML_LIMITS.letters + 1)

  it.each<[string, () => Drawing, HandRefused[]]>([
    ['stages with no start', () => yard(({ end, lead }) => ((wedge) => ({ shapes: [wedge, end], lines: [line(wedge, end), line(wedge, lead)] }))(stage('wedge'))), [{ why: 'noStart' }]],
    ['stages with no end', () => yard(({ start, lead }) => ((wedge) => ({ shapes: [start, wedge], lines: [line(start, wedge), line(wedge, wedge), line(wedge, lead)] }))(stage('wedge'))), [{ why: 'noEnd' }]],
    ['a second start', () => yard(({ start, end, lead }) => ((wedge) => ({ shapes: [start, shape('start', 'Other door'), wedge, end], lines: [line(start, wedge), line(wedge, end), line(wedge, lead)] }))(stage('wedge'))), [{ why: 'secondStart', shape: 'Other door' }]],
    ['a second end', () => yard(({ start, end, lead }) => ((wedge) => ({ shapes: [start, wedge, end, shape('end', 'Shelf')], lines: [line(start, wedge), line(wedge, end), line(wedge, lead)] }))(stage('wedge'))), [{ why: 'secondEnd', shape: 'Shelf' }]],
    ['a start and an end with no stage', () => yard(({ start, end }) => ({ shapes: [start, end] })), [{ why: 'noStage', shape: 'Start' }]],
    ['a stage whose name has no letter', () => oneStage('  '), [{ why: 'nameEmpty', shape: '  ' }]],
    ['a stage whose name holds a slash', () => oneStage('wedge/knead'), [{ why: 'stageNameWithSlash', shape: 'wedge/knead' }]],
    ['a stage named with a word that the spec keeps', () => oneStage('foreman'), [{ why: 'stageNameKept', shape: 'foreman' }]],
    ['a stage whose name is not drawn again as it is', () => oneStage(`wed${code(0x200b)}ge`), [{ why: 'nameNotDrawn', shape: `wed${code(0x200b)}ge` }]],
    ['two stages of one name', () => yard(({ start, end, lead }) => ((one, two) => ({ shapes: [start, one, two, end], lines: [line(start, one), line(one, two), line(two, end), line(one, lead), line(two, lead)] }))(stage('wedge'), stage('wedge'))), [{ why: 'stageTwice', shape: 'wedge' }]],
    ['a stage whose name is no plain key', () => oneStage('wedge: knead'), [{ why: 'stageNameNoKey', shape: 'wedge: knead' }]],
    ['a stage with no prompt', () => oneStage('wedge', { inputs: 'clay' }), [{ why: 'stageNoPrompt', shape: 'wedge' }]],
    ['a start with no way on', () => yard(({ start, end, lead }) => ((wedge) => ({ shapes: [start, wedge, end], lines: [line(wedge, end), line(wedge, lead)] }))(stage('wedge'))), [{ why: 'startNoWayOn', shape: 'Start' }]],
    ['a stage with no way on', () => yard(({ start, end, lead }) => ((wedge) => ({ shapes: [start, wedge, end], lines: [line(start, wedge), line(wedge, lead)] }))(stage('wedge'))), [{ why: 'stageNoWayOn', shape: 'wedge' }]],
    ['a line from the start to the end', () => oneStage('wedge', undefined, ({ start, end }) => [line(start, end)]), [{ why: 'startToEnd', shape: 'Start' }]],
    ['two ways on of which one bears no words', () => oneStage('wedge', undefined, ({ wedge }) => [line(wedge, wedge, 'it is lumpy')]), [{ why: 'wayOnNoWords', shape: 'wedge' }]],
    ['a stage with no line to who does it', () => yard(({ start, end }) => ((wedge) => ({ shapes: [start, wedge, end], lines: [line(start, wedge), line(wedge, end)] }))(stage('wedge'))), [{ why: 'stageNoWorker', shape: 'wedge' }]],
    ['a stage with two lines to one worker', () => oneStage('wedge', undefined, ({ wedge, lead }) => [line(wedge, lead)]), [{ why: 'stageWorkersMany', shape: 'wedge' }]],
    ['a stage with lines to two workers', () => oneStage('wedge', undefined, ({ wedge, hand }) => [line(wedge, hand)]), [{ why: 'stageWorkersMany', shape: 'wedge' }]],
    ['a prompt that the printer cannot write', () => oneStage('wedge', { prompt: LONG }), [{ why: 'wordsNotPrinted', shape: 'wedge', fact: 'prompt' }]],
    ['words on a line that the printer cannot write', () => oneStage('wedge', undefined, undefined, LONG), [{ why: 'whenNotPrinted', shape: 'wedge' }]],
    ['a benchmark that no line and no fact gives something to judge', () => oneStage('wedge', undefined, undefined, '', [shape('benchmark', 'kiln')]), [{ why: 'judgesNothing', shape: 'kiln' }]],
    ['a gate and no stage', () => yard(() => ({ shapes: [gate('look')] })), [{ why: 'noStage', shape: 'look' }, { why: 'gateNoStage', shape: 'look' }]],
    ['a gate with no line from a stage', () => oneStage('wedge', undefined, undefined, '', [gate('look')]), [{ why: 'gateNoStage', shape: 'look' }]],
    ['a gate with two lines from stages', () => ((look) => oneStage('wedge', undefined, ({ wedge }) => [line(wedge, look), line(wedge, look)], '', [look]))(gate('look')), [{ why: 'gateLinesMany', shape: 'look' }]],
    ['a gate with no prompt', () => ((look) => oneStage('wedge', undefined, ({ wedge }) => [line(wedge, look)], '', [look]))(gate('look', { outputs: 'yes or no' })), [{ why: 'gateNoPrompt', shape: 'look' }]],
    ['a gate with no outputs', () => ((look) => oneStage('wedge', undefined, ({ wedge }) => [line(wedge, look)], '', [look]))(gate('look', { prompt: 'Is it good?', outputs: ' ' })), [{ why: 'gateNoOutputs', shape: 'look' }]],
    ['two gates of one stage with one name', () => ((one, two) => oneStage('wedge', undefined, ({ wedge }) => [line(wedge, one), line(wedge, two)], '', [one, two]))(gate('look'), gate('look')), [{ why: 'gateTwice', shape: 'look' }]],
    ['a gate whose name is no plain key', () => ((look) => oneStage('wedge', undefined, ({ wedge }) => [line(wedge, look)], '', [look]))(gate('look: twice')), [{ why: 'gateNameNoKey', shape: 'look: twice' }]],
    ['a gate whose name has no letter', () => ((look) => oneStage('wedge', undefined, ({ wedge }) => [line(wedge, look)], '', [look]))(gate(' ')), [{ why: 'nameEmpty', shape: ' ' }]],
    ['a prompt of a gate that the printer cannot write', () => ((look) => oneStage('wedge', undefined, ({ wedge }) => [line(wedge, look)], '', [look]))(gate('look', { prompt: LONG, outputs: 'yes or no' })), [{ why: 'wordsNotPrinted', shape: 'look', fact: 'prompt' }]],
    ['words on the line to a gate that the printer cannot write', () => ((look) => oneStage('wedge', undefined, ({ wedge }) => [line(wedge, look, LONG)], '', [look]))(gate('look')), [{ why: 'whenNotPrinted', shape: 'wedge' }]],
  ])('%s', (_, doc, refused) => {
    expect(refusedOf(doc())).toEqual({ found: refused.length, kept: refused })
  })

  const withGate = (look: NodeItem, words = '', name = 'wedge'): Drawing => oneStage(name, undefined, ({ wedge }) => [line(wedge, look, words)], '', [look])
  const WORDS_OF_ANOTHER_KIND = ['y', 'yes', 'n', 'no', 'true', 'false', 'on', 'off', 'null']
  const inThreeCapitals = (word: string): string[] => [word, `${word[0].toUpperCase()}${word.slice(1)}`, word.toUpperCase()]
  const FIRST_SIGNS = ['+', '-', '.', '~', '=', '7']
  const NOT_BORNE = [...new Set([...WORDS_OF_ANOTHER_KIND.flatMap(inThreeCapitals), ...FIRST_SIGNS, ...FIRST_SIGNS.map((sign) => `${sign}wedge`), '12', '0x1F', '1.5', '.inf', '2026-12-24', '1st pass'])]

  it.each(NOT_BORNE)('refuses %s as the name of a stage and as the name of a gate, with the name of the shape', (name) => {
    expect(refusedOf(oneStage(name))).toEqual({ found: 1, kept: [{ why: 'nameOfAnotherKind', shape: name }] })
    expect(refusedOf(withGate(gate(name)))).toEqual({ found: 1, kept: [{ why: 'nameOfAnotherKind', shape: name }] })
  })

  it('refuses 43 such names, and each of two stages that bear one of them', () => {
    expect(NOT_BORNE).toHaveLength(43)
    const twice = yard(({ start, end, lead }) => ((one, two) => ({ shapes: [start, one, two, end], lines: [line(start, one), line(one, two), line(two, end), line(one, lead), line(two, lead)] }))(stage('Yes'), stage('Yes')))
    expect(refusedOf(twice).kept).toEqual([
      { why: 'nameOfAnotherKind', shape: 'Yes' },
      { why: 'nameOfAnotherKind', shape: 'Yes' },
    ])
  })

  it.each(['Yes men', 'v1.2', 'on call', 'nullable', 'trim-2', 'wedge 7', 'No.7', 'true north', 'offcut', 'x+y', 'a~b', 'a=b'])('writes a stage and a gate named %s as their keys', (name) => {
    const text = textOf(madeOf(withGate(gate(name), '', name)).files, 'factory.yaml')
    expect(text).toContain(`${LINE_BREAK}    ${name}:${LINE_BREAK}`)
    expect(text).toContain(`${LINE_BREAK}        ${name}:${LINE_BREAK}`)
  })

  /** A mark that turns the direction of a line, and a mark of no width. */
  const NOT_SEEN = [0x202e, 0x200b].map((point): [string, string] => [point.toString(16), code(point)])

  it.each(NOT_SEEN)('refuses the mark %s in a prompt, in inputs and in outputs of a stage and of a gate, by the fact', (_, mark) => {
    for (const fact of STAGE_SAYS) expect(refusedOf(oneStage('wedge', { prompt: 'Shape it.', [fact]: `Shape${mark} it.` }))).toEqual({ found: 1, kept: [{ why: 'valueNotDrawn', shape: 'wedge', fact }] })
    for (const fact of GATE_SAYS) expect(refusedOf(withGate(gate('look', { prompt: 'Is it good?', outputs: 'yes or no', [fact]: `go${mark}od` })))).toEqual({ found: 1, kept: [{ why: 'valueNotDrawn', shape: 'look', fact }] })
  })

  it.each(NOT_SEEN)('refuses the mark %s in the words of a way on and of a line to a gate, by the shape that the line leaves', (_, mark) => {
    expect(refusedOf(oneStage('wedge', undefined, undefined, `it ${mark}holds`))).toEqual({ found: 1, kept: [{ why: 'whenNotDrawn', shape: 'wedge' }] })
    expect(refusedOf(withGate(gate('look'), `it is${mark} dry`))).toEqual({ found: 1, kept: [{ why: 'whenNotDrawn', shape: 'wedge' }] })
    const fromStart = yard(({ start, end, lead }) => ((wedge) => ({ shapes: [start, wedge, end], lines: [line(start, wedge, `clay ${mark}came`), line(wedge, end), line(wedge, lead)] }))(stage('wedge')))
    expect(refusedOf(fromStart)).toEqual({ found: 1, kept: [{ why: 'whenNotDrawn', shape: 'Start' }] })
  })

  it('writes a prompt of several lines and of 300 letters, a picture of joined signs in it, and words to a worker that are not written', () => {
    const joined = code(0x1f469, 0x200d, 0x1f4bb)
    const prompt = `Knead it ${joined}.${LINE_BREAK}${'Then rest. '.repeat(30)}`
    const { files, notWritten } = madeOf(yard(({ start, end, hand }) => ((wedge) => ({ shapes: [start, wedge, end], lines: [line(start, wedge), line(wedge, end), line(wedge, hand, `by${code(0x200b)} hand`)] }))(stage('wedge', { prompt }))))
    expect((readFactory(files) as Factory).blueprint?.stages.map((one) => one.name)).toEqual(['wedge'])
    expect(textOf(files, 'factory.yaml')).toContain(joined)
    expect(notWritten).toContainEqual({ why: 'wordsToWorker', lines: 1 })
  })

  it('refuses the file of the card past its bound by a kind that names the workflow', () => {
    expect(refusedOf(oneStage(), { ...FACTORY_FOLDER_LIMITS, fileBytes: 200 })).toEqual({ found: 1, kept: [{ why: 'workflowTooLarge', shape: 'Clay yard' }] })
  })

  it('gives nothing and names the stage where the reader does not read the workflow back as it was drawn', () => {
    const other = (change: (factory: Factory) => void) => (files: readonly OpenedFile[]) => {
      const factory = structuredClone(readFactory(files)) as Factory
      change(factory)
      return factory
    }
    vi.mocked(readFactory).mockImplementationOnce(other((factory) => (factory.blueprint!.stages[2].to[0].when = 'another word')))
    expect(refusedOf(pottery().doc)).toEqual({ found: 1, kept: [{ why: 'notReadBack', shape: 'trim' }] })
    vi.mocked(readFactory).mockImplementationOnce(other((factory) => factory.blueprint!.stages.reverse()))
    expect(refusedOf(pottery().doc)).toEqual({ found: 1, kept: [{ why: 'notReadBack', shape: 'wedge' }] })
    vi.mocked(readFactory).mockImplementationOnce(other((factory) => (factory.blueprint!.worker = 'thrower')))
    expect(refusedOf(pottery().doc)).toEqual({ found: 1, kept: [{ why: 'notReadBack', shape: 'Start' }] })
    vi.mocked(readFactory).mockImplementationOnce(other((factory) => delete factory.blueprint))
    expect(refusedOf(pottery().doc)).toEqual({ found: 1, kept: [{ why: 'notReadBack', shape: 'Start' }] })
  })

  it.each([
    ['the name of a stage', (key: string) => oneStage(key)],
    ['a prompt', (key: string) => oneStage('wedge', { prompt: `use ${key}` })],
    ['the words of a line', (key: string) => oneStage('wedge', undefined, undefined, `with ${key}`)],
    ['the prompt of a gate', (key: string) => ((look) => oneStage('wedge', undefined, ({ wedge }) => [line(wedge, look)], '', [look]))(gate('look', { prompt: `ask ${key}`, outputs: 'yes or no' }))],
  ])('names the stage, not the card, where %s looks like a secret', (_, doc) => {
    const key = `${'AKIA'}${'QRSTUVWXYZABCDEF'}`
    const [one] = refusedOf(doc(key)).kept
    expect(one).toMatchObject({ why: 'looksSecret', shape: expect.stringMatching(/^(wedge|look|AKIA)/) as never })
  })

  it('says in no answer, as text or as --json, a prompt, the words of a line, inputs or outputs', () => {
    const SAID = { prompt: 'PROMPT-OF-MINE', inputs: 'INPUTS-OF-MINE', outputs: 'OUTPUTS-OF-MINE', when: 'WHEN-OF-MINE' }
    const facts = { prompt: SAID.prompt, inputs: SAID.inputs, outputs: SAID.outputs }
    const faulty = yard(({ start, end, lead, hand }) => {
      const [slash, kept, twice, again, lost] = [stage('a/b', facts), stage('start', facts), stage('glaze', facts), stage('glaze', facts), stage('dry', facts)]
      const drawn = [line(start, end, SAID.when), line(start, slash, SAID.when), line(slash, kept, SAID.when), line(slash, end), line(kept, lead, SAID.when), line(kept, hand, SAID.when), line(twice, end, SAID.when)]
      return { shapes: [start, shape('start', 'Second door'), slash, kept, twice, again, lost, end], lines: drawn }
    })
    const refused = refusedOf(faulty)
    expect(refused.found).toBeGreaterThanOrEqual(10)
    const answers = [handRefusedLines(refused, 'superglass').join(LINE_BREAK), JSON.stringify(handRefusedAnswer(refused, 'superglass'))]
    for (const answer of answers) for (const value of Object.values(SAID)) expect(answer).not.toContain(value)
  })

  it('answers --json for twenty refused stages with names of 10,000 letters in no more letters than for twenty such workers', () => {
    const name = (nth: number): string => `${nth}`.padStart(2, '0') + 'n'.repeat(9_998)
    const stages = yard(({ start, end }) => ({ shapes: [start, ...Array.from({ length: 20 }, (_, nth) => stage(name(nth))), end] }))
    const workers = drawing([card(), shape('foreman', 'yard lead'), ...Array.from({ length: 20 }, (_, nth) => shape('worker', name(nth)))])
    const letters = (doc: Drawing): number => {
      const refused = refusedOf(doc)
      return JSON.stringify(handRefusedAnswer({ found: 20, kept: refused.kept.filter((one) => one.why === 'nameNotDrawn') }, 'superglass')).length
    }
    expect(letters(workers)).toBe(203_923)
    expect(letters(stages)).toBeLessThanOrEqual(letters(workers))
  })
})

describe('what the lines say and the files do not, which stops nothing', () => {
  it('counts in one line every line that is no way on and says no worker, a line whose end is no shape of the drawing too, and throws nothing', () => {
    const { doc, parts, lines: drawn } = pottery()
    const forged = [{ id: 'f1', source: { nodeId: 'nobody' }, target: { nodeId: parts.wedge.id }, label: 'x' }, { id: 'f2' }, { id: 'f3', source: null, target: 7, label: 9 }] as unknown as EdgeItem[]
    const more = [line(parts.yard, parts.lead), line(parts.thrower, parts.glazer), line(parts.thrower, parts.wedge), line(parts.end, parts.fire), line(parts.fire, parts.start), line(parts.start, parts.lead), ...forged]
    const answer = madeOf(drawing(Object.values(doc.nodes), [...drawn, ...more]))
    expect(answer.notWritten).toEqual([{ why: 'lines', lines: 9 }, { why: 'noRepository' }])
    expect(textOf(answer.files, 'factory.yaml')).toBe(POTTERY_YAML)
  })

  it('counts the words on a line to a worker and the names of a start and an end that are not Start and End, and writes the same file', () => {
    const { parts, lines: drawn } = pottery()
    const renamed = [{ ...parts.start, label: 'Clay comes in' }, { ...parts.end, label: 'Sold' }]
    const shapes = [parts.yard, parts.lead, parts.thrower, parts.glazer, renamed[0], parts.wedge, parts.thrown, parts.trim, parts.fire, renamed[1]]
    const worded = drawn.map((one) => (one.target.nodeId === parts.thrower.id ? { ...one, label: 'by hand' } : one))
    const answer = madeOf(drawing(shapes, worded))
    expect(answer.notWritten).toEqual([{ why: 'wordsToWorker', lines: 2 }, { why: 'endNames', shapes: 2 }, { why: 'noRepository' }])
    expect(textOf(answer.files, 'factory.yaml')).toBe(POTTERY_YAML)
  })

  it('says a fact of a stage under another name and one that says nothing, as on a card, and writes neither', () => {
    const { parts, lines: drawn, shapes } = pottery()
    const wedge = { ...parts.wedge, factory: { facts: { ...parts.wedge.factory?.facts, glaze: 'blue', description: 'the first step', outputs: ' ' } } }
    const answer = madeOf(drawing(shapes.map((one) => (one === parts.wedge ? wedge : one)), drawn))
    expect(answer.notWritten).toEqual([
      { why: 'noPlace', shape: 'wedge', fact: 'glaze' },
      { why: 'noPlace', shape: 'wedge', fact: 'description' },
      { why: 'emptyValue', shape: 'wedge', fact: 'outputs' },
      { why: 'noRepository' },
    ])
    expect(textOf(answer.files, 'factory.yaml')).toBe(POTTERY_YAML)
  })
})

describe('the work grows with the count of the lines, at the bounds', () => {
  /** A chain of stages done by the foreman with so many ways on in all, each shape and each line counting how often it is read. */
  function counting(stageCount: number, ways: number): { doc: Drawing; names: Map<string, number>; read: Map<string, number> } {
    const names = new Map<string, number>()
    const read = new Map<string, number>()
    const counted = <One extends object>(one: One, key: keyof One & string, into: Map<string, number>, id: string): One => {
      const value = one[key]
      return Object.defineProperty({ ...one }, key, {
        enumerable: true,
        get: () => {
          into.set(id, (into.get(id) ?? 0) + 1)
          return value
        },
      })
    }
    const lead = shape('foreman', 'yard lead')
    const start = shape('start')
    const end = shape('end')
    const stages = Array.from({ length: stageCount }, (_, nth) => stage(`step ${nth}`))
    const drawn = [line(start, stages[0]), ...stages.map((one) => line(one, lead))]
    for (let nth = 0; drawn.length < 1 + stageCount + (ways - 1); nth += 1) {
      const from = stages[nth % stageCount]
      const round = Math.floor(nth / stageCount)
      drawn.push(line(from, round === 0 ? (stages[(nth % stageCount) + 1] ?? end) : stages[(nth + round) % stageCount], `round ${round}`))
    }
    const shapes = [card(), lead, start, ...stages, end].map((one) => counted(one, 'label', names, one.id))
    return { doc: drawing(shapes, drawn.map((one) => counted(one, 'source', read, one.id))), names, read }
  }
  const once = (counts: Map<string, number>): number[] => [...counts.values()].filter((times) => times !== 1)

  it('makes the largest factory that is drawn again, 600 lines of ways on and one for each stage, reading each line and each name once', () => {
    const { doc, names, read } = counting(120, FACTORY_DRAWING_LIMITS.lines - 120)
    const factory = readFactory(madeOf(doc).files) as Factory
    expect(drawFactory(factory, FACTORY_DRAWING_LIMITS).lines).toBe(FACTORY_DRAWING_LIMITS.lines)
    expect([read.size, once(read), names.size, once(names)]).toEqual([FACTORY_DRAWING_LIMITS.lines, [], 124, []])
  })

  it('counts a line to a gate against the bound, as the drawing of the folder has it', () => {
    const withGate = (ways: number): Drawing => {
      const { doc } = counting(120, ways)
      const first = Object.values(doc.nodes).find((node) => node.concept === FIELDS.stage.concept) as NodeItem
      const look = gate('look')
      return { ...doc, nodes: { ...doc.nodes, [look.id]: look }, edges: { ...doc.edges, toGate: line(first, look) } }
    }
    expect(drawFactory(readFactory(madeOf(withGate(FACTORY_DRAWING_LIMITS.lines - 121)).files) as Factory, FACTORY_DRAWING_LIMITS).lines).toBe(FACTORY_DRAWING_LIMITS.lines)
    expect(refusedOf(withGate(FACTORY_DRAWING_LIMITS.lines - 120))).toEqual({ found: 1, kept: [{ why: 'tooManyLines', lines: 601, most: 600 }] })
  })

  it('refuses one line more by the bound, with its two counts', () => {
    const { doc } = counting(120, FACTORY_DRAWING_LIMITS.lines - 119)
    expect(refusedOf(doc)).toEqual({ found: 1, kept: [{ why: 'tooManyLines', lines: 601, most: 600 }] })
  })

  it('answers 396 stages with 2,000 lines, reading each line and each name once', () => {
    const { doc, names, read } = counting(396, 2_000 - 396)
    expect(refusedOf(doc)).toEqual({ found: 1, kept: [{ why: 'tooManyLines', lines: 2_000, most: 600 }] })
    expect([read.size, once(read), names.size, once(names)]).toEqual([2_000, [], 400, []])
  })
})
