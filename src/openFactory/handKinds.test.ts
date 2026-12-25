import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import type { ArchDocument, EdgeItem, NodeItem } from '../model/types'
import { FACTORY_LIMITS } from '../model/validate'
import { readYaml } from '../yaml'
import type { YamlValue } from '../yaml'
import { acrossFiles } from './acrossFiles'
import { drawFactory } from './draw'
import { FIELDS, UNNAMED } from './fields'
import type { Drawn } from './fields'
import { folderByHand } from './folderByHand'
import type { FolderByHand, HandNotWritten, HandRefused } from './folderByHand'
import { splitFrontMatter } from './frontMatter'
import { readLabels, readTriggers } from './handKinds'
import { handRefusedAnswer, handRefusedLines } from './handSaid'
import { isKeptPath } from './keptPath'
import { FACTORY_DRAWING_LIMITS, FACTORY_FOLDER_LIMITS } from './limits'
import type { Factory, OpenedFile } from './model'
import { readFactory } from './read'
import { specChecked } from './schema'

/**
 * The automations, the scorers and the benchmarks of a factory that was drawn by hand: the two facts that are
 * read into a list, the bytes of each file, the drawing of them again, each thing that is refused, and where a
 * name and a value of a stranger may lead.
 */

type Drawing = Pick<ArchDocument, 'nodes' | 'edges' | 'diagrams'>

const code = (...points: number[]): string => String.fromCodePoint(...points)
const LINE_BREAK = code(0x0a)
const TURNS_THE_LINE = code(0x202e)
const NO_WIDTH = code(0x200b)
const BACKSLASH = code(0x5c)
const text = (...all: string[]): string => all.map((one) => `${one}${LINE_BREAK}`).join('')

let made = 0
function shape(kind: Drawn, label: string, facts?: Record<string, string>): NodeItem {
  made += 1
  const node = createNode({ concept: FIELDS[kind].concept, layerId: 'quay', id: `shape-${made}` })
  return { ...node, label, ...(facts === undefined ? {} : { factory: { facts } }) }
}
function line(from: NodeItem, to: NodeItem, label = ''): EdgeItem {
  made += 1
  return { id: `line-${made}`, source: { nodeId: from.id, side: 'auto' }, target: { nodeId: to.id, side: 'auto' }, label } as EdgeItem
}
const drawing = (shapes: readonly NodeItem[], lines: readonly EdgeItem[] = []): Drawing => ({ nodes: Object.fromEntries(shapes.map((one) => [one.id, one])), edges: Object.fromEntries(lines.map((one) => [one.id, one])) })

const decoder = new TextDecoder('utf-8', { fatal: true })
const texts = (files: readonly OpenedFile[]): Record<string, string> => Object.fromEntries(files.map((file) => [file.path, decoder.decode(file.bytes)]))

function madeOf(doc: Drawing): Extract<FolderByHand, { files: unknown }> {
  const answer = folderByHand(doc)
  if ('refused' in answer) throw new Error(`refused: ${JSON.stringify(answer.refused).slice(0, 600)}`)
  return answer
}
function refusedOf(doc: Drawing): { found: number; kept: HandRefused[] } {
  const answer = folderByHand(doc)
  if ('files' in answer) throw new Error(`made: ${answer.files.map((file) => file.path).join(', ')}`)
  return answer.refused
}
/** Each thing that is refused as its kind, its shape and its fact. */
const briefly = (doc: Drawing): string[] => refusedOf(doc).kept.map((one) => [one.why, ...('shape' in one ? [one.shape] : []), ...('fact' in one ? [one.fact] : [])].join(' '))

const card = (label = 'Ferry desk'): NodeItem => shape('configuration', label, { 'workerDefaults.model': 'fable-large' })
const lead = (): NodeItem => shape('foreman', 'dock lead')
const hand = (label: string): NodeItem => shape('worker', label)
const runner = (label: string): NodeItem => shape('runner', label, { os: 'linux', dockerImage: 'harbour-tools' })
const RINGS = 'webhook received'
const automation = (label: string, facts: Record<string, string> = { triggers: RINGS }): NodeItem => shape('automation', label, facts)
const JUDGES = { passingScore: '0.8', labels: 'pass 1; fail 0', rubric: 'The boat came back.' }
const scorer = (label: string, facts: Record<string, string> = { ...JUDGES, scopeMode: 'task' }): NodeItem => shape('scorer', label, facts)
const benchmark = (label: string, facts: Record<string, string> = { scopeMode: 'task' }): NodeItem => shape('benchmark', label, facts)

/** A start, one stage that a worker does, and an end, with their lines. */
function crossing(does: NodeItem, whenDone = ''): { start: NodeItem; leg: NodeItem; shapes: NodeItem[]; lines: EdgeItem[] } {
  const [start, leg, end] = [shape('start', 'Start'), shape('stage', 'boarding', { prompt: 'Count who comes aboard.' }), shape('end', 'End')]
  return { start, leg, shapes: [start, leg, end], lines: [line(start, leg), line(leg, end, whenDone), line(leg, does)] }
}

/** What a drawing of the made files shows: each shape by its kind and its name with its facts, and each line by its two ends. */
function redrawn(files: readonly OpenedFile[]): { shapes: Map<string, Record<string, string>>; lines: string[] } {
  const ops = drawFactory(readFactory(files) as Factory).ops
  const nameOf = new Map<string, string>()
  const shapes = new Map<string, Record<string, string>>()
  for (const op of ops) {
    if (op.op !== 'addShape') continue
    const name = `${op.concept} ${op.label ?? (op.concept === FIELDS.start.concept ? UNNAMED.start : UNNAMED.end)}`
    nameOf.set(op.id ?? '', name)
    shapes.set(name, op.factory?.facts ?? {})
  }
  const end = (ref: unknown): string => nameOf.get(typeof ref === 'string' ? ref : (ref as { id: string }).id) ?? '?'
  return { shapes, lines: ops.flatMap((op) => (op.op === 'connect' ? [`${end(op.from)} > ${end(op.to)}`] : [])).sort() }
}
const named = (node: NodeItem): string => `${node.concept} ${node.label}`
const ends = (doc: Drawing, lines: readonly EdgeItem[]): string[] => lines.map((one) => `${named(doc.nodes[one.source.nodeId])} > ${named(doc.nodes[one.target.nodeId])}`).sort()

