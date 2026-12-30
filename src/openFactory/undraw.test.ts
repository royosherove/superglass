import { beforeEach, describe, expect, it, vi } from 'vitest'
import { drawnKeepingItsFolder, factoryDrawing } from '../api/openFactory'
import { applyOps } from '../api/ops'
import { accountZoneConcepts } from '../model/accountId'
import { createNode } from '../model/defaults'
import { keepFolder } from '../model/factoryFolder'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { factoryOf, READABLE } from '../testing/factoryFolders'
import { asOpened, openedFiles } from '../testing/keptFolders'
import { readYaml } from '../yaml/read'
import { drawFactory } from './draw'
import { FIELDS, STAGES_INSIDE } from './fields'
import { isKeptPath } from './keptPath'
import { FACTORY_FOLDER_LIMITS } from './limits'
import type { OpenedFile } from './model'
import { folderOfDrawing } from './undraw'

vi.mock('../yaml/read', async (original) => {
  const actual = await original<typeof import('../yaml/read')>()
  return { ...actual, readYaml: vi.fn(actual.readYaml) }
})

/**
 * The folder of a drawing as the drawing says it now: a fact that was changed in the drawing is one changed
 * value of the file that holds it, and what the folder does not take is named.
 */

const file = (path: string, text: string): OpenedFile => ({ path, bytes: new TextEncoder().encode(text) })
const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
const textOf = (files: readonly OpenedFile[], path: string): string => decoder.decode(files.find((one) => one.path === path)?.bytes)

/** The drawing that the command makes of these files, saved and read again. */
function drawingOf(name: string, files: readonly OpenedFile[] = openedFiles(name)): ArchDocument {
  const factory = factoryOf(files)
  const drawing = factoryDrawing(factory)
  if ('tooLarge' in drawing) throw new Error(`${name} is too large to draw`)
  return parseDocument(serializeDocument(drawnKeepingItsFolder(name, drawing, factory).doc)).doc
}

const idOf = (doc: ArchDocument, label: string): string => Object.values(doc.nodes).find((node) => node.label === label)!.id

/** Changes facts of the shape with that name; a fact that is given as undefined is taken away. */
function setFacts(doc: ArchDocument, label: string, facts: Record<string, string | undefined>): void {
  const node = doc.nodes[idOf(doc, label)]
  const now: Record<string, string> = { ...node.factory?.facts }
  for (const [name, value] of Object.entries(facts)) {
    if (value === undefined) delete now[name]
    else now[name] = value
  }
  node.factory = { ...node.factory, facts: now }
}

const NOTHING = { changed: [], moved: [], notWritten: [], differs: { newShapes: 0, goneShapes: 0, changedLines: 0 } }
const differing = (doc: ArchDocument) => {
  const { changed, moved, notWritten, differs } = folderOfDrawing(doc)
  return { changed, moved, notWritten, differs }
}

/** A small factory with the forms that are not written: a value longer than a drawing shows, and a text of several lines. */
const MILL: OpenedFile[] = [
  file('factory.yaml', 'schemaVersion: "0.1"\nname: mill\nworkerDefaults:\n  model: auto # the default\nblueprint:\n  start:\n    to: press\n  stages:\n    press:\n      worker: miller\n      to: end\n'),
  file('workers/miller/worker.md', `---\nworkerRole: press\nmodel: ${'m'.repeat(400)}\nharness:\n  type: |\n    two\n    lines\n---\nPress the sheets.\n---\nmodel: stays\n`),
  file('runners/box.yaml', 'platform:\n  os: linux\n  arch: "x86_64"\n'),
]

describe('a drawing in which nothing was changed', () => {
  it.each(READABLE)('differs in nothing from what the kept files of "%s" draw, and its files come back as they were read', (name) => {
    const now = folderOfDrawing(drawingOf(name))
    expect({ changed: now.changed, moved: now.moved, notWritten: now.notWritten, differs: now.differs }).toEqual(NOTHING)
    expect(asOpened(now.files)).toEqual(asOpened(openedFiles(name)))
  })

  it('differs in nothing where it was turned to a C4 model since', () => {
    const { doc } = applyOps(drawingOf('ticket-line'), [{ op: 'setNotation', to: 'c4' }])
    const now = folderOfDrawing(doc)
    expect({ changed: now.changed, moved: now.moved, notWritten: now.notWritten, differs: now.differs }).toEqual(NOTHING)
    expect(asOpened(now.files)).toEqual(asOpened(openedFiles('ticket-line')))
  })

  it('answers the kept files as they were read where they are not read as a factory, and nothing of a drawing that keeps none', () => {
    const broken = [file('factory.yaml', 'name: &anchor mill\n'), file('runners/box.yaml', 'platform:\n  os: linux\n')]
    const doc = drawingOf('mill', MILL)
    doc.factoryFolder = keepFolder(broken)
    setFacts(doc, 'box', { os: 'windows' })
    const now = folderOfDrawing(doc)
    expect(asOpened(now.files)).toEqual(asOpened(broken))
    expect({ name: now.name, changed: now.changed, moved: now.moved, notWritten: now.notWritten, differs: now.differs }).toEqual({ name: undefined, ...NOTHING })
    delete doc.factoryFolder
    expect(folderOfDrawing(doc)).toEqual({ files: [], ...NOTHING })
  })
})

