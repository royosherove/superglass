import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { readYaml } from '../yaml'
import { acrossFiles } from './acrossFiles'
import { drawFactory } from './draw'
import { FIELDS } from './fields'
import type { Drawn } from './fields'
import { folderByHand } from './folderByHand'
import type { HandRefused } from './folderByHand'
import { splitFrontMatter } from './frontMatter'
import { FACTORY_FOLDER_LIMITS } from './limits'
import type { Factory, OpenedFile } from './model'
import { readFactory } from './read'
import { specChecked } from './schema'

vi.mock('./read', async (original) => {
  const actual = await original<typeof import('./read')>()
  return { ...actual, readFactory: vi.fn(actual.readFactory) }
})
vi.mock('./acrossFiles', async (original) => {
  const actual = await original<typeof import('./acrossFiles')>()
  return { ...actual, acrossFiles: vi.fn(actual.acrossFiles) }
})

/**
 * A factory that was drawn by hand, a card, one foreman and its workers, as the files of a factory folder: the
 * bytes of each file, the reading of them back, and each thing that is refused or said and not written.
 */

type Drawing = Pick<ArchDocument, 'nodes' | 'edges' | 'diagrams'>

const code = (...points: number[]): string => String.fromCodePoint(...points)
const LINE_BREAK = code(0x0a)
const TURNS_THE_LINE = code(0x202e)
const NO_WIDTH = code(0x200b)

let made = 0
beforeEach(() => {
  made = 0
})

/** A shape of the pack by its kind, or a shape of no pack, with the name and the facts that a person gave it. */
function shape(kind: Drawn | null, label: string, facts?: Record<string, string>, more: Partial<NodeItem> = {}): NodeItem {
  made += 1
  const node = createNode({ ...(kind === null ? {} : { concept: FIELDS[kind].concept }), layerId: 'floor', id: `shape-${made}` })
  return { ...node, label, ...(facts === undefined ? {} : { factory: { facts } }), ...more }
}

const drawing = (...shapes: NodeItem[]): Drawing => ({ nodes: Object.fromEntries(shapes.map((one) => [one.id, one])), edges: {} })

const HARNESS = { 'workerDefaults.harness.type': 'bench', 'workerDefaults.harness.model': 'fable-large' }
const card = (facts: Record<string, string> = HARNESS, label = 'Corner bakery'): NodeItem => shape('configuration', label, facts)
const foreman = (facts?: Record<string, string>, label = 'head baker'): NodeItem => shape('foreman', label, facts)
const worker = (label: string, facts?: Record<string, string>, more?: Partial<NodeItem>): NodeItem => shape('worker', label, facts, more)

const decoder = new TextDecoder('utf-8', { fatal: true })
const texts = (files: readonly OpenedFile[]): Array<[path: string, text: string]> => files.map((file) => [file.path, decoder.decode(file.bytes)])

function filesOf(doc: Drawing): OpenedFile[] {
  const answer = folderByHand(doc)
  if ('refused' in answer) throw new Error(`refused: ${JSON.stringify(answer.refused)}`)
  return answer.files
}

function refusedOf(doc: Drawing, limits = FACTORY_FOLDER_LIMITS): { found: number; kept: HandRefused[] } {
  const answer = folderByHand(doc, limits)
  if ('files' in answer) throw new Error(`made: ${answer.files.map((file) => file.path).join(', ')}`)
  expect(Object.keys(answer)).toEqual(['refused'])
  return answer.refused
}

const BAKERY = (): Drawing =>
  drawing(
    card({ ...HARNESS, 'workerDefaults.harness.reasoningLevel': 'high', 'scorerDefaults.model': 'fable-small' }),
    foreman(),
    worker('dough mixer', { workerRole: 'implement', model: 'fable-small' }),
    worker('oven keeper', { 'harness.type': 'bench', 'harness.model': 'fable 12: hot', reasoningLevel: 'low' }),
    worker('counter clerk'),
  )