/** What the reader of YAML reads, as plain values: a text, a list, or keys with their values. */
const plain = (value: YamlValue | null): unknown => (value === null ? null : value.kind === 'text' ? value.text : value.kind === 'list' ? value.items.map(plain) : Object.fromEntries(value.entries.map((entry) => [entry.key, plain(entry.value)])))

/** The settings between the fences of a file and the text under them, as the reader of the settings reads them. */
function fenced(file: string): { settings: Record<string, unknown>; text: string } {
  const split = splitFrontMatter(file)
  if (typeof split === 'string') throw new Error(split)
  const read = readYaml(split.settings)
  if ('refused' in read) throw new Error(`not read: ${JSON.stringify(read).slice(0, 200)}`)
  return { settings: plain(read.value) as Record<string, unknown>, text: split.body }
}

describe('the fact triggers is read into the triggers of an automation', () => {
  const twenty = Array.from({ length: 20 }, (_, nth) => `d.v${nth} r_${nth}`)

  it('reads a provider and an event, a schedule with its cron in brackets, and its name before the first colon', () => {
    expect(readTriggers('github issue_labeled')).toEqual([{ provider: 'github', event: 'issue_labeled' }])
    expect(readTriggers('github issue_labeled; schedule cron_fired (0 9 * * 1)')).toEqual([
      { provider: 'github', event: 'issue_labeled' },
      { provider: 'schedule', event: 'cron_fired', schedule: { cron: '0 9 * * 1' } },
    ])
    expect(readTriggers(' schedule cron_fired (mondays early: 0 9 * * 1) ;schedule cron_fired (@hourly);  schedule cron_fired (every month: @every 720h)')).toEqual([
      { provider: 'schedule', event: 'cron_fired', schedule: { name: 'mondays early', cron: '0 9 * * 1' } },
      { provider: 'schedule', event: 'cron_fired', schedule: { cron: '@hourly' } },
      { provider: 'schedule', event: 'cron_fired', schedule: { name: 'every month', cron: '@every 720h' } },
    ])
    expect(readTriggers('schedule cron_fired (odd: 1:2 */5 1,2 a-b ?)')?.[0].schedule).toEqual({ name: 'odd', cron: '1:2 */5 1,2 a-b ?' })
    for (const word of ['@annually', '@yearly', '@monthly', '@weekly', '@daily', '@midnight', '@hourly']) expect(readTriggers(`schedule cron_fired (${word})`)?.[0].schedule).toEqual({ cron: word })
    expect(readTriggers(twenty.join(';'))).toHaveLength(20)
    expect(readTriggers(`${'p'.repeat(60)} ${'e'.repeat(60)}`)).toHaveLength(1)
  })

  it.each([
    ['no item', ';'],
    ['an item with no blank', 'github'],
    ['twenty-one items', [...twenty, 'one more'].join(';')],
    ['a second semicolon in a row', 'github opened;;github closed'],
    ['a semicolon at the end', 'github opened;'],
    ['two blanks in a row', 'github  opened'],
    ['a third word', 'github opened twice'],
    ['a provider that begins with a digit', '9lives opened'],
    ['a provider of sixty-one letters', `${'p'.repeat(61)} opened`],
    ['brackets behind a trigger that is no schedule', 'github opened (0 9 * * 1)'],
    ['brackets behind the schedule of another event', 'schedule fired (0 9 * * 1)'],
    ['a schedule with no brackets', 'schedule cron_fired'],
    ['an open bracket', 'schedule cron_fired (0 9 * * 1'],
    ['a bracket in the brackets', 'schedule cron_fired (a (b): 0 9 * * 1)'],
    ['a cron of four words', 'schedule cron_fired (0 9 * *)'],
    ['a cron of six words', 'schedule cron_fired (0 9 * * 1 2)'],
    ['two blanks in a cron', 'schedule cron_fired (0 9  * * 1)'],
    ['a word with the at sign that the spec does not know', 'schedule cron_fired (@sometimes)'],
    ['every with no length', 'schedule cron_fired (@every)'],
    ['a name of no letter', 'schedule cron_fired (: 0 9 * * 1)'],
    ['a name of sixty-one letters', `schedule cron_fired (${'n'.repeat(61)}: 0 9 * * 1)`],
    ['no blank behind the colon', 'schedule cron_fired (mondays:0 9 * * 1)'],
    ['two schedules of one name', 'schedule cron_fired (a: 0 9 * * 1); schedule cron_fired (a: 0 8 * * 1)'],
    ['two schedules with no name', 'schedule cron_fired (0 9 * * 1); schedule cron_fired (0 8 * * 1)'],
    ['a fact longer than a drawing holds', `github ${'e'.repeat(FACTORY_LIMITS.factValue)}`],
  ])('refuses %s', (_, says) => {
    expect(readTriggers(says)).toBeUndefined()
  })
})

describe('the fact labels is read into the labels of a scorer', () => {
  it('reads two to twenty labels, each its value and its score, the score being the last word', () => {
    expect(readLabels('pass 1; fail 0')).toEqual([{ value: 'pass', score: '1' }, { value: 'fail', score: '0' }])
    expect(readLabels('on time 1;a bit late 0.5 ;  missed 0.000001')).toEqual([{ value: 'on time', score: '1' }, { value: 'a bit late', score: '0.5' }, { value: 'missed', score: '0.000001' }])
    expect(readLabels(Array.from({ length: 20 }, (_, nth) => `g${nth} 0.${nth}`).join(';'))).toHaveLength(20)
  })

  it.each([
    ['no item', ';'],
    ['one label alone', 'pass 1'],
    ['an item with no blank', 'pass; fail 0'],
    ['twenty-one items', Array.from({ length: 21 }, (_, nth) => `g${nth} 1`).join(';')],
    ['a second semicolon in a row', 'pass 1;; fail 0'],
    ['a score of 1.5', 'pass 1.5; fail 0'],
    ['a score of a word', 'pass high; fail 0'],
    ['a score with a sign', 'pass 1; fail -0'],
    ['a score with an exponent', 'pass 1e0; fail 0'],
    ['a score led by a nought', 'pass 01; fail 0'],
    ['a score led by a point', 'pass .5; fail 0'],
    ['a score of seven digits behind the point', 'pass 0.1234567; fail 0'],
    ['two blanks before a score', 'pass  1; fail 0'],
    ['two labels of one value', 'pass 1; pass 0'],
    ['a fact longer than a drawing holds', `pass 1; ${'f'.repeat(FACTORY_LIMITS.factValue)} 0`],
  ])('refuses %s', (_, says) => {
    expect(readLabels(says)).toBeUndefined()
  })

  it('walks a fact once: semicolons, blanks and brackets alone end by the count of their letters, and a longer fact is not walked', () => {
    const most = FACTORY_LIMITS.factValue
    for (const read of [readTriggers, readLabels]) {
      const steps = [';', ' ', '(', ')', 'a'].map((mark) => {
        const walked = { count: 0 }
        expect(read(mark.repeat(most), walked)).toBeUndefined()
        return walked.count
      })
      expect(steps).toEqual([1, most + 1, most + 1, most + 1, most + 1])
      const past = { count: 0 }
      expect(read(';'.repeat(most + 1), past)).toBeUndefined()
      expect(past.count).toBe(0)
    }
  })
})