describe('a fact that was changed in the drawing', () => {
  it('is one changed value of the file of its shape, and every other byte of that file stays', () => {
    const doc = drawingOf('ticket-line')
    setFacts(doc, 'reviewer', { model: 'large' })
    const now = folderOfDrawing(doc)
    expect({ changed: now.changed, moved: now.moved, notWritten: now.notWritten, differs: now.differs }).toEqual({ ...NOTHING, changed: [{ path: 'workers/reviewer/worker.md', values: 1 }] })
    const before = textOf(openedFiles('ticket-line'), 'workers/reviewer/worker.md')
    expect(before).toContain('\nmodel: auto\n---\nYou are the reviewer')
    expect(textOf(now.files, 'workers/reviewer/worker.md')).toBe(before.replace('\nmodel: auto\n', '\nmodel: large\n'))
    const others = (files: readonly OpenedFile[]) => asOpened(files.filter((one) => one.path !== 'workers/reviewer/worker.md'))
    expect(others(now.files)).toEqual(others(openedFiles('ticket-line')))
    expect(now.files.map((one) => one.path)).toEqual(openedFiles('ticket-line').map((one) => one.path))
  })

  it('is written in a file that begins with a byte order mark, which stays', () => {
    const doc = drawingOf('odd')
    setFacts(doc, 'mill-door', { authMode: 'token', enabled: 'true' })
    const now = folderOfDrawing(doc)
    expect(now.changed).toEqual([{ path: 'webhooks/mill-door.yaml', values: 2 }])
    expect(textOf(now.files, 'webhooks/mill-door.yaml')).toBe('\ufeffauthMode: token\nsecretName: MILL_DOOR_SECRET\nenabled: true\n')
  })

  it('is written under its keys, keeps the marks and the comment of its line, and never reaches the text after the settings', () => {
    const doc = drawingOf('mill', MILL)
    setFacts(doc, 'mill', { 'workerDefaults.model': 'large: v2' })
    setFacts(doc, 'box', { os: 'windows', arch: 'arm64' })
    setFacts(doc, 'miller', { workerRole: 'grind' })
    const now = folderOfDrawing(doc)
    expect(now.changed).toEqual([{ path: 'factory.yaml', values: 1 }, { path: 'workers/miller/worker.md', values: 1 }, { path: 'runners/box.yaml', values: 2 }])
    expect(now.notWritten).toEqual([])
    expect(textOf(now.files, 'factory.yaml')).toBe(textOf(MILL, 'factory.yaml').replace('model: auto # the default', 'model: "large: v2" # the default'))
    expect(textOf(now.files, 'runners/box.yaml')).toBe('platform:\n  os: windows\n  arch: "arm64"\n')
    expect(textOf(now.files, 'workers/miller/worker.md')).toBe(textOf(MILL, 'workers/miller/worker.md').replace('workerRole: press', 'workerRole: grind'))
  })
})