describe('a card, a foreman and three workers become the files of a factory folder', () => {
  it('gives exactly five files, with these bytes', () => {
    const lines = (...all: string[]): string => all.map((line) => `${line}${LINE_BREAK}`).join('')
    expect(texts(filesOf(BAKERY()))).toEqual([
      ['factory.yaml', lines('schemaVersion: "0.1"', 'name: Corner bakery', 'repositories: []', 'workerDefaults:', '  harness:', '    type: bench', '    model: fable-large', '    reasoningLevel: high', 'scorerDefaults:', '  model: fable-small')],
      ['workers/head baker/worker.md', lines('---', 'workerRole: foreman', '---')],
      ['workers/dough mixer/worker.md', lines('---', 'workerRole: implement', 'model: fable-small', '---')],
      ['workers/oven keeper/worker.md', lines('---', 'harness:', '  type: bench', '  model: "fable 12: hot"', '  reasoningLevel: low', '---')],
      ['workers/counter clerk/worker.md', lines('---', '---')],
    ])
  })

  it('gives the same files for the drawing turned to a C4 model', () => {
    const drawn = BAKERY()
    const nodes = Object.fromEntries(Object.values(drawn.nodes).map((node) => [node.id, { ...node, concept: 'c4-container', was: node.concept }]))
    expect(texts(filesOf({ ...drawn, nodes }))).toEqual(texts(filesOf(drawn)))
  })

  it('gives files that the reader refuses nothing of and that its two checks find nothing in', () => {
    const factory = readFactory(filesOf(BAKERY())) as Factory
    expect('refused' in factory).toBe(false)
    expect(factory.unread).toEqual([])
    expect(specChecked(factory)).toEqual({ files: 5, found: 0, kept: [] })
    expect(acrossFiles(factory, { notWhole: [], leftOut: [] })).toEqual({ found: 0, kept: [] })
  })

  it('writes a card that says a model alone, and the role of the foreman in small letters whatever its fact says', () => {
    const files = texts(filesOf(drawing(card({ 'workerDefaults.model': 'fable-large', schemaVersion: '0.1' }), foreman({ workerRole: 'FOREMAN', model: 'fable-small' }))))
    expect(files).toEqual([
      ['factory.yaml', ['schemaVersion: "0.1"', 'name: Corner bakery', 'repositories: []', 'workerDefaults:', '  model: fable-large', ''].join(LINE_BREAK)],
      ['workers/head baker/worker.md', ['---', 'workerRole: foreman', 'model: fable-small', '---', ''].join(LINE_BREAK)],
    ])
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

const VALUES = ['fable-large', 'bench 2', 'hot: 12', 'a #b', '- dash', '12', 'true', 'null', "it's", '"quoted"', '[x]', '{y}', '0.1', '&and', '*star', '!bang', '| bar', '> more', '---', '%', '@at', `caf${code(0xe9)}`]
const ROLES = ['triage', 'spec', 'implement', 'review', 'verify', 'custom']
const TRADES = ['mixer', 'Oven keeper', 'clerk no. 2', 'night-shift', 'skills', 'worker.md', 'x_y', `p${code(0xe2)}tissier`]

/** A made drawing that the maker takes: a card, a foreman and up to six workers, with facts that are written and facts that are only said. */
function seededDrawing(next: (below: number) => number): Drawing {
  const value = (): string => VALUES[next(VALUES.length)]
  const worksWith = (under: string, whole: boolean): Record<string, string> => {
    const level = under === '' ? 'reasoningLevel' : `${under}harness.reasoningLevel`
    if (next(2) === 0) return { [`${under}model`]: value() }
    return { [`${under}harness.type`]: value(), ...(whole || next(2) === 0 ? { [`${under}harness.model`]: value() } : {}), ...(next(2) === 0 ? { [level]: value() } : {}) }
  }
  const said = (): Record<string, string> => ({ ...(next(4) === 0 ? { colour: value() } : {}), ...(next(4) === 0 ? { 'harness.auth': '' } : {}) })
  const shapes = [
    card({ ...worksWith('workerDefaults.', true), ...(next(2) === 0 ? { 'scorerDefaults.model': value() } : {}), ...(next(3) === 0 ? { schemaVersion: '0.1' } : {}), ...said() }, `Bakery ${next(1000)}`),
    foreman({ ...(next(2) === 0 ? { workerRole: next(2) === 0 ? 'foreman' : 'Foreman' } : {}), ...(next(2) === 0 ? worksWith('', false) : {}), ...said() }),
  ]
  for (let nth = next(7); nth > 0; nth -= 1) {
    shapes.push(worker(`${TRADES[next(TRADES.length)]} ${nth}`, { ...(next(2) === 0 ? { workerRole: ROLES[next(ROLES.length)] } : {}), ...(next(3) > 0 ? worksWith('', false) : {}), ...said() }, next(5) === 0 ? { state: 'built' } : {}))
  }
  return drawing(...shapes)
}

describe('the round trip loses nothing', () => {
  it('draws, of each of 200 seeded drawings, the same shapes by kind and by name with every fact that was written, and two facts more at the most', () => {
    const next = seeded(4107)
    for (let nth = 0; nth < 200; nth += 1) {
      const doc = seededDrawing(next)
      const redrawn = new Map(drawFactory(readFactory(filesOf(doc)) as Factory).ops.flatMap((op) => (op.op === 'addShape' ? [[`${op.concept} ${op.label}`, op.factory?.facts ?? {}] as const] : [])))
      expect([...redrawn.keys()].sort()).toEqual(Object.values(doc.nodes).map((node) => `${node.concept} ${node.label}`).sort())
      let more = 0
      for (const node of Object.values(doc.nodes)) {
        const kind = node.concept === FIELDS.configuration.concept ? 'configuration' : node.concept === FIELDS.foreman.concept ? 'foreman' : 'worker'
        const written = Object.fromEntries(Object.entries(node.factory?.facts ?? {}).filter(([fact, says]) => FIELDS[kind].facts.some((one) => one.replace('harness|', '') === fact) && says !== ''))
        const drawn = redrawn.get(`${node.concept} ${node.label}`) ?? {}
        const owed = kind === 'foreman' ? { ...written, workerRole: 'foreman' } : written
        expect(drawn).toMatchObject(owed)
        const added = Object.keys(drawn).filter((fact) => !Object.hasOwn(written, fact))
        expect(added).toEqual(kind === 'configuration' ? added.filter((fact) => fact === 'schemaVersion') : kind === 'foreman' ? added.filter((fact) => fact === 'workerRole') : [])
        more += added.length
      }
      expect(more).toBeLessThanOrEqual(2)
    }
  })
})

describe('what is refused whole: no file is given, and each thing bears the name of its shape', () => {
  const kept = (doc: Drawing): HandRefused[] => refusedOf(doc).kept

  it('answers a drawing with no shape of the pack, and one with a skill alone, by a kind of its own', () => {
    expect(refusedOf(drawing(shape(null, 'a sticky note')))).toEqual({ found: 1, kept: [{ why: 'holdsNoFactory' }] })
    expect(refusedOf(drawing(shape('skill', 'kneading'), shape(null, 'a sticky note')))).toEqual({ found: 1, kept: [{ why: 'holdsNoFactory' }] })
    expect(refusedOf(drawing())).toEqual({ found: 1, kept: [{ why: 'holdsNoFactory' }] })
  })

  it.each<[string, () => Drawing, HandRefused[]]>([
    ['no card', () => drawing(foreman()), [{ why: 'noCard' }]],
    ['a second card', () => drawing(card(), card(HARNESS, 'Second bakery'), foreman()), [{ why: 'secondCard', shape: 'Second bakery' }]],
    ['no foreman', () => drawing(card(), worker('dough mixer')), [{ why: 'noForeman' }]],
    ['a second foreman', () => drawing(card(), foreman(), foreman({}, 'night baker')), [{ why: 'secondForeman', shape: 'night baker' }]],
    ['a worker whose role says foreman in any letters', () => drawing(card(), foreman(), worker('dough mixer', { workerRole: 'ForeMan' })), [{ why: 'workerSaysForeman', shape: 'dough mixer', fact: 'workerRole' }]],
    ['a foreman whose role says another', () => drawing(card(), foreman({ workerRole: 'review' })), [{ why: 'foremanSaysOther', shape: 'head baker', fact: 'workerRole' }]],
    ['a card with neither a model nor a harness', () => drawing(card({ 'scorerDefaults.model': 'fable-small' }), foreman()), [{ why: 'noModelNoHarness', shape: 'Corner bakery' }]],
    ['a card with a model that is all blanks', () => drawing(card({ 'workerDefaults.model': '  ' }), foreman()), [{ why: 'noModelNoHarness', shape: 'Corner bakery' }]],
    ['a card with both', () => drawing(card({ ...HARNESS, 'workerDefaults.model': 'fable-large' }), foreman()), [{ why: 'modelAndHarness', shape: 'Corner bakery' }]],
    ['a worker with both', () => drawing(card(), foreman(), worker('dough mixer', { model: 'fable-small', reasoningLevel: 'low' })), [{ why: 'modelAndHarness', shape: 'dough mixer' }]],
    [
      'a card with a harness without its type and its model',
      () => drawing(card({ 'workerDefaults.harness.reasoningLevel': 'high' }), foreman()),
      [
        { why: 'harnessInPart', shape: 'Corner bakery', fact: 'workerDefaults.harness.type' },
        { why: 'harnessInPart', shape: 'Corner bakery', fact: 'workerDefaults.harness.model' },
      ],
    ],
    ['a card of another version', () => drawing(card({ ...HARNESS, schemaVersion: '0.2' }), foreman()), [{ why: 'otherVersion', shape: 'Corner bakery', fact: 'schemaVersion' }]],
    ['a card that names a runner for its scorers', () => drawing(card({ ...HARNESS, 'scorerDefaults.runner': 'big oven' }), foreman()), [{ why: 'across', shape: 'Corner bakery', finding: { kind: 'runnerNotThere', file: 'factory.yaml', line: 9, name: 'big oven' } }]],
    ['a shape of no pack', () => drawing(card(), foreman(), shape(null, 'a sticky note')), [{ why: 'notOfThePack', shape: 'a sticky note' }]],
    ['a diagram inside a shape', () => ({ ...drawing(card(), foreman(), worker('dough mixer', {}, { explodesTo: 'inner' })), diagrams: { inner: {} as never } }), [{ why: 'diagramInside', shape: 'dough mixer' }]],
    ['a card with no name', () => drawing(card(HARNESS, ''), foreman()), [{ why: 'nameEmpty', shape: '' }]],
    ['a card whose name is all blanks', () => drawing(card(HARNESS, '  '), foreman()), [{ why: 'nameEmpty', shape: '  ' }]],
    ['a name of no letter', () => drawing(card(), foreman(), worker('')), [{ why: 'nameEmpty', shape: '' }]],
    ['a name that is all blanks', () => drawing(card(), foreman({}, '   ')), [{ why: 'nameEmpty', shape: '   ' }]],
    ['a name with a slash', () => drawing(card(), foreman(), worker('dough/mixer')), [{ why: 'nameWithSlash', shape: 'dough/mixer' }]],
    ['a name that would stand under the skills of another', () => drawing(card(), foreman(), worker('head baker/skills/knead/SKILL.md')), [{ why: 'nameWithSlash', shape: 'head baker/skills/knead/SKILL.md' }]],
    ['a name with a line break', () => drawing(card(), foreman(), worker(`dough${LINE_BREAK}mixer`)), [{ why: 'nameNotDrawn', shape: `dough${LINE_BREAK}mixer` }]],
    ['a name with a mark that turns the line', () => drawing(card(), foreman(), worker(`dough${TURNS_THE_LINE}mixer`)), [{ why: 'nameNotDrawn', shape: `dough${TURNS_THE_LINE}mixer` }]],
    ['a name with a letter of no width', () => drawing(card(), foreman(), worker(`dough${NO_WIDTH}mixer`)), [{ why: 'nameNotDrawn', shape: `dough${NO_WIDTH}mixer` }]],
    ['a name of 300 letters', () => drawing(card(), foreman(), worker('m'.repeat(300))), [{ why: 'nameNotDrawn', shape: 'm'.repeat(300) }]],
    ['a name of two dots', () => drawing(card(), foreman(), worker('..')), [{ why: 'nameNotKept', shape: '..' }]],
    ['a name led by a dot', () => drawing(card(), foreman(), worker('.git')), [{ why: 'nameNotKept', shape: '.git' }]],
    ['a name with a backslash', () => drawing(card(), foreman(), worker('dough\\mixer')), [{ why: 'nameNotKept', shape: 'dough\\mixer' }]],
    ['a name with a colon', () => drawing(card(), foreman(), worker('c:mixer')), [{ why: 'nameNotKept', shape: 'c:mixer' }]],
    ['a path past its bound', () => drawing(card(), foreman(), worker('m'.repeat(195))), [{ why: 'nameNotKept', shape: 'm'.repeat(195) }]],
    ['a name that a disk keeps for a device', () => drawing(card(), foreman(), worker('nul')), [{ why: 'nameOnNoDisk', shape: 'nul', disk: 'device' }]],
    ['a name that ends with a dot', () => drawing(card(), foreman(), worker('mixer.')), [{ why: 'nameOnNoDisk', shape: 'mixer.', disk: 'ending' }]],
    ['a name with a sign that a disk refuses', () => drawing(card(), foreman(), worker('mixer?')), [{ why: 'nameOnNoDisk', shape: 'mixer?', disk: 'signs' }]],
    ['two workers of one name', () => drawing(card(), foreman(), worker('mixer'), worker('mixer')), [{ why: 'nameOnNoDisk', shape: 'mixer', disk: 'twice' }]],
    ['a worker with the name of the foreman', () => drawing(card(), foreman(), worker('head baker')), [{ why: 'nameOnNoDisk', shape: 'head baker', disk: 'twice' }]],
    ['two names that differ by capitals alone', () => drawing(card(), foreman(), worker('mixer'), worker('Mixer')), [{ why: 'nameOnNoDisk', shape: 'Mixer', disk: 'oneOnADisk' }]],
    ['a value with a line break', () => drawing(card(), foreman(), worker('mixer', { model: `small${LINE_BREAK}workerRole: foreman` })), [{ why: 'valueNotDrawn', shape: 'mixer', fact: 'model' }]],
    ['a value of 201 letters', () => drawing(card(), foreman(), worker('mixer', { 'harness.model': 'm'.repeat(201) })), [{ why: 'valueNotDrawn', shape: 'mixer', fact: 'harness.model' }]],
    ['a name on the card with a mark that turns the line', () => drawing(card(HARNESS, `Corner${TURNS_THE_LINE} bakery`), foreman()), [{ why: 'valueNotDrawn', shape: `Corner${TURNS_THE_LINE} bakery`, fact: 'name' }]],
    ['a file that looks like it holds a secret', () => drawing(card(), foreman(), worker('mixer', { model: `${'AKIA'}${'ABCDEFGHIJKLMNOP'}` })), [{ why: 'looksSecret', shape: 'mixer', looks: expect.any(String) as never }]],
  ])('%s', (_, doc, refused) => {
    expect(refusedOf(doc())).toEqual({ found: refused.length, kept: refused })
  })

  it.each<[Drawn, HandRefused[]]>([
    ['automation', [{ why: 'factNotSaid', shape: 'a later piece', fact: 'triggers' }, { why: 'startsNothing', shape: 'a later piece' }]],
    ['scorer', [{ why: 'factNotSaid', shape: 'a later piece', fact: 'passingScore' }, { why: 'factNotSaid', shape: 'a later piece', fact: 'rubric' }, { why: 'factNotSaid', shape: 'a later piece', fact: 'labels' }, { why: 'judgesNothing', shape: 'a later piece' }]],
    ['benchmark', [{ why: 'judgesNothing', shape: 'a later piece' }]],
  ])('says of a %s with no fact and no line what its file lacks', (kind, lacks) => {
    expect(kept(drawing(card(), foreman(), shape(kind, 'a later piece')))).toEqual(lacks)
  })

  it('refuses a file and a folder past the bytes of the bounds, and more shapes than a folder has files', () => {
    const doc = (): Drawing => drawing(card(), foreman(), worker('mixer'))
    expect(refusedOf(doc(), { ...FACTORY_FOLDER_LIMITS, fileBytes: 60 })).toEqual({ found: 1, kept: [{ why: 'tooLarge', shape: 'Corner bakery' }] })
    expect(refusedOf(doc(), { ...FACTORY_FOLDER_LIMITS, bytes: 100 })).toEqual({ found: 1, kept: [{ why: 'folderTooLarge' }] })
    expect(refusedOf(doc(), { ...FACTORY_FOLDER_LIMITS, files: 2 })).toEqual({ found: 1, kept: [{ why: 'tooManyShapes', shapes: 3 }] })
  })

  it('bears what the check of the spec finds: a role that is none of its words', () => {
    expect(refusedOf(drawing(card(), foreman(), worker('mixer', { workerRole: 'baker' })))).toEqual({ found: 1, kept: [{ why: 'spec', shape: 'mixer', finding: expect.objectContaining({ file: 'workers/mixer/worker.md', line: 2 }) }] })
  })

  it('bears what the reader refuses and what the check across the files finds', () => {
    const doc = (): Drawing => drawing(card(), foreman())
    vi.mocked(readFactory).mockReturnValueOnce({ refused: 'notText', file: 'factory.yaml' })
    expect(kept(doc())).toEqual([{ why: 'unread', shape: 'Corner bakery', refused: { refused: 'notText', file: 'factory.yaml' } }])
    vi.mocked(readFactory).mockImplementationOnce((files) => ({ ...(readFactory(files) as Factory), unread: [{ refused: 'noClosingFence', file: 'workers/head baker/worker.md' }] }))
    expect(kept(doc())).toEqual([{ why: 'unread', shape: 'head baker', refused: { refused: 'noClosingFence', file: 'workers/head baker/worker.md' } }])
    const finding = { kind: 'workerNotThere', file: 'workers/head baker/worker.md', line: 2, name: 'nobody' } as const
    vi.mocked(acrossFiles).mockReturnValueOnce({ found: 3, kept: [finding] })
    expect(refusedOf(doc())).toEqual({ found: 3, kept: [{ why: 'across', shape: 'head baker', finding }] })
    expect(vi.mocked(acrossFiles).mock.lastCall?.[1]).toEqual({ notWhole: [], leftOut: [] })
  })

  it('counts three things that are refused at once as three, in the fixed order of their kinds', () => {
    const doc = drawing(worker('dough/mixer'), shape(null, 'a sticky note'), card(), shape('benchmark', 'early bell'), card(HARNESS, 'Second bakery'), foreman())
    expect(refusedOf(doc)).toEqual({
      found: 4,
      kept: [
        { why: 'secondCard', shape: 'Second bakery' },
        { why: 'judgesNothing', shape: 'early bell' },
        { why: 'notOfThePack', shape: 'a sticky note' },
        { why: 'nameWithSlash', shape: 'dough/mixer' },
      ],
    })
  })

  it('counts twenty-five as twenty-five and keeps the first twenty', () => {
    const notes = Array.from({ length: 25 }, (_, nth) => shape(null, `note ${nth + 1}`))
    const refused = refusedOf(drawing(card(), ...notes, foreman()))
    expect(refused.found).toBe(25)
    expect(refused.kept).toEqual(notes.slice(0, 20).map((note) => ({ why: 'notOfThePack', shape: note.label })))
  })
})

describe('what is said and not written, and stops nothing', () => {
  const said = (doc: Drawing) => {
    const answer = folderByHand(doc)
    return 'files' in answer ? answer.notWritten : answer
  }

  it('says of a drawing with nothing more that no repository is named', () => {
    expect(said(drawing(card(), foreman()))).toEqual([{ why: 'noRepository' }])
  })

  it('says a fact whose name is no key of the spec at that kind of shape, and never writes its name', () => {
    const facts = JSON.parse('{"colour":"brown","__proto__":"x","constructor":"y","workerDefaults.model":"z"}') as Record<string, string>
    const doc = drawing(card(), foreman(), worker('mixer', facts))
    expect(said(doc)).toEqual([...['colour', '__proto__', 'constructor', 'workerDefaults.model'].map((fact) => ({ why: 'noPlace', shape: 'mixer', fact })), { why: 'noRepository' }])
    expect(texts(filesOf(doc))[2]).toEqual(['workers/mixer/worker.md', ['---', '---', ''].join(LINE_BREAK)])
  })

  it('says a fact whose value is empty or all blanks', () => {
    const doc = drawing(card({ ...HARNESS, 'scorerDefaults.model': '' }), foreman({ model: '   ' }))
    expect(said(doc)).toEqual([{ why: 'emptyValue', shape: 'Corner bakery', fact: 'scorerDefaults.model' }, { why: 'emptyValue', shape: 'head baker', fact: 'model' }, { why: 'noRepository' }])
  })

  it('counts the states of the shapes and every line of the drawing', () => {
    const doc = drawing(card(), foreman(), worker('mixer', {}, { state: 'built' }), worker('clerk', {}, { state: 'planned' }))
    const lines = { edges: { one: {} as never, two: {} as never, three: {} as never } }
    expect(said({ ...doc, ...lines })).toEqual([{ why: 'noField', states: 2, accountIds: 0 }, { why: 'lines', lines: 3 }, { why: 'noRepository' }])
  })
})

describe('the work grows with the count of the shapes', () => {
  /** So many workers beside a card and a foreman, each shape counting how often its name is asked. */
  function counting(workers: number): { doc: Drawing; asked: Map<string, number> } {
    const asked = new Map<string, number>()
    const counted = (node: NodeItem): NodeItem => {
      const name = node.label
      return Object.defineProperty({ ...node }, 'label', {
        enumerable: true,
        get: () => {
          asked.set(name, (asked.get(name) ?? 0) + 1)
          return name
        },
      })
    }
    const model = worker('model')
    const all = [card(), foreman(), ...Array.from({ length: workers }, (_, nth) => ({ ...model, id: `worker-${nth}`, label: `baker ${nth}` }))].map(counted)
    return { doc: drawing(...all), asked }
  }

  it('refuses 20,000 workers by the bound and asks no name', () => {
    const { doc, asked } = counting(20_000)
    expect(refusedOf(doc)).toEqual({ found: 1, kept: [{ why: 'tooManyShapes', shapes: 20_002 }] })
    expect(asked.size).toBe(0)
  })

  it('makes the 400 files of the bound of 398 workers, and asks each name once', () => {
    const { doc, asked } = counting(FACTORY_FOLDER_LIMITS.files - 2)
    expect(filesOf(doc)).toHaveLength(FACTORY_FOLDER_LIMITS.files)
    expect(asked.size).toBe(FACTORY_FOLDER_LIMITS.files)
    expect([...asked.values()].filter((times) => times !== 1)).toEqual([])
  })
})

describe('no value becomes a key or closes the settings of a worker', () => {
  const MARKS = ['- item', '---', '--- ', '...', '&anchor', '*alias', '!tag', '| block', '> folded', '[', '{', '[a, b]', '{a: b}', 'model: other', '? key', '#', "'", '"', '\\']

  it.each(MARKS.filter((mark) => mark.trim() === mark))('reads %j back as the one value of its key, in the card and in a worker', (mark) => {
    const [factoryFile, , mixer] = texts(filesOf(drawing(card({ 'workerDefaults.model': mark }), foreman(), worker('mixer', { 'harness.model': mark }))))
    const parts = splitFrontMatter(mixer[1])
    if (typeof parts === 'string') throw new Error(parts)
    expect(parts.body).toBe('')
    expect(readYaml(parts.settings)).toMatchObject({ value: { entries: [{ key: 'harness', value: { entries: [{ key: 'model', value: { kind: 'text', text: mark } }] } }] } })
    const read = readYaml(factoryFile[1])
    expect(read).toMatchObject({ value: { entries: [{ key: 'schemaVersion' }, { key: 'name' }, { key: 'repositories' }, { key: 'workerDefaults', value: { entries: [{ key: 'model', value: { kind: 'text', text: mark } }] } }] } })
    expect('value' in read && read.value?.kind === 'map' ? read.value.entries.length : 0).toBe(4)
  })

  it('refuses a value that ends with a blank, which a drawing would not show again', () => {
    expect(refusedOf(drawing(card(), foreman({ model: '--- ' }))).kept).toEqual([{ why: 'valueNotDrawn', shape: 'head baker', fact: 'model' }])
  })
})