const ALARM_PROMPT = `Read the gauge.${LINE_BREAK}Say how high the water stands.`

/** A made factory: two automations, a scorer of two workers, a scorer of the whole task and a benchmark; with a workflow of one stage where it is asked. */
function ferry(withWorkflow: boolean): { doc: Drawing; lines: EdgeItem[] } {
  const [desk, dock, clerk, deck, shed] = [card(), lead(), hand('fare clerk'), hand('deck hand'), runner('pier shed')]
  const way = withWorkflow ? crossing(deck) : undefined
  const alarm = automation('gauge alarm', { enabled: 'true', model: 'fable-small', triggers: 'webhook received; github issue_labeled', prompt: ALARM_PROMPT })
  const sweep = automation('monday sweep', { enabled: 'false', triggers: 'schedule cron_fired (mondays early: 0 6 * * 1); schedule cron_fired (@daily)' })
  const check = scorer('crossing check', { passingScore: '0.8', samplingRate: '12.5', model: 'fable-small', runner: 'pier shed', labels: 'on time 1; late 0.5; missed 0', rubric: 'On time means within five minutes.' })
  const trip = scorer('whole trip', { scopeMode: 'task', passingScore: '1', labels: 'pass 1; fail 0', rubric: 'The boat came back.' })
  const sea = benchmark('rough sea', {})
  const lines = [line(alarm, way?.start ?? dock, 'when it rings'), line(alarm, shed), line(sweep, way?.leg ?? clerk), line(check, clerk), line(check, deck), line(sea, way?.leg ?? deck), ...(way?.lines ?? [])]
  return { doc: drawing([desk, dock, clerk, deck, shed, alarm, sweep, check, trip, sea, ...(way?.shapes ?? [])], lines), lines }
}

const MADE = (withWorkflow: boolean): Record<string, string> => ({
  'automations/gauge alarm/automation.md': text('---', 'enabled: true', 'model: fable-small', ...(withWorkflow ? [] : ['worker: dock lead']), 'runner: pier shed', 'triggers:', '  - provider: webhook', '    event: received', '  - provider: github', '    event: issue_labeled', '---', 'Read the gauge.', 'Say how high the water stands.'),
  'automations/monday sweep/automation.md': text('---', 'enabled: false', withWorkflow ? 'stage: boarding' : 'worker: fare clerk', 'triggers:', '  - provider: schedule', '    event: cron_fired', '    schedule:', '      name: mondays early', '      cron: "0 6 * * 1"', '  - provider: schedule', '    event: cron_fired', '    schedule:', '      cron: "@daily"', '---'),
  'scorers/crossing check/scorer.md': text('---', 'name: crossing check', 'passingScore: 0.8', 'samplingRate: 12.5', 'model: fable-small', 'runner: pier shed', 'workers:', '  - fare clerk', '  - deck hand', 'labels:', '  - value: on time', '    score: 1', '  - value: late', '    score: 0.5', '  - value: missed', '    score: 0', '---', 'On time means within five minutes.'),
  'scorers/whole trip/scorer.md': text('---', 'name: whole trip', 'scopeMode: task', 'passingScore: 1', 'labels:', '  - value: pass', '    score: 1', '  - value: fail', '    score: 0', '---', 'The boat came back.'),
  'benchmarks/rough sea/suite.yaml': text('name: rough sea', withWorkflow ? 'stage: boarding' : 'worker: deck hand'),
})