describe('what the drawing says and the folder does not take is named, and stops nothing else', () => {
  const KEY = `${'AKIA'}${'ABCDEFGHIJKLMNOP'}`

  it('names each fact that is not written with its shape, its file and why, and writes the fact beside it', () => {
    const doc = drawingOf('mill', MILL)
    setFacts(doc, 'miller', { model: 'small', 'harness.model': 'large', 'harness.type': 'plain', workerRole: undefined, colour: 'green' })
    setFacts(doc, 'press', { [STAGES_INSIDE]: '4', model: 'small' })
    setFacts(doc, 'box', { os: 'two\nlines', arch: 'arm64' })
    const now = folderOfDrawing(doc)
    expect(now.notWritten).toEqual([
      { why: 'takenAway', shape: 'miller', fact: 'workerRole', file: 'workers/miller/worker.md' },
      { why: 'shownInPart', shape: 'miller', fact: 'model', file: 'workers/miller/worker.md' },
      { why: 'noKey', shape: 'miller', fact: 'harness.model', file: 'workers/miller/worker.md' },
      { why: 'notOneLine', shape: 'miller', fact: 'harness.type', file: 'workers/miller/worker.md' },
      { why: 'noPlace', shape: 'miller', fact: 'colour' },
      { why: 'noPlace', shape: 'press', fact: STAGES_INSIDE },
      { why: 'noPlace', shape: 'press', fact: 'model' },
      { why: 'notOneLine', shape: 'box', fact: 'os', file: 'runners/box.yaml' },
    ])
    expect(now.changed).toEqual([{ path: 'runners/box.yaml', values: 1 }])
    expect(textOf(now.files, 'runners/box.yaml')).toBe('platform:\n  os: linux\n  arch: "arm64"\n')
    expect(textOf(now.files, 'workers/miller/worker.md')).toBe(textOf(MILL, 'workers/miller/worker.md'))
  })

  it('names a skill with another name, which keeps its folder, and no shape whose name the folder does not give', () => {
    const doc = drawingOf('mill', [...MILL, file('skills/weigh/SKILL.md', 'Weigh the sheets.\n')])
    doc.nodes[idOf(doc, 'weigh')].label = 'measure'
    doc.nodes[idOf(doc, 'Start')].label = 'Begin'
    expect(differing(doc)).toEqual({ ...NOTHING, notWritten: [{ why: 'renamed', shape: 'measure', was: 'weigh' }] })
  })

  it('does not write the values of a file that would then look like it holds a secret, and names the file alone', () => {
    const doc = drawingOf('mill', MILL)
    setFacts(doc, 'box', { os: KEY })
    setFacts(doc, 'mill', { 'workerDefaults.model': 'large' })
    const now = folderOfDrawing(doc)
    expect(now.notWritten).toEqual([{ why: 'looksSecret', file: 'runners/box.yaml', values: 1 }])
    expect(now.changed).toEqual([{ path: 'factory.yaml', values: 1 }])
    expect(textOf(now.files, 'runners/box.yaml')).toBe(textOf(MILL, 'runners/box.yaml'))
    expect(JSON.stringify(now.notWritten)).not.toContain(KEY)
  })

  it('counts the shapes of a factory folder that are new or gone and the lines that were drawn, deleted or moved', () => {
    const doc = drawingOf('mill', MILL)
    const [miller, box, press] = ['miller', 'box', 'press'].map((label) => idOf(doc, label))
    const [first, second, third] = Object.keys(doc.edges)
    doc.nodes.extra = { ...doc.nodes[miller], id: 'extra' }
    doc.nodes.note = { ...doc.nodes[miller], id: 'note', concept: 'note' }
    delete doc.nodes[box]
    doc.nodes[press] = { ...doc.nodes[press], concept: doc.nodes[miller].concept }
    doc.edges.drawn = { ...doc.edges[first], id: 'drawn' }
    doc.edges[second] = { ...doc.edges[second], target: { ...doc.edges[second].target, nodeId: 'extra' } }
    delete doc.edges[third]
    expect(differing(doc)).toEqual({ ...NOTHING, differs: { newShapes: 2, goneShapes: 2, changedLines: 3 } })
  })
})

describe('a state and an account id, which no file of a factory folder has a field for', () => {
  const LEDGER_ID = '123456789012'

  /** The drawing of the mill with an account zone drawn into it by hand. */
  function millWithZone(accountId?: string): { doc: ArchDocument; zone: string } {
    const doc = drawingOf('mill', MILL)
    const zone = createNode({ concept: accountZoneConcepts()[0], layerId: doc.nodes[idOf(doc, 'miller')].layerId })
    doc.nodes[zone.id] = { ...zone, label: 'Ledger', ...(accountId !== undefined && { accountId }) }
    return { doc, zone: zone.id }
  }

  it('are counted once for the whole drawing as not written, first of what is named, and every file stays byte for byte', () => {
    const { doc } = millWithZone(LEDGER_ID)
    const asRead = folderOfDrawing(doc)
    expect(asRead.notWritten).toEqual([{ why: 'noField', states: 0, accountIds: 1 }])
    doc.nodes[idOf(doc, 'miller')].state = 'planned'
    doc.nodes[idOf(doc, 'press')].state = 'on hold'
    setFacts(doc, 'miller', { colour: 'green' })
    const now = folderOfDrawing(doc)
    expect(now.notWritten).toEqual([
      { why: 'noField', states: 2, accountIds: 1 },
      { why: 'noPlace', shape: 'miller', fact: 'colour' },
    ])
    expect(now.files).toEqual(asRead.files)
    expect(now.files.map((one) => textOf(now.files, one.path))).toEqual(MILL.map((one) => textOf(MILL, one.path)))
    expect([now.changed, now.moved]).toEqual([[], []])
  })

  it('are not named where no shape shows one: an account zone with no id, and an id on a shape that is no account zone', () => {
    const { doc } = millWithZone()
    doc.nodes[idOf(doc, 'miller')].accountId = LEDGER_ID
    expect(folderOfDrawing(doc).notWritten).toEqual([])
  })

  it('are not named of a drawing whose kept files are not read as a factory: no folder is written of it', () => {
    const doc = drawingOf('mill', MILL)
    doc.nodes[idOf(doc, 'miller')].state = 'planned'
    doc.factoryFolder = keepFolder([file('factory.yaml', 'name: &anchor mill\n')])
    expect(folderOfDrawing(doc).notWritten).toEqual([])
  })
})