describe('a made factory with two automations, two scorers and a benchmark becomes the files of a factory folder', () => {
  it.each([
    ['with a workflow of one stage', true, 13],
    ['with no start, no stage and no end', false, 10],
  ])('%s: each file to the letter under the folder of its kind, and the folder is drawn again as the same shapes and lines', (_, withWorkflow, shapes) => {
    const { doc, lines } = ferry(withWorkflow)
    const { files, notWritten } = madeOf(doc)
    const all = texts(files)
    expect(Object.fromEntries(Object.entries(all).filter(([path]) => /^(?:automations|scorers|benchmarks)\//.test(path)))).toEqual(MADE(withWorkflow))
    expect(notWritten).toEqual<HandNotWritten[]>([{ why: 'wordsFromPart', lines: 1 }, { why: 'noRepository' }])

    const read = readFactory(files) as Factory
    expect([read.unread, specChecked(read).found, acrossFiles(read, { notWhole: [], leftOut: [] }).found]).toEqual([[], 0, 0])
    const again = redrawn(files)
    expect([...again.shapes.keys()].sort()).toEqual(Object.values(doc.nodes).map(named).sort())
    expect(again.shapes.size).toBe(shapes)
    expect(again.shapes.get(`${FIELDS.automation.concept} gauge alarm`)).toEqual({ enabled: 'true', model: 'fable-small' })
    expect(again.shapes.get(`${FIELDS.automation.concept} monday sweep`)).toEqual({ enabled: 'false' })
    expect(again.shapes.get(`${FIELDS.scorer.concept} crossing check`)).toEqual({ passingScore: '0.8', samplingRate: '12.5', model: 'fable-small', runner: 'pier shed' })
    expect(again.shapes.get(`${FIELDS.scorer.concept} whole trip`)).toEqual({ scopeMode: 'task', passingScore: '1' })
    expect(again.lines).toEqual(ends(doc, lines))
    expect(again.lines).toHaveLength(withWorkflow ? 9 : 6)

    const alarm = fenced(all['automations/gauge alarm/automation.md'])
    expect(alarm.settings.triggers).toEqual([{ provider: 'webhook', event: 'received' }, { provider: 'github', event: 'issue_labeled' }])
    expect(alarm.text).toBe(`${ALARM_PROMPT}${LINE_BREAK}`)
    expect(fenced(all['automations/monday sweep/automation.md'])).toEqual({
      settings: { enabled: 'false', [withWorkflow ? 'stage' : 'worker']: withWorkflow ? 'boarding' : 'fare clerk', triggers: [{ provider: 'schedule', event: 'cron_fired', schedule: { name: 'mondays early', cron: '0 6 * * 1' } }, { provider: 'schedule', event: 'cron_fired', schedule: { cron: '@daily' } }] },
      text: '',
    })
    const check = fenced(all['scorers/crossing check/scorer.md'])
    expect(check.settings.labels).toEqual([{ value: 'on time', score: '1' }, { value: 'late', score: '0.5' }, { value: 'missed', score: '0' }])
    expect(check.settings.workers).toEqual(['fare clerk', 'deck hand'])
    expect(check.text).toBe(`On time means within five minutes.${LINE_BREAK}`)
  })

  it('writes an automation that starts the Foreman by the key of a worker, also where the drawing has a start', () => {
    const [dock, deck, bell] = [lead(), hand('deck hand'), automation('bell')]
    const way = crossing(deck)
    const lines = [line(bell, dock), ...way.lines]
    const doc = drawing([card(), dock, deck, bell, ...way.shapes], lines)
    const { files } = madeOf(doc)
    expect(texts(files)['automations/bell/automation.md']).toBe(text('---', 'worker: dock lead', 'triggers:', '  - provider: webhook', '    event: received', '---'))
    expect(redrawn(files).lines).toEqual(ends(doc, lines))
  })

  it('writes a scorer of two stages and a benchmark of the whole task, and counts a line that runs the other way as not written', () => {
    const [dock, deck, check, sea] = [lead(), hand('deck hand'), scorer('legs', JUDGES), benchmark('calm sea')]
    const first = crossing(deck, 'when the boat stays in')
    const second = shape('stage', 'landing', { prompt: 'Tie up.' })
    const lines = [line(check, first.leg), line(check, second), line(first.leg, second, 'when the far side is near'), line(second, first.shapes[2]), line(second, deck)]
    const doc = drawing([card(), dock, deck, check, sea, ...first.shapes, second], [...lines, ...first.lines, line(deck, check), line(sea, check)])
    const { files, notWritten } = madeOf(doc)
    expect(fenced(texts(files)['scorers/legs/scorer.md']).settings.stages).toEqual(['boarding', 'landing'])
    expect(texts(files)['benchmarks/calm sea/suite.yaml']).toBe(text('name: calm sea', 'scopeMode: task'))
    expect(redrawn(files).lines).toEqual(ends(doc, [...lines, ...first.lines]))
    expect(notWritten).toContainEqual({ why: 'lines', lines: 2 })
  })
})

function seeded(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 0x1_0000_0000) * below)
  }
}

const NAMES = ['bell', 'Tide gauge', 'no. 2', 'automation.md', 'scorer.md', 'suite.yaml', '__proto__', 'constructor', 'true', '12', 'x_y', '-rf', '~', `caf${code(0xe9)}`]
const TRIGGERS = [RINGS, 'github issue_labeled; desk.v2 rang_1', 'schedule cron_fired (0 9 * * 1)', 'schedule cron_fired (null: @daily); schedule cron_fired (# yes: 1:2 */5 1,2 a-b ?); tide turned', 'schedule cron_fired (@every 90m); schedule cron_fired (true: 5 4 * * 0)']
const LABELS = ['pass 1; fail 0', 'on time 1; a bit late 0.5; missed 0', 'a: b 1; # no 0.5; null 0; yes 0.2; - dash 0.9', 'true 1; 12 0; "quoted" 0.75']
const TEXTS = ['Look at the tide.', `---${LINE_BREAK}name: other${LINE_BREAK}---${LINE_BREAK}after`, `first${LINE_BREAK}---${LINE_BREAK}second`, `key: value${LINE_BREAK}${LINE_BREAK}# a heading${LINE_BREAK}`, '--- ', `${LINE_BREAK}led by a line`, 'true']
const OWN_FACTS = ['triggers', 'prompt', 'labels', 'rubric']

/** A made drawing that the maker takes: a card, a foreman, workers and runners, a workflow in half of them, and automations, scorers and benchmarks with their lines. */
function seededDrawing(next: (below: number) => number): { doc: Drawing; written: EdgeItem[] } {
  const some = <One>(of: readonly One[]): One => of[next(of.length)]
  const name = (nth: number): string => `${some(NAMES)} ${nth}`
  const maybe = (facts: Record<string, string>): Record<string, string> => (next(2) === 0 ? facts : {})
  const words = (): string => (next(3) === 0 ? 'with words' : '')
  const dock = lead()
  const hands = Array.from({ length: 1 + next(3) }, (_, nth) => hand(name(nth)))
  const runners = Array.from({ length: next(3) }, (_, nth) => runner(`shed ${nth}`))
  const [start, end] = [shape('start', 'Start'), shape('end', 'End')]
  const stages = next(2) === 0 ? Array.from({ length: 1 + next(3) }, (_, nth) => shape('stage', `leg ${nth}`, { prompt: 'Go on.' })) : []
  const written: EdgeItem[] = stages.length === 0 ? [] : [line(start, stages[0]), ...stages.map((stage, nth) => line(stage, stages[nth + 1] ?? end)), ...stages.map((stage) => line(stage, some(hands)))]
  const automations = Array.from({ length: next(4) }, (_, nth) => {
    const starts = some(stages.length === 0 ? [dock, ...hands] : [start, dock, ...hands, ...stages])
    const alone = stages.includes(starts)
    const one = automation(name(nth), { ...maybe({ enabled: some(['true', 'false']) }), ...(alone ? {} : maybe({ model: some(['fable-small', 'm: 2']) })), triggers: some(TRIGGERS), ...maybe({ prompt: some(TEXTS) }) })
    written.push(line(one, starts, words()))
    if (!alone && runners.length > 0 && next(2) === 0) written.push(line(one, some(runners), words()))
    return one
  })
  const scorers = Array.from({ length: next(3) }, (_, nth) => {
    const judged = some(stages.length === 0 ? [[], hands.slice(0, 1 + next(hands.length))] : [[], hands.slice(0, 1 + next(hands.length)), stages.slice(0, 1 + next(stages.length)), [dock]])
    const one = scorer(name(nth), { ...(judged.length === 0 ? { scopeMode: 'task' } : {}), passingScore: some(['0.5', '1', '0.75']), ...maybe({ samplingRate: some(['0', '100', '12.5', '99.999999']) }), ...maybe({ model: 'fable-small' }), ...(runners.length === 0 ? {} : maybe({ runner: some(runners).label })), labels: some(LABELS), rubric: some(TEXTS) })
    for (const to of judged) written.push(line(one, to, words()))
    return one
  })
  const benchmarks = Array.from({ length: next(3) }, (_, nth) => {
    const judged = some(stages.length === 0 ? [undefined, some(hands)] : [undefined, some(hands), some(stages), dock])
    const one = benchmark(name(nth), judged === undefined ? { scopeMode: 'task' } : {})
    if (judged !== undefined) written.push(line(one, judged, words()))
    return one
  })
  const said = automations.length > 0 && next(3) === 0 ? [line(dock, automations[0]), line(automations[0], card('never drawn'))] : []
  return { doc: drawing([card(`Desk ${next(1000)}`), dock, ...hands, ...runners, ...(stages.length === 0 ? [] : [start, ...stages, end]), ...automations, ...scorers, ...benchmarks], [...said, ...written]), written }
}

const FOLDER_OF: Partial<Record<Drawn, RegExp>> = { automation: /^automations\/[^/]+\/automation\.md$/, scorer: /^scorers\/[^/]+\/scorer\.md$/, benchmark: /^benchmarks\/[^/]+\/suite\.yaml$/ }
const KIND_OF_CONCEPT = new Map((Object.keys(FOLDER_OF) as Drawn[]).map((kind) => [FIELDS[kind].concept, kind]))
const PATH_OF: Partial<Record<Drawn, (name: string) => string>> = { automation: (name) => `automations/${name}/automation.md`, scorer: (name) => `scorers/${name}/scorer.md`, benchmark: (name) => `benchmarks/${name}/suite.yaml` }

describe('the round trip of the three kinds loses nothing', () => {
  it('draws, of each of 200 seeded drawings, the same shapes with every fact that a folder draws and the same lines to the count, holds the four facts of this road by the written file, and makes no path outside the folder of its kind', () => {
    const next = seeded(60_125)
    const count = { files: 0, lines: 0, automations: 0, scorers: 0, benchmarks: 0 }
    for (let nth = 0; nth < 200; nth += 1) {
      const { doc, written } = seededDrawing(next)
      const answer = madeOf(doc)
      const all = texts(answer.files)
      const read = readFactory(answer.files) as Factory
      expect([read.unread, specChecked(read).found, acrossFiles(read, { notWhole: [], leftOut: [] }).found], String(nth)).toEqual([[], 0, 0])
      const again = redrawn(answer.files)
      expect([...again.shapes.keys()].sort()).toEqual(Object.values(doc.nodes).map(named).sort())
      expect(again.lines).toEqual(ends(doc, written))
      expect(answer.notWritten.flatMap((one) => (one.why === 'lines' ? [one.lines] : []))).toEqual(Object.keys(doc.edges).length === written.length ? [] : [Object.keys(doc.edges).length - written.length])
      for (const node of Object.values(doc.nodes)) {
        const kind = KIND_OF_CONCEPT.get(node.concept ?? '')
        if (kind === undefined) continue
        const facts = node.factory?.facts ?? {}
        expect(again.shapes.get(named(node))).toEqual(Object.fromEntries(Object.entries(facts).filter(([fact]) => !OWN_FACTS.includes(fact))))
        const path = PATH_OF[kind]?.(node.label) ?? ''
        expect(all[path], path).toBeDefined()
        if (kind === 'benchmark') continue
        const { settings, text: under } = fenced(all[path])
        if (kind === 'automation') expect([settings.triggers, under]).toEqual([readTriggers(facts.triggers), facts.prompt === undefined ? '' : `${facts.prompt}${LINE_BREAK}`])
        else expect([settings.labels, under]).toEqual([readLabels(facts.labels), `${facts.rubric}${LINE_BREAK}`])
      }
      for (const file of answer.files) {
        const [folder] = file.path.split('/')
        const kind = (Object.keys(FOLDER_OF) as Drawn[]).find((one) => PATH_OF[one]?.('x').startsWith(`${folder}/`))
        if (kind !== undefined) expect(file.path).toMatch(FOLDER_OF[kind] as RegExp)
        expect(isKeptPath(file.path), file.path).toBe(true)
      }
      count.files += answer.files.length
      count.lines += written.length
      count.automations += read.automations.length
      count.scorers += read.scorers.length
      count.benchmarks += read.benchmarks.length
    }
    expect(count).toEqual({ files: 1739, lines: 1091, automations: 315, scorers: 207, benchmarks: 196 })
  })
})