describe('a shape with another name', () => {
  const KEY = `${'AKIA'}${'ABCDEFGHIJKLMNOP'}`
  const rename = (doc: ArchDocument, was: string, name: string): void => void (doc.nodes[idOf(doc, was)].label = name)
  const pathsOf = (files: readonly OpenedFile[]): string[] => files.map((one) => one.path)
  /** The files of "mill" with one file more or another text of a file. */
  const millWith = (...more: OpenedFile[]): OpenedFile[] => [...MILL.filter((one) => !more.some((other) => other.path === one.path)), ...more]

  it('moves the folder of a worker with every file under it, and its name follows in the file that names it: every other byte stays', () => {
    const run: OpenedFile = { ...file('workers/miller/skills/press/run', '#!/bin/sh\n'), program: true }
    const doc = drawingOf('mill', millWith(run))
    rename(doc, 'miller', 'grinder')
    const now = folderOfDrawing(doc)
    expect({ changed: now.changed, moved: now.moved, notWritten: now.notWritten }).toEqual({ changed: [{ path: 'factory.yaml', values: 1 }], moved: [{ from: 'workers/miller', to: 'workers/grinder' }], notWritten: [] })
    expect(pathsOf(now.files)).toEqual(['factory.yaml', 'workers/grinder/worker.md', 'runners/box.yaml', 'workers/grinder/skills/press/run'])
    expect(textOf(now.files, 'factory.yaml')).toBe(textOf(MILL, 'factory.yaml').replace('worker: miller', 'worker: grinder'))
    expect(asOpened(now.files.slice(1))).toEqual(asOpened([{ ...MILL[1], path: 'workers/grinder/worker.md' }, MILL[2], { ...run, path: 'workers/grinder/skills/press/run' }]))
  })

  it('moves the file of a runner, and its name follows in factory.yaml and in the worker that runs on it', () => {
    const doc = drawingOf('ticket-line')
    rename(doc, 'linux-small', 'small box')
    const now = folderOfDrawing(doc)
    expect({ changed: now.changed, moved: now.moved, notWritten: now.notWritten }).toEqual({ changed: [{ path: 'factory.yaml', values: 1 }, { path: 'workers/coder/worker.md', values: 1 }], moved: [{ from: 'runners/linux-small.yaml', to: 'runners/small box.yaml' }], notWritten: [] })
    expect(pathsOf(now.files)).toEqual(pathsOf(openedFiles('ticket-line')).map((one) => (one === 'runners/linux-small.yaml' ? 'runners/small box.yaml' : one)))
    for (const path of ['factory.yaml', 'workers/coder/worker.md']) expect(textOf(now.files, path)).toBe(textOf(openedFiles('ticket-line'), path).replace('runner: linux-small', 'runner: small box'))
  })

  it('follows in every place that names a worker or a runner, in a list too and in a stage inside a stage, and never in a text that is no name', () => {
    const files = [
      file('factory.yaml', 'name: mill\ndescription: miller presses on box\nworkerDefaults:\n  runner: box\nscorerDefaults:\n  runner: box\nblueprint:\n  worker: miller\n  stages:\n    press:\n      prompt: ask miller\n      stages:\n        pulp:\n          worker: miller\n          to: end\n      to: end\n'),
      file('workers/miller/worker.md', '---\nrunner: box\nspawnableBy: [helper, miller]\n---\nYou are miller, on box.\n'),
      file('workers/helper/worker.md', '---\nspawnableBy:\n  - miller\n---\nHelp miller.\n'),
      file('automations/daily/automation.md', '---\nworker: miller\nrunner: box\n---\nWake miller.\n'),
      file('scorers/quality/scorer.md', '---\nrunner: box\nworkers:\n  - helper\n  - miller\n---\nJudge miller.\n'),
      file('benchmarks/sheets/suite.yaml', 'worker: miller\ncorrectnessScorer:\n  runner: box\nconfigurations:\n  - workers:\n      - worker: miller\n        model: small\n'),
      file('runners/box.yaml', 'platform:\n  os: linux\n'),
    ]
    const doc = drawingOf('mill', files)
    rename(doc, 'miller', 'grinder')
    rename(doc, 'box', 'crate')
    const now = folderOfDrawing(doc)
    expect(now.notWritten).toEqual([])
    expect(now.moved).toEqual([{ from: 'runners/box.yaml', to: 'runners/crate.yaml' }, { from: 'workers/miller', to: 'workers/grinder' }])
    expect(now.changed).toEqual([{ path: 'factory.yaml', values: 4 }, { path: 'workers/grinder/worker.md', values: 2 }, { path: 'workers/helper/worker.md', values: 1 }, { path: 'automations/daily/automation.md', values: 2 }, { path: 'scorers/quality/scorer.md', values: 2 }, { path: 'benchmarks/sheets/suite.yaml', values: 3 }])
    const follows = (text: string): string => text.replace(/(worker: |runner: |- |, )miller|(runner: )box/g, (_all, before: string | undefined) => (before === undefined ? 'runner: crate' : `${before}grinder`))
    for (const one of files) expect(decoder.decode(now.files.find((other) => other.path === one.path.replace('workers/miller/', 'workers/grinder/').replace('box.yaml', 'crate.yaml'))?.bytes), one.path).toBe(follows(decoder.decode(one.bytes)))
    expect(textOf(now.files, 'workers/grinder/worker.md')).toBe('---\nrunner: crate\nspawnableBy: [helper, grinder]\n---\nYou are miller, on box.\n')
  })

  it('writes a fact that names a runner as the fact where it was changed, and lets the new name follow where it was not', () => {
    const files = [file('factory.yaml', 'name: mill\nscorerDefaults:\n  runner: box\n'), file('scorers/quality/scorer.md', '---\nrunner: box\n---\nJudge.\n'), file('runners/box.yaml', 'platform:\n  os: linux\n'), file('runners/tub.yaml', 'platform:\n  os: linux\n')]
    const doc = drawingOf('mill', files)
    rename(doc, 'box', 'crate')
    setFacts(doc, 'quality', { runner: 'tub' })
    const now = folderOfDrawing(doc)
    expect(now.notWritten).toEqual([])
    expect(textOf(now.files, 'factory.yaml')).toBe('name: mill\nscorerDefaults:\n  runner: crate\n')
    expect(textOf(now.files, 'scorers/quality/scorer.md')).toBe('---\nrunner: tub\n---\nJudge.\n')
  })

  it('moves an automation, a webhook, a scorer and a benchmark with its tasks, which no file names', () => {
    const doc = drawingOf('odd')
    const before = pathsOf(openedFiles('odd'))
    const things = factoryOf(openedFiles('odd'))
    const names = [things.automations[0], things.webhooks[0], things.scorers[0], things.benchmarks[0]].map((one) => one.name)
    const kinds = ['automation', 'webhook', 'scorer', 'benchmark'] as const
    for (const [nth, name] of names.entries()) Object.values(doc.nodes).find((node) => node.label === name && node.concept === FIELDS[kinds[nth]].concept)!.label = `${name} two`
    const now = folderOfDrawing(doc)
    expect({ changed: now.changed, notWritten: now.notWritten }).toEqual({ changed: [], notWritten: [] })
    expect(now.moved.map((one) => one.from).sort()).toEqual([`automations/${names[0]}`, `benchmarks/${names[3]}`, `scorers/${names[2]}`, `webhooks/${names[1]}.yaml`])
    expect(before.some((one) => one.startsWith(`benchmarks/${names[3]}/tasks/`))).toBe(true)
    expect(pathsOf(now.files)).toEqual(before.map((one) => now.moved.reduce((path, { from, to }) => (path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : path), one)))
    expect(asOpened(now.files.map((one, nth) => ({ ...one, path: before[nth] })))).toEqual(asOpened(openedFiles('odd')))
  })

  it('does not write a name that no folder or file can have, and says which of the two', () => {
    for (const name of ['a/b', 'a/skills/b/c', '..', '.git', 'x:y', 'two\nlines', 'turns\u202ethe line', 'ends ', '', 'n'.repeat(300)]) {
      const doc = drawingOf('mill', MILL)
      rename(doc, 'miller', name)
      rename(doc, 'box', name)
      expect(differing(doc), name).toEqual({ ...NOTHING, notWritten: [{ why: 'nameUnfit', shape: name, was: 'box', holds: 'file' }, { why: 'nameUnfit', shape: name, was: 'miller', holds: 'folder' }] })
    }
  })

  it('does not write a name that another thing of its kind has, as it was read or as a new name, capitals aside; its own name in other capitals is written', () => {
    const taken = (was: string, name: string, kind = 'worker') => ({ why: 'nameTaken', shape: name, was, kind })
    const names = (changes: Record<string, string>) => {
      const doc = drawingOf('ticket-line')
      for (const [was, name] of Object.entries(changes)) rename(doc, was, name)
      const { moved, notWritten } = folderOfDrawing(doc)
      return { moved, notWritten }
    }
    expect(names({ reviewer: 'coder' })).toEqual({ moved: [], notWritten: [taken('reviewer', 'coder')] })
    expect(names({ reviewer: 'CODER' })).toEqual({ moved: [], notWritten: [taken('reviewer', 'CODER')] })
    expect(names({ reviewer: 'foreman' })).toEqual({ moved: [], notWritten: [taken('reviewer', 'foreman')] })
    expect(names({ foreman: 'coder' })).toEqual({ moved: [], notWritten: [taken('foreman', 'coder', 'foreman')] })
    expect(names({ reviewer: 'checker', coder: 'Checker' })).toEqual({ moved: [], notWritten: [taken('coder', 'Checker'), taken('reviewer', 'checker')] })
    expect(names({ reviewer: 'coder', coder: 'reviewer' }).moved).toEqual([])
    expect(names({ reviewer: 'Reviewer', coder: 'checker' })).toEqual({ moved: [{ from: 'workers/coder', to: 'workers/checker' }, { from: 'workers/reviewer', to: 'workers/Reviewer' }], notWritten: [] })
  })

  it('writes a name whole or not at all: where a file names the thing in a form that is not changed, nothing moves and no other place follows, and the facts are written', () => {
    const files = millWith(file('factory.yaml', 'name: mill\nblueprint:\n  worker: miller\n  stages:\n    press:\n      worker: |-\n        miller\n      to: end\n'))
    const doc = drawingOf('mill', files)
    rename(doc, 'miller', 'grinder')
    rename(doc, 'box', 'crate')
    setFacts(doc, 'grinder', { workerRole: 'grind' })
    const now = folderOfDrawing(doc)
    expect(now.notWritten).toEqual([{ why: 'cannotFollow', shape: 'grinder', was: 'miller', file: 'factory.yaml' }])
    expect({ changed: now.changed, moved: now.moved }).toEqual({ changed: [{ path: 'workers/miller/worker.md', values: 1 }], moved: [{ from: 'runners/box.yaml', to: 'runners/crate.yaml' }] })
    expect(textOf(now.files, 'factory.yaml')).toBe(textOf(files, 'factory.yaml'))
    expect(pathsOf(now.files)).toEqual(['workers/miller/worker.md', 'runners/crate.yaml', 'factory.yaml'])
  })

  it('does not write the name of a worker or a runner where a file that may name it was not read, and names the file; a thing that no file names still moves', () => {
    const doc = drawingOf('mill', millWith(file('scorers/quality/scorer.md', '---\nworkers: [miller\n'), file('webhooks/door.yaml', 'enabled: true\n')))
    rename(doc, 'miller', 'grinder')
    rename(doc, 'door', 'gate')
    expect(differing(doc)).toEqual({ ...NOTHING, moved: [{ from: 'webhooks/door.yaml', to: 'webhooks/gate.yaml' }], notWritten: [{ why: 'unread', shape: 'grinder', was: 'miller', file: 'scorers/quality/scorer.md' }] })
  })

  it('does not write a name with which a file looks like it holds a secret, and never says that name', () => {
    const doc = drawingOf('ticket-line')
    rename(doc, 'linux-small', KEY)
    const now = folderOfDrawing(doc)
    expect({ changed: now.changed, moved: now.moved }).toEqual({ changed: [], moved: [] })
    expect(now.notWritten).toHaveLength(1)
    expect(now.notWritten[0]).toMatchObject({ why: 'looksSecret', was: 'linux-small' })
    expect(JSON.stringify(now.notWritten)).not.toContain(KEY)
    expect(asOpened(now.files)).toEqual(asOpened(openedFiles('ticket-line')))
  })

  it('does not write a fact or a name that makes its file larger than a file of a folder may be, nor a change that makes the folder larger than a folder may be', () => {
    const body = (bytes: number, settings: string): string => `${settings}${'x'.repeat(bytes - settings.length)}`
    const full = millWith(file('workers/miller/worker.md', body(FACTORY_FOLDER_LIMITS.fileBytes, '---\nworkerRole: press\nrunner: box\n---\n')))
    const facts = drawingOf('mill', full)
    setFacts(facts, 'miller', { workerRole: 'presses' })
    expect(differing(facts)).toEqual({ ...NOTHING, notWritten: [{ why: 'tooLarge', file: 'workers/miller/worker.md', values: 1 }] })
    const names = drawingOf('mill', full)
    rename(names, 'box', 'crate')
    const now = folderOfDrawing(names)
    expect({ changed: now.changed, moved: now.moved, notWritten: now.notWritten }).toEqual({ changed: [], moved: [], notWritten: [{ why: 'tooLarge', was: 'box', file: 'workers/miller/worker.md' }] })
    expect(asOpened(now.files)).toEqual(asOpened(full))

    const small = MILL.reduce((sum, one) => sum + one.bytes.length, 0)
    const pages = Array.from({ length: 16 }, (_, at) => file(`stages/page${at}.md`, 'x'.repeat(at === 0 ? FACTORY_FOLDER_LIMITS.fileBytes - small : FACTORY_FOLDER_LIMITS.fileBytes)))
    const whole = drawingOf('mill', millWith(...pages))
    setFacts(whole, 'box', { arch: 'arm64-v8' })
    expect(differing(whole)).toEqual({ ...NOTHING, notWritten: [{ why: 'folderTooLarge' }] })
    expect(asOpened(folderOfDrawing(whole).files)).toEqual(asOpened(millWith(...pages)))
  })
})