describe('each thing that is refused of the three kinds bears the name of its shape', () => {
  /** A card, a foreman, a worker and a runner, with what a row adds to them. */
  function quay(more: (at: { dock: NodeItem; deck: NodeItem; shed: NodeItem }) => { shapes: NodeItem[]; lines?: EdgeItem[] }): Drawing {
    const at = { dock: lead(), deck: hand('deck hand'), shed: runner('pier shed') }
    const { shapes, lines = [] } = more(at)
    return drawing([card(), at.dock, at.deck, at.shed, ...shapes], lines)
  }
  /** The same with a workflow of one stage. */
  function sailing(more: (at: { dock: NodeItem; deck: NodeItem; shed: NodeItem; leg: NodeItem; start: NodeItem }) => { shapes: NodeItem[]; lines: EdgeItem[] }): Drawing {
    return quay((at) => {
      const way = crossing(at.deck)
      const { shapes, lines } = more({ ...at, leg: way.leg, start: way.start })
      return { shapes: [...way.shapes, ...shapes], lines: [...way.lines, ...lines] }
    })
  }
  const one = <Shape extends NodeItem>(shape: Shape, lines: (shape: Shape) => EdgeItem[] = () => []): { shapes: NodeItem[]; lines: EdgeItem[] } => ({ shapes: [shape], lines: lines(shape) })

  it.each<[string, () => Drawing, string[]]>([
    ['an automation with no triggers', () => quay(({ dock }) => one(automation('bell', {}), (bell) => [line(bell, dock)])), ['factNotSaid bell triggers']],
    ['an automation whose triggers do not read', () => quay(({ dock }) => one(automation('bell', { triggers: 'github' }), (bell) => [line(bell, dock)])), ['triggersNotRead bell triggers']],
    ['an automation with no line', () => quay(() => one(automation('bell'))), ['startsNothing bell']],
    ['an automation with a line that runs to it alone', () => quay(({ dock }) => one(automation('bell'), (bell) => [line(dock, bell)])), ['startsNothing bell']],
    ['an automation that starts two workers', () => quay(({ dock, deck }) => one(automation('bell'), (bell) => [line(bell, dock), line(bell, deck)])), ['startsMany bell']],
    ['an automation that starts a worker and the start', () => sailing(({ dock, start }) => one(automation('bell'), (bell) => [line(bell, dock), line(bell, start)])), ['startsMany bell']],
    ['an automation that starts a stage and names a model', () => sailing(({ leg }) => one(automation('bell', { triggers: RINGS, model: 'fable-small' }), (bell) => [line(bell, leg)])), ['notWithStage bell model']],
    ['an automation that starts a stage and names a harness', () => sailing(({ leg }) => one(automation('bell', { triggers: RINGS, 'harness.type': 'bench', 'harness.model': 'fable-small', reasoningLevel: 'low' }), (bell) => [line(bell, leg)])), ['notWithStage bell harness.type', 'notWithStage bell harness.model', 'notWithStage bell reasoningLevel']],
    ['an automation that starts a stage and runs on a runner', () => sailing(({ leg, shed }) => one(automation('bell'), (bell) => [line(bell, leg), line(bell, shed)])), ['notWithStage bell runner']],
    ['an automation with two lines to runners', () => quay(({ dock, shed }) => one(automation('bell'), (bell) => [line(bell, dock), line(bell, shed), line(bell, shed)])), ['runnerLinesMany bell']],
    ['an automation that names a model and a harness', () => quay(({ dock }) => one(automation('bell', { triggers: RINGS, model: 'fable-small', 'harness.type': 'bench', 'harness.model': 'fable-small' }), (bell) => [line(bell, dock)])), ['modelAndHarness bell']],
    ['an automation that is enabled by another word', () => quay(({ dock }) => one(automation('bell', { triggers: RINGS, enabled: 'yes' }), (bell) => [line(bell, dock)])), ['notTrueOrFalse bell enabled']],
    ['a scorer with a passing score past 1', () => quay(() => one(scorer('taste', { ...JUDGES, scopeMode: 'task', passingScore: '1.5' }))), ['notNumberToOne taste passingScore']],
    ['a scorer with a sampling rate past 100', () => quay(() => one(scorer('taste', { ...JUDGES, scopeMode: 'task', samplingRate: '100.5' }))), ['notNumberToHundred taste samplingRate']],
    ['a scorer with a sampling rate that bears a sign', () => quay(() => one(scorer('taste', { ...JUDGES, scopeMode: 'task', samplingRate: '+50' }))), ['notNumberToHundred taste samplingRate']],
    ['a scorer with no passing score, no rubric and no labels', () => quay(() => one(scorer('taste', { scopeMode: 'task' }))), ['factNotSaid taste passingScore', 'factNotSaid taste rubric', 'factNotSaid taste labels']],
    ['a scorer whose labels do not read', () => quay(() => one(scorer('taste', { ...JUDGES, scopeMode: 'task', labels: 'pass 1' }))), ['labelsNotRead taste labels']],
    ['a scorer whose labels all pass', () => quay(() => one(scorer('taste', { ...JUDGES, scopeMode: 'task', labels: 'fine 1; good 0.8' }))), ['labelsOneSide taste']],
    ['a scorer whose labels all fail', () => quay(() => one(scorer('taste', { ...JUDGES, scopeMode: 'task', labels: 'poor 0.79; bad 0' }))), ['labelsOneSide taste']],
    ['a scorer with no line and no scopeMode', () => quay(() => one(scorer('taste', JUDGES))), ['judgesNothing taste']],
    ['a scorer with a line and the scopeMode', () => quay(({ deck }) => one(scorer('taste'), (taste) => [line(taste, deck)])), ['judgesMixed taste']],
    ['a scorer with lines to a worker and to a stage', () => sailing(({ deck, leg }) => one(scorer('taste', JUDGES), (taste) => [line(taste, deck), line(taste, leg)])), ['judgesMixed taste']],
    ['a scorer with two lines to one worker', () => quay(({ deck }) => one(scorer('taste', JUDGES), (taste) => [line(taste, deck), line(taste, deck)])), ['judgesTwice taste']],
    ['a benchmark with no line and no scopeMode', () => quay(() => one(benchmark('storm', {}))), ['judgesNothing storm']],
    ['a benchmark with a line and the scopeMode', () => quay(({ deck }) => one(benchmark('storm'), (storm) => [line(storm, deck)])), ['judgesMixed storm']],
    ['a benchmark with two lines', () => quay(({ dock, deck }) => one(benchmark('storm', {}), (storm) => [line(storm, dock), line(storm, deck)])), ['benchmarkLinesMany storm']],
  ])('refuses %s', (_, doc, refused) => {
    expect(briefly(doc())).toEqual(refused)
  })

  it('bears what the two checks say already: a scopeMode that is not the one word, and a runner that is named and not there', () => {
    const scope = refusedOf(quay(() => ({ shapes: [scorer('taste', { ...JUDGES, scopeMode: 'all' }), benchmark('storm', { scopeMode: 'all' })] })))
    expect(scope.kept.map((thing) => [thing.why, 'shape' in thing ? thing.shape : ''])).toEqual([['spec', 'taste'], ['spec', 'storm']])
    const nowhere = refusedOf(quay(() => one(scorer('taste', { ...JUDGES, scopeMode: 'task', runner: 'far shed' }))))
    expect(nowhere.kept).toEqual([{ why: 'across', shape: 'taste', finding: expect.objectContaining({ kind: 'runnerNotThere', name: 'far shed' }) as never }])
  })

  it('keeps every new kind of one drawing in the fixed order', () => {
    const doc = sailing(({ dock, deck, leg }) => {
      const [bell, horn] = [automation('bell', { enabled: 'yes', triggers: 'github' }), automation('horn', { model: 'fable-small' })]
      const [taste, sip] = [scorer('taste', { scopeMode: 'task', passingScore: '2', samplingRate: '200', labels: 'x' }), scorer('sip', { scopeMode: 'task', passingScore: '0.5', labels: 'a 1; b 0.9', rubric: 'r' })]
      const [storm, calm] = [benchmark('storm', {}), benchmark('calm', {})]
      return { shapes: [bell, horn, taste, sip, storm, calm], lines: [line(horn, leg), line(horn, dock), line(taste, deck), line(taste, deck), line(storm, deck), line(storm, leg)] }
    })
    expect(briefly(doc)).toEqual([
      'notTrueOrFalse bell enabled',
      'notNumberToOne taste passingScore',
      'notNumberToHundred taste samplingRate',
      'factNotSaid horn triggers',
      'factNotSaid taste rubric',
      'triggersNotRead bell triggers',
      'labelsNotRead taste labels',
      'labelsOneSide sip',
      'startsNothing bell',
      'startsMany horn',
      'notWithStage horn model',
      'judgesNothing calm',
      'judgesMixed taste',
      'judgesTwice taste',
      'benchmarkLinesMany storm',
    ])
    expect(refusedOf(doc).found).toBe(15)
  })
})

describe('a name of a stranger becomes a path under the folder of its kind, or is refused', () => {
  const KINDS = ['automation', 'scorer', 'benchmark'] as const
  /** A drawing with one shape of the kind that bears the name and lacks nothing. */
  function withName(kind: (typeof KINDS)[number], name: string): Drawing {
    const dock = lead()
    if (kind !== 'automation') return drawing([card(), dock, kind === 'scorer' ? scorer(name) : benchmark(name)])
    const bell = automation(name)
    return drawing([card(), dock, bell], [line(bell, dock)])
  }
  /** What becomes of the drawing: the kinds of what is refused, or the paths that are made beside the card and the foreman. */
  function becomes(doc: Drawing): string[] {
    const answer = folderByHand(doc)
    if ('refused' in answer) return answer.refused.kept.map((thing) => `${thing.why}${thing.why === 'nameOnNoDisk' ? ` ${thing.disk}` : ''}`)
    for (const file of answer.files.slice(2)) {
      expect(isKeptPath(file.path), file.path).toBe(true)
      expect(file.path).toMatch(/^(?:automations|scorers|benchmarks)\/[^/]/)
      expect(file.path.split('/').some((part) => part === '..' || part === '.' || part === '')).toBe(false)
    }
    expect([...redrawn(answer.files).shapes.keys()].sort()).toEqual(Object.values(doc.nodes).map(named).sort())
    return answer.files.slice(2).map((file) => file.path)
  }

  it.each<[string, string, string[]]>([
    ['no letter', '', ['nameEmpty']],
    ['a slash', 'a/b', ['nameWithSlash']],
    ['a slash that would climb', '../../up', ['nameWithSlash']],
    ['the mark of a path of Windows', `a${BACKSLASH}b`, ['nameNotKept']],
    ['a colon', 'c:d', ['nameNotKept']],
    ['a name led by a dot', '.hidden', ['nameNotKept']],
    ['two dots', '..', ['nameNotKept']],
    ['a name of 200 letters', 'n'.repeat(200), ['nameNotKept']],
    ['a name of 10,000 letters', 'n'.repeat(10_000), ['nameNotDrawn']],
    ['a line break', `a${LINE_BREAK}b`, ['nameNotDrawn']],
    ['a mark that turns a line', `a${TURNS_THE_LINE}b`, ['nameNotDrawn']],
    ['a name that ends with a blank', 'x ', ['nameNotDrawn']],
    ['a name that Windows keeps', 'con', ['nameOnNoDisk device']],
    ['another name that Windows keeps', 'nul', ['nameOnNoDisk device']],
    ['a name that ends with a dot', 'x.', ['nameOnNoDisk ending']],
  ])('refuses %s, whatever the kind', (_, name, refused) => {
    for (const kind of KINDS) expect(becomes(withName(kind, name)), kind).toEqual(refused)
  })

  it('writes a name that is a file of the spec and a name that an object keeps for itself', () => {
    expect(becomes(withName('automation', 'automation.md'))).toEqual(['automations/automation.md/automation.md'])
    for (const name of ['__proto__', 'constructor', 'toString']) {
      expect(becomes(withName('automation', name))).toEqual([`automations/${name}/automation.md`])
      expect(becomes(withName('scorer', name))).toEqual([`scorers/${name}/scorer.md`])
      expect(becomes(withName('benchmark', name))).toEqual([`benchmarks/${name}/suite.yaml`])
    }
  })

  it('refuses two names that differ by capitals alone and two scorers of one name, and writes a scorer and a benchmark that bear one', () => {
    expect(becomes(drawing([card(), lead(), benchmark('Storm'), benchmark('storm')]))).toEqual(['nameOnNoDisk oneOnADisk'])
    expect(becomes(drawing([card(), lead(), scorer('taste'), scorer('taste')]))).toEqual(['nameOnNoDisk twice'])
    expect(becomes(drawing([card(), lead(), scorer('storm'), benchmark('storm')]))).toEqual(['scorers/storm/scorer.md', 'benchmarks/storm/suite.yaml'])
  })
})