describe('a stage, a gate and the factory with another name', () => {
  const rename = (doc: ArchDocument, was: string, name: string): void => void (doc.nodes[idOf(doc, was)].label = name)
  const FACTORY = 'name: mill\nblueprint:\n  start:\n    to: [press]\n  stages:\n    press: # the first\n      prompt: press it, then pack\n      gates:\n        dry:\n          when: wet\n      to:\n        - stage: pack\n          when: press is done\n        - end\n    pack:\n      start:\n        to: fold\n      stages:\n        fold:\n          gates:\n            dry:\n              when: wet\n          to: press\n      gates:\n        weighed:\n          when: light\n      to: press\n'
  const files = [
    file('factory.yaml', FACTORY),
    file('automations/daily/automation.md', '---\nstage: press\n---\nStart at press.\n'),
    file('scorers/quality/scorer.md', '---\nstages:\n  - pack\n  - press\n---\nJudge press.\n'),
    file('benchmarks/sheets/suite.yaml', 'stage: press\n'),
  ]

  it('writes a stage and a gate as their keys and the factory as its name, and the name of a stage follows in every way on of the blueprint and in the files that name it', () => {
    const doc = drawingOf('mill', files)
    rename(doc, 'press', 'squeeze')
    rename(doc, 'dry', 'dry enough')
    rename(doc, 'mill', 'paper mill')
    const now = folderOfDrawing(doc)
    expect({ moved: now.moved, notWritten: now.notWritten }).toEqual({ moved: [], notWritten: [] })
    expect(now.changed).toEqual([{ path: 'factory.yaml', values: 5 }, { path: 'automations/daily/automation.md', values: 1 }, { path: 'scorers/quality/scorer.md', values: 1 }, { path: 'benchmarks/sheets/suite.yaml', values: 1 }])
    // The ways on among the stages inside "pack" are a scope of their own: "to: press" there keeps every letter, and so does a text that is no name.
    expect(textOf(now.files, 'factory.yaml')).toBe(
      FACTORY.replace('name: mill', 'name: paper mill').replace('to: [press]', 'to: [squeeze]').replace('    press: # the first', '    squeeze: # the first').replace('        dry:\n          when: wet\n      to:', '        dry enough:\n          when: wet\n      to:').replace(/      to: press\n$/, '      to: squeeze\n'),
    )
    expect(textOf(now.files, 'automations/daily/automation.md')).toBe('---\nstage: squeeze\n---\nStart at press.\n')
    expect(textOf(now.files, 'scorers/quality/scorer.md')).toBe('---\nstages:\n  - pack\n  - squeeze\n---\nJudge press.\n')
    expect(textOf(now.files, 'benchmarks/sheets/suite.yaml')).toBe('stage: squeeze\n')
    expect(now.name).toBe('paper mill')
  })

  it('does not write a name that no stage can have: a word that the spec keeps, a name with a slash, a name that is no key; nor a name that another stage has, a stage inside a stage too', () => {
    const not = (name: string) => {
      const doc = drawingOf('mill', files)
      rename(doc, 'press', name)
      const now = folderOfDrawing(doc)
      expect(asOpened(now.files), name).toEqual(asOpened(files))
      return now.notWritten
    }
    for (const name of ['start', 'end', 'foreman', 'a/b', '- a', 'a: b', '', 'two\nlines']) expect(not(name), name).toEqual([{ why: 'nameUnfit', shape: name, was: 'press', holds: 'stage' }])
    for (const name of ['pack', 'Pack', 'fold']) expect(not(name), name).toEqual([{ why: 'nameTaken', shape: name, was: 'press', kind: 'stage' }])
  })

  it('does not write the name of a gate that another gate of its stage has; the name of a gate of another stage is free', () => {
    const doc = drawingOf('mill', [file('factory.yaml', 'name: mill\nblueprint:\n  stages:\n    press:\n      gates:\n        dry: {}\n        flat: {}\n    pack:\n      gates:\n        weighed: {}\n')])
    rename(doc, 'flat', 'Dry')
    rename(doc, 'weighed', 'dry')
    const now = folderOfDrawing(doc)
    expect(now.notWritten).toEqual([{ why: 'nameTaken', shape: 'Dry', was: 'flat', kind: 'gate' }])
    expect(textOf(now.files, 'factory.yaml')).toBe('name: mill\nblueprint:\n  stages:\n    press:\n      gates:\n        dry: {}\n        flat: {}\n    pack:\n      gates:\n        dry: {}\n')
  })

  it('does not write the name of a factory that stands in a form that is not changed, names the file, and says the factory by the name that its files have', () => {
    const doc = drawingOf('mill', [file('factory.yaml', 'name: |-\n  mill\n')])
    rename(doc, 'mill', 'paper mill')
    expect(differing(doc)).toEqual({ ...NOTHING, notWritten: [{ why: 'cannotFollow', shape: 'paper mill', was: 'mill', file: 'factory.yaml' }] })
    expect(folderOfDrawing(doc).name).toBe('mill')
  })
})