describe('a value of a stranger never leaves its place in a file of the three kinds', () => {
  const KEY = `${'AKIA'}${'QRSTUVWXYZABCDEF'}`
  const started = (bell: NodeItem): Drawing => {
    const dock = lead()
    return drawing([card(), dock, bell], [line(bell, dock)])
  }
  const judged = (taste: NodeItem): Drawing => drawing([card(), lead(), taste])

  it.each<[string, () => Drawing, string]>([
    ['a provider', () => started(automation('bell', { triggers: `${KEY} fired` })), 'bell'],
    ['the name of a schedule', () => started(automation('bell', { triggers: `schedule cron_fired (${KEY}: 0 9 * * 1)` })), 'bell'],
    ['a prompt', () => started(automation('bell', { triggers: RINGS, prompt: `Ring twice.${LINE_BREAK}${KEY}` })), 'bell'],
    ['the value of a label', () => judged(scorer('taste', { ...JUDGES, scopeMode: 'task', labels: `${KEY} 1; fail 0` })), 'taste'],
    ['a rubric', () => judged(scorer('taste', { ...JUDGES, scopeMode: 'task', rubric: `Look twice.${LINE_BREAK}${KEY}` })), 'taste'],
  ])('refuses %s that looks like a key of a cloud, with the shape named and the value nowhere in the answer', (_, doc, name) => {
    const refused = refusedOf(doc())
    expect(refused).toEqual({ found: 1, kept: [{ why: 'looksSecret', shape: name, looks: expect.any(String) as never }] })
    for (const answer of [JSON.stringify(refused), handRefusedLines(refused, 'superglass').join(LINE_BREAK), JSON.stringify(handRefusedAnswer(refused, 'superglass'))]) expect(answer).not.toContain(KEY)
  })

  it('refuses a mark that is not seen in each of the four facts, and never says a value that does not read', () => {
    const [bell, horn] = [automation('bell', { triggers: `git${NO_WIDTH}hub opened` }), automation('horn', { triggers: RINGS, prompt: `turn${TURNS_THE_LINE}ed` })]
    const [taste, sip] = [scorer('taste', { ...JUDGES, scopeMode: 'task', labels: `pass${NO_WIDTH} 1; fail 0` }), scorer('sip', { ...JUDGES, scopeMode: 'task', rubric: `no${NO_WIDTH}width` })]
    const dock = lead()
    expect(briefly(drawing([card(), dock, bell, horn, taste, sip], [line(bell, dock), line(horn, dock)]))).toEqual(['valueNotDrawn bell triggers', 'valueNotDrawn horn prompt', 'valueNotDrawn taste labels', 'valueNotDrawn sip rubric'])
    const unread = refusedOf(drawing([card(), dock, automation('gong', { triggers: 'hidden-word' }), scorer('nip', { ...JUDGES, scopeMode: 'task', labels: 'hidden-word' })]))
    for (const answer of [handRefusedLines(unread, 'superglass').join(LINE_BREAK), JSON.stringify(handRefusedAnswer(unread, 'superglass'))]) expect(answer).not.toContain('hidden-word')
  })

  it('refuses a prompt and a rubric past the bound of a file', () => {
    const long = 'p'.repeat(FACTORY_FOLDER_LIMITS.fileBytes)
    expect(briefly(started(automation('bell', { triggers: RINGS, prompt: long })))).toEqual(['tooLarge bell'])
    expect(briefly(judged(scorer('taste', { ...JUDGES, scopeMode: 'task', rubric: long })))).toEqual(['tooLarge taste'])
  })

  it.each([`---${LINE_BREAK}name: other${LINE_BREAK}---`, `Look up.${LINE_BREAK}---${LINE_BREAK}triggers: []`, '---', `--- ${LINE_BREAK}`, `${LINE_BREAK}led by a line`])('reads the prompt and the rubric %j back as the one text that was typed, under settings that it does not close', (typed) => {
    const bell = fenced(texts(madeOf(started(automation('bell', { triggers: RINGS, prompt: typed }))).files)['automations/bell/automation.md'])
    expect(bell).toEqual({ settings: { worker: 'dock lead', triggers: [{ provider: 'webhook', event: 'received' }] }, text: `${typed}${LINE_BREAK}` })
    const taste = fenced(texts(madeOf(judged(scorer('taste', { ...JUDGES, scopeMode: 'task', rubric: typed }))).files)['scorers/taste/scorer.md'])
    expect(taste).toEqual({ settings: { name: 'taste', scopeMode: 'task', passingScore: '0.8', labels: [{ value: 'pass', score: '1' }, { value: 'fail', score: '0' }] }, text: `${typed}${LINE_BREAK}` })
  })

  it('reads the value of a label, the name of a schedule and a cron with a colon, a hash sign, the word null or the word yes back as the text that was typed', () => {
    const labels = fenced(texts(madeOf(judged(scorer('taste', { ...JUDGES, scopeMode: 'task', labels: 'a: b 1; # no 0.5; null 0; yes 0.2; --- 0.9' }))).files)['scorers/taste/scorer.md']).settings.labels
    expect(labels).toEqual([{ value: 'a: b', score: '1' }, { value: '# no', score: '0.5' }, { value: 'null', score: '0' }, { value: 'yes', score: '0.2' }, { value: '---', score: '0.9' }])
    const triggers = fenced(texts(madeOf(started(automation('bell', { triggers: 'schedule cron_fired (null: 1:2 9 * * #); schedule cron_fired (yes: @daily); schedule cron_fired (# x: 0 9 * * null)' }))).files)['automations/bell/automation.md']).settings.triggers
    expect(triggers).toEqual([
      { provider: 'schedule', event: 'cron_fired', schedule: { name: 'null', cron: '1:2 9 * * #' } },
      { provider: 'schedule', event: 'cron_fired', schedule: { name: 'yes', cron: '@daily' } },
      { provider: 'schedule', event: 'cron_fired', schedule: { name: '# x', cron: '0 9 * * null' } },
    ])
  })
})

describe('the work grows with the count of the shapes and of the lines of the three kinds', () => {
  /** Benchmarks of the whole task whose names count how often they are read. */
  function suites(count: number): { shapes: NodeItem[]; read: { names: number } } {
    const read = { names: 0 }
    const model = benchmark('suite')
    const shapes = Array.from({ length: count }, (_, nth) =>
      Object.defineProperty({ ...model, id: `suite-${nth}` }, 'label', {
        enumerable: true,
        get: () => {
          read.names += 1
          return `suite ${nth}`
        },
      }),
    )
    return { shapes, read }
  }

  it('makes the 400 files of the bound of 398 benchmarks, each name read once, and refuses 399 before a name is read', () => {
    const fits = suites(FACTORY_FOLDER_LIMITS.files - 2)
    expect(madeOf(drawing([card(), lead(), ...fits.shapes])).files).toHaveLength(FACTORY_FOLDER_LIMITS.files)
    expect(fits.read.names).toBe(FACTORY_FOLDER_LIMITS.files - 2)
    const past = suites(FACTORY_FOLDER_LIMITS.files - 1)
    expect(refusedOf(drawing([card(), lead(), ...past.shapes]))).toEqual({ found: 1, kept: [{ why: 'tooManyShapes', shapes: 401 }] })
    expect(past.read.names).toBe(0)
  })

  it('counts the lines of the three kinds against the lines of a drawing of the folder, each line read once', () => {
    const [dock, deck, taste] = [lead(), hand('deck hand'), scorer('taste', JUDGES)]
    const read = new Map<string, number>()
    const lines = Array.from({ length: FACTORY_DRAWING_LIMITS.lines + 1 }, () => {
      const drawn = line(taste, deck)
      const source = drawn.source
      return Object.defineProperty({ ...drawn }, 'source', {
        enumerable: true,
        get: () => {
          read.set(drawn.id, (read.get(drawn.id) ?? 0) + 1)
          return source
        },
      })
    })
    expect(refusedOf(drawing([card(), dock, deck, taste], lines)).kept).toEqual([{ why: 'judgesTwice', shape: 'taste' }, { why: 'tooManyLines', lines: 601, most: 600 }])
    expect([read.size, [...read.values()].filter((times) => times !== 1)]).toEqual([601, []])
    const fits = Array.from({ length: 20 }, (_, nth) => hand(`hand ${nth}`))
    const wide = scorer('wide', JUDGES)
    expect(madeOf(drawing([card(), dock, wide, ...fits], fits.map((to) => line(wide, to)))).files).toHaveLength(23)
  })
})