describe('a drawing of somebody else', () => {
  const HOSTILE = ['..', 'a/b', 'x:y', '.git', '__proto__', 'constructor', 'con', 'n'.repeat(300), 'ends.', 'ends ', '-rf', '$(reboot)', 'turns\u202ethe line', 'two\nlines', '', 'miller', 'MILLER', 'Box']

  it('writes a name whole or not at all and hands out each kept path once, whatever the shapes are called and whatever their facts are named', () => {
    const written: string[] = []
    for (const word of HOSTILE) {
      const doc = drawingOf('mill', MILL)
      for (const node of Object.values(doc.nodes)) {
        node.label = word
        node.factory = { ...node.factory, facts: { ...node.factory?.facts, [word]: word, os: word, 'workerDefaults.model': word } }
      }
      const now = folderOfDrawing(doc)
      const paths = now.files.map((one) => one.path)
      expect(new Set(paths.map((one) => one.toLowerCase())).size, word).toBe(MILL.length)
      expect(paths.every((one) => isKeptPath(one)), word).toBe(true)
      expect(now.changed.every(({ path }) => paths.includes(path)), word).toBe(true)
      const stage = factoryOf(now.files).blueprint?.stages[0]
      const moves = (from: string): boolean => now.moved.some((one) => one.from === from)
      expect(paths, word).toEqual(['factory.yaml', moves('workers/miller') ? `workers/${word}/worker.md` : 'workers/miller/worker.md', moves('runners/box.yaml') ? `runners/${word}.yaml` : 'runners/box.yaml'])
      expect(stage?.worker, word).toBe(moves('workers/miller') ? word : 'miller')
      const renamed = ['miller', 'box'].filter((name) => name !== word).length
      expect(now.moved.length + now.notWritten.filter((one) => (one.why === 'nameUnfit' || one.why === 'nameTaken') && ['miller', 'box'].includes(one.was)).length, word).toBe(renamed)
      expect(factoryOf(now.files).blueprint?.start[0].to, word).toBe(stage?.name)
      expect([word, 'press']).toContain(stage?.name)
      expect([word, 'mill']).toContain(factoryOf(now.files).name)
      if (now.moved.length === renamed) written.push(word)
    }
    expect(written).toEqual(['__proto__', 'constructor', 'con', 'ends.', '-rf', '$(reboot)', 'miller', 'MILLER', 'Box'])
  })

  describe('at the bounds of a drawing', () => {
    const workers = 399
    const stages = 98
    const files = [
      file('factory.yaml', `name: wide\nblueprint:\n  start:\n    to: s0\n  stages:\n${Array.from({ length: stages }, (_, at) => `    s${at}:\n      worker: w${at}\n      to: end\n`).join('')}`),
      ...Array.from({ length: workers }, (_, at) => file(`workers/w${at}/worker.md`, `---\nmodel: auto\n---\nWork.\n`)),
    ]
    const shapes = drawFactory(factoryOf(files)).ops.flatMap((op) => (op.op === 'addShape' ? [op] : []))
    const nodes = Object.fromEntries(shapes.map((op) => [op.id, { id: op.id, concept: op.concept, label: `renamed ${op.id}`, factory: { facts: { ...op.factory?.facts, model: 'changed' } } }]))
    const doc = { factoryFolder: keepFolder(files), nodes, edges: {} } as unknown as ArchDocument

    beforeEach(() => {
      vi.mocked(readYaml).mockClear()
    })

    it('reads each kept file once, and each changed file twice more with one short probe for each value and one for each new key, whatever moves: 500 shapes renamed, 400 files', () => {
      expect([files.length, shapes.length]).toEqual([400, 500])
      const now = folderOfDrawing(doc)
      expect(now.changed.map(({ values }) => values)).toEqual([1 + 1 + 2 * stages, ...Array.from({ length: workers }, () => 1)])
      expect(textOf(now.files, 'factory.yaml')).toContain('name: renamed configuration-1\nblueprint:\n  start:\n    to: renamed stage-1\n  stages:\n    renamed stage-1:\n      worker: renamed worker-')
      expect(now.moved).toHaveLength(workers)
      expect(now.moved).toContainEqual({ from: 'workers/w7', to: `workers/renamed ${shapes.find((op) => op.label === 'w7')?.id}` })
      expect(textOf(now.files, `workers/renamed ${shapes.find((op) => op.label === 'w7')?.id}/worker.md`)).toBe('---\nmodel: changed\n---\nWork.\n')
      expect(Object.fromEntries([...new Set(now.notWritten.map((one) => one.why))].map((why) => [why, now.notWritten.filter((one) => one.why === why).length]))).toEqual({ noPlace: stages + 3 })
      expect(vi.mocked(readYaml).mock.calls.length).toBeLessThanOrEqual(files.length + 3 * workers + 2 + (1 + 1 + 3 * stages))
    })
  })
})
