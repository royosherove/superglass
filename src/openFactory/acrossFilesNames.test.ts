import { describe, expect, it } from 'vitest'
import { factoryOf } from '../testing/factoryFolders'
import { acrossFiles } from './acrossFiles'
import type { AcrossFiles, NotRead } from './acrossFiles'
import { SPEC_FINDINGS_LIMITS } from './limits'
import type { Factory } from './model'

/**
 * The names that a worker's list spawnableBy, an automation, a scorer and a benchmark say, and the tasks of a
 * suite. Every folder here is made up in its row: an orchard with a grower (the foreman), a picker, a barrow to
 * run in, a press that holds two more levels of stages, and a suite of harvests with two tasks.
 */

const EVERYTHING_READ: NotRead = { notWhole: [], leftOut: [] }

/** factory.yaml of the orchard: `pick` leads to `press`, which holds `crush`, which holds `strain`. A row turns one line of it by its number. */
const FACTORY = [
  'schemaVersion: "0.1"', // 1
  'name: orchard', // 2
  'repositories: []', // 3
  'workerDefaults:', // 4
  '  model: auto', // 5
  '  runner: barrow', // 6
  'blueprint:', // 7
  '  worker: grower', // 8
  '  start:', // 9
  '    to: pick', // 10
  '  stages:', // 11
  '    pick:', // 12
  '      worker: picker', // 13
  '      prompt: Pick the ripe ones.', // 14
  '      to: press', // 15
  '    press:', // 16
  '      worker: grower', // 17
  '      to: end', // 18
  '      start:', // 19
  '        to: crush', // 20
  '      stages:', // 21
  '        crush:', // 22
  '          worker: picker', // 23
  '          to: end', // 24
  '          start:', // 25
  '            to: strain', // 26
  '          stages:', // 27
  '            strain:', // 28
  '              worker: picker', // 29
  '              prompt: Strain the juice.', // 30
  '              to: end', // 31
]

/** suite.yaml of the harvests. A row turns one line of it by its number. */
const SUITE = [
  'name: harvests', // 1
  'stage: strain', // 2
  'tasks:', // 3
  '  - early-apples', // 4
  '  - late-pears', // 5
  'configurations:', // 6
  '  - name: slow', // 7
  '    workers:', // 8
  '      - worker: picker', // 9
]

const PICKER = 'workers/picker/worker.md'
const AT_DAWN = 'automations/at-dawn/automation.md'
const RIPENESS = 'scorers/ripeness/scorer.md'
const HARVESTS = 'benchmarks/harvests/suite.yaml'
const taskFile = (name: string): string => `benchmarks/harvests/tasks/${name}.yaml`

const withLines = (file: readonly string[], lines: Record<number, string>): string => file.map((line, nth) => lines[nth + 1] ?? line).join('\n')
const factoryWith = (lines: Record<number, string>): string => withLines(FACTORY, lines)
const suiteWith = (lines: Record<number, string>): string => withLines(SUITE, lines)

/** The files without those at these paths. */
const without = (files: Record<string, string>, ...paths: string[]): Record<string, string> => Object.fromEntries(Object.entries(files).filter(([path]) => !paths.includes(path)))

/** A worker, an automation and a scorer whose settings hold these lines after their first. */
const picker = (...more: string[]): string => ['---', 'description: picks fruit', ...more, '---', 'Pick.', ''].join('\n')
const atDawn = (...more: string[]): string => ['---', 'triggers: []', ...more, '---', 'Begin.', ''].join('\n')
const ripeness = (...more: string[]): string => ['---', 'name: ripeness', ...more, '---', 'Is it ripe?', ''].join('\n')

/** The orchard with a blueprint: an automation, a scorer and a suite each name the stage three levels down. */
const ORCHARD: Record<string, string> = {
  'factory.yaml': FACTORY.join('\n'),
  'workers/grower/worker.md': '---\nworkerRole: foreman\n---\nTend the orchard.\n',
  [PICKER]: picker(),
  'runners/barrow.yaml': 'description: a barrow\n',
  [AT_DAWN]: atDawn('stage: strain'),
  [RIPENESS]: ripeness('stages: [strain, pick]'),
  [HARVESTS]: SUITE.join('\n'),
  [taskFile('early-apples')]: 'description: a crate of early apples\n',
  [taskFile('late-pears')]: 'description: a crate of late pears\n',
}

/** The same orchard with no blueprint: its files name workers alone, and the picker says who may start it. */
const YARD: Record<string, string> = {
  ...ORCHARD,
  'factory.yaml': FACTORY.slice(0, 6).join('\n'),
  [PICKER]: picker('spawnableBy:', '  - grower'),
  [AT_DAWN]: atDawn('worker: picker'),
  [RIPENESS]: ripeness('workers: [grower, picker]'),
  [HARVESTS]: suiteWith({ 2: 'worker: picker' }),
}

const opened = (files: Record<string, string>): Factory => factoryOf(Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })))

/** What the folder with these files lacks. */
const lacks = (files: Record<string, string>, notRead: NotRead = EVERYTHING_READ): AcrossFiles => acrossFiles(opened(files), notRead)

const kinds = (found: AcrossFiles): string[] => found.kept.map((one) => one.kind)

describe('a folder where every name that is named is there', () => {
  it('finds nothing in the orchard, whose automation, scorer and suite name a stage inside a stage inside a stage', () => {
    expect(lacks(ORCHARD)).toEqual({ found: 0, kept: [] })
  })

  it('finds nothing in the orchard with no blueprint, whose files name workers alone', () => {
    expect(lacks(YARD)).toEqual({ found: 0, kept: [] })
  })

  it.each(['FOREMAN', 'Foreman'])('finds nothing where the worker of the blueprint writes its role as %s', (role) => {
    expect(lacks({ ...ORCHARD, 'workers/grower/worker.md': `---\nworkerRole: ${role}\n---\nTend the orchard.\n` })).toEqual({ found: 0, kept: [] })
  })

  it('finds nothing in a suite with no list and no task file', () => {
    expect(lacks({ ...without(ORCHARD, taskFile('early-apples'), taskFile('late-pears')), [HARVESTS]: SUITE.slice(0, 2).join('\n') })).toEqual({ found: 0, kept: [] })
  })
})

describe('a worker that a file beside factory.yaml names and the folder does not have', () => {
  it('says one of the list spawnableBy, on the line of the name, where factory.yaml has no blueprint', () => {
    expect(lacks({ ...YARD, [PICKER]: picker('spawnableBy:', '  - grower', '  - carter') })).toEqual({ found: 1, kept: [{ kind: 'workerNotThere', file: PICKER, line: 5, name: 'carter' }] })
  })

  it('says the worker of an automation', () => {
    expect(lacks({ ...YARD, [AT_DAWN]: atDawn('worker: carter') })).toEqual({ found: 1, kept: [{ kind: 'workerNotThere', file: AT_DAWN, line: 3, name: 'carter' }] })
  })

  it('says one of the workers of a scorer', () => {
    expect(lacks({ ...YARD, [RIPENESS]: ripeness('workers: [picker, carter]') })).toEqual({ found: 1, kept: [{ kind: 'workerNotThere', file: RIPENESS, line: 3, name: 'carter' }] })
  })

  it('says the worker of a benchmark, and one inside its configurations', () => {
    expect(lacks({ ...YARD, [HARVESTS]: suiteWith({ 2: 'worker: carter', 9: '      - worker: loader' }) })).toEqual({
      found: 2,
      kept: [
        { kind: 'workerNotThere', file: HARVESTS, line: 2, name: 'carter' },
        { kind: 'workerNotThere', file: HARVESTS, line: 9, name: 'loader' },
      ],
    })
  })

  it('says a name that is missing at two places twice', () => {
    expect(lacks({ ...YARD, [AT_DAWN]: atDawn('worker: carter'), [RIPENESS]: ripeness('workers: [carter]') }).kept.map(({ file, line }) => [file, line])).toEqual([
      [AT_DAWN, 3],
      [RIPENESS, 3],
    ])
  })
})

describe('the key spawnableBy where factory.yaml has a blueprint', () => {
  it('is said once for the file, on the line of the key, and the names under it are not judged', () => {
    expect(lacks({ ...ORCHARD, [PICKER]: picker('model: auto', 'spawnableBy:', '  - carter', '  - loader') })).toEqual({ found: 1, kept: [{ kind: 'spawnableByWithBlueprint', file: PICKER, line: 4 }] })
  })

  it.each(['spawnableBy: []', 'spawnableBy: grower', 'spawnableBy:'])('is said whatever the key holds: %s', (line) => {
    expect(lacks({ ...ORCHARD, [PICKER]: picker(line) }).kept).toEqual([{ kind: 'spawnableByWithBlueprint', file: PICKER, line: 3 }])
  })
})

describe('the worker of the blueprint', () => {
  it('is said where it is a worker of the folder and not the foreman', () => {
    expect(lacks({ ...ORCHARD, 'factory.yaml': factoryWith({ 8: '  worker: picker' }) })).toEqual({ found: 1, kept: [{ kind: 'blueprintWorkerNotForeman', file: 'factory.yaml', line: 8, name: 'picker' }] })
  })

  it('is said once, as a worker that is not there, where the folder does not have it', () => {
    expect(lacks({ ...ORCHARD, 'factory.yaml': factoryWith({ 8: '  worker: carter' }) }).kept).toEqual([{ kind: 'workerNotThere', file: 'factory.yaml', line: 8, name: 'carter' }])
  })
})

describe('a stage that a file beside factory.yaml names', () => {
  const NAMES_NO_STAGE = { [AT_DAWN]: atDawn('stage: cellar'), [RIPENESS]: ripeness('stages: [strain, cellar]'), [HARVESTS]: suiteWith({ 2: 'stage: cellar' }) }

  it('is said once for an automation, a scorer and a benchmark where the blueprint has it at no depth', () => {
    expect(lacks({ ...ORCHARD, ...NAMES_NO_STAGE })).toEqual({
      found: 3,
      kept: [
        { kind: 'stageNotThere', file: AT_DAWN, line: 3, name: 'cellar' },
        { kind: 'stageNotThere', file: RIPENESS, line: 3, name: 'cellar' },
        { kind: 'stageNotThere', file: HARVESTS, line: 2, name: 'cellar' },
      ],
    })
  })

  it('is said, though the name is a stage elsewhere, where factory.yaml has no blueprint', () => {
    expect(lacks({ ...YARD, [AT_DAWN]: atDawn('stage: strain'), [HARVESTS]: suiteWith({ 2: 'stage: pick' }) }).kept).toEqual([
      { kind: 'stageWithNoBlueprint', file: AT_DAWN, line: 3, name: 'strain' },
      { kind: 'stageWithNoBlueprint', file: HARVESTS, line: 2, name: 'pick' },
    ])
  })

  it.each(['blueprint: later', 'blueprint: [pick, press]'])('is said as with no blueprint where factory.yaml has %s', (line) => {
    expect(kinds(lacks({ ...YARD, 'factory.yaml': [...FACTORY.slice(0, 6), line].join('\n'), [AT_DAWN]: atDawn('stage: pick') }))).toEqual(['stageWithNoBlueprint'])
  })
})

describe('the tasks of a suite', () => {
  it('says a task of the list that has no file, on the line of its name', () => {
    expect(lacks({ ...without(ORCHARD, taskFile('late-pears')), [HARVESTS]: suiteWith({ 5: '  - windfalls' }) })).toEqual({ found: 1, kept: [{ kind: 'taskNotThere', file: HARVESTS, line: 5, name: 'windfalls' }] })
  })

  it('says a task file that the list does not name, at its own file', () => {
    expect(lacks({ ...ORCHARD, [taskFile('spare')]: 'description: one more crate\n' })).toEqual({ found: 1, kept: [{ kind: 'taskNotListed', file: taskFile('spare'), line: null }] })
  })

  it('says each task file of a suite that has no list', () => {
    expect(lacks({ ...ORCHARD, [HARVESTS]: SUITE.slice(0, 2).join('\n') }).kept).toEqual([
      { kind: 'taskNotListed', file: taskFile('early-apples'), line: null },
      { kind: 'taskNotListed', file: taskFile('late-pears'), line: null },
    ])
  })

  it('says a task that the list names three times at the second and at the third line, and not as one with no file', () => {
    expect(lacks({ ...ORCHARD, [HARVESTS]: [...SUITE.slice(0, 5), '  - early-apples', '  - early-apples', ...SUITE.slice(5)].join('\n') })).toEqual({
      found: 2,
      kept: [
        { kind: 'taskListedTwice', file: HARVESTS, line: 6, name: 'early-apples' },
        { kind: 'taskListedTwice', file: HARVESTS, line: 7, name: 'early-apples' },
      ],
    })
  })

  it('says nothing of a task file whose suite has no file', () => {
    expect(lacks(without(ORCHARD, HARVESTS))).toEqual({ found: 0, kept: [] })
  })
})

describe('a thing that was not read is never said to be missing', () => {
  /** A worker that four files name and a task that the list names, none of them in the folder; and a stage, a key and a task file that are judged whatever was read. */
  const NAMES_MANY = {
    ...YARD,
    [PICKER]: picker('spawnableBy:', '  - carter'),
    [AT_DAWN]: atDawn('worker: carter'),
    [RIPENESS]: ripeness('workers: [carter]'),
    [HARVESTS]: suiteWith({ 2: 'worker: carter', 5: '  - windfalls' }),
    'automations/at-dusk/automation.md': atDawn('stage: cellar'),
  }
  const ALL = ['workerNotThere', 'workerNotThere', 'stageWithNoBlueprint', 'workerNotThere', 'workerNotThere', 'taskNotThere', 'taskNotListed']
  const NO_WORKER = ['stageWithNoBlueprint', 'taskNotThere', 'taskNotListed']
  const NO_TASK = ALL.filter((kind) => kind !== 'taskNotThere')

  it('says all of them where everything was read', () => {
    expect(kinds(lacks(NAMES_MANY))).toEqual(ALL)
  })

  it('says no worker to be missing where not every worker was read or one was left out, and goes on saying the rest', () => {
    expect(kinds(lacks(NAMES_MANY, { notWhole: ['workers'], leftOut: [] }))).toEqual(NO_WORKER)
    expect(kinds(lacks(NAMES_MANY, { notWhole: [], leftOut: ['workers/carter/worker.md'] }))).toEqual(NO_WORKER)
  })

  it('says no task to be missing where not every file of benchmarks was read or a task file of that suite was left out, and goes on saying the rest', () => {
    expect(kinds(lacks(NAMES_MANY, { notWhole: ['benchmarks'], leftOut: [] }))).toEqual(NO_TASK)
    expect(kinds(lacks(NAMES_MANY, { notWhole: [], leftOut: [taskFile('windfalls')] }))).toEqual(NO_TASK)
  })

  it('goes on saying a missing task where the task file that was left out is of another suite, or what was not read is of another kind', () => {
    expect(kinds(lacks(NAMES_MANY, { notWhole: ['scorers', 'skills'], leftOut: ['benchmarks/prunings/tasks/windfalls.yaml', 'webhooks/gate.yaml'] }))).toEqual(ALL)
  })

  it('says nothing of the tasks of a suite that was not read', () => {
    expect(kinds(lacks(without(NAMES_MANY, HARVESTS), { notWhole: ['benchmarks'], leftOut: [] }))).toEqual(['workerNotThere', 'workerNotThere', 'stageWithNoBlueprint', 'workerNotThere'])
  })
})

describe('names that an object answers for by itself, beside factory.yaml', () => {
  const NAMES = ['__proto__', 'constructor', 'toString']

  it.each(NAMES)('says %s as a worker of spawnableBy, as the stage of an automation and as a task that are not there', (name) => {
    expect(lacks({ ...without(YARD, taskFile('late-pears')), [PICKER]: picker('spawnableBy:', `  - ${name}`), [HARVESTS]: suiteWith({ 2: 'worker: picker', 5: `  - ${name}` }) }).kept).toEqual([
      { kind: 'workerNotThere', file: PICKER, line: 4, name },
      { kind: 'taskNotThere', file: HARVESTS, line: 5, name },
    ])
    expect(lacks({ ...ORCHARD, [AT_DAWN]: atDawn(`stage: ${name}`) }).kept).toEqual([{ kind: 'stageNotThere', file: AT_DAWN, line: 3, name }])
  })

  it.each(NAMES)('finds nothing where %s is a worker, a stage and a task of the folder', (name) => {
    const worker = { [`workers/${name}/worker.md`]: '---\ndescription: one more\n---\nWork.\n' }
    const task = { [HARVESTS]: suiteWith({ 2: 'worker: picker', 5: `  - ${name}` }), [taskFile(name)]: 'description: one more crate\n' }
    expect(lacks({ ...without(YARD, taskFile('late-pears')), ...worker, ...task, [PICKER]: picker('spawnableBy:', `  - ${name}`) })).toEqual({ found: 0, kept: [] })
    expect(lacks({ ...ORCHARD, 'factory.yaml': factoryWith({ 28: `            ${name}:`, 26: `            to: ${name}` }), [AT_DAWN]: atDawn(`stage: ${name}`), [RIPENESS]: ripeness('stages: [pick]'), [HARVESTS]: suiteWith({ 2: `stage: ${name}` }) })).toEqual({ found: 0, kept: [] })
  })
})

describe('how much is kept and how much work it takes', () => {
  const listOf = (count: number): string[] => Array.from({ length: count }, (_, nth) => `  - crate-${nth}`)

  it('counts 1,500 tasks with no file and keeps the first 1,000, in the order of their lines', () => {
    const suite = [...SUITE.slice(0, 5), ...listOf(1_500), ...SUITE.slice(5)].join('\n')
    const { found, kept } = lacks({ ...ORCHARD, [HARVESTS]: suite })
    expect([found, kept.length, kept[0], kept[SPEC_FINDINGS_LIMITS.kept - 1]]).toEqual([1_500, SPEC_FINDINGS_LIMITS.kept, { kind: 'taskNotThere', file: HARVESTS, line: 6, name: 'crate-0' }, { kind: 'taskNotThere', file: HARVESTS, line: 1_005, name: 'crate-999' }])
  })

  /** How often the workers, the stages of the blueprint and the task files of the suite are asked for while a folder that names `count` of each is judged. */
  function asked(count: number): number {
    const names = listOf(count)
    const factory = opened({ ...ORCHARD, [AT_DAWN]: atDawn('worker:', ...names), [RIPENESS]: ripeness('stages:', ...names), [HARVESTS]: [...SUITE.slice(0, 5), ...names, ...SUITE.slice(5)].join('\n') })
    let reads = 0
    const counting = <T extends object>(held: T, key: keyof T): T =>
      new Proxy(held, {
        get(target, asks, receiver) {
          if (asks === key) reads += 1
          return Reflect.get(target, asks, receiver)
        },
      })
    if (factory.blueprint === undefined) throw new Error('the orchard has a blueprint')
    const found = acrossFiles(counting({ ...factory, blueprint: counting(factory.blueprint, 'stages'), benchmarks: factory.benchmarks.map((suite) => counting(suite, 'tasks')) }, 'workers'), EVERYTHING_READ)
    expect(found.found).toBe(count * 3)
    return reads
  }

  it('makes the set of the workers, of the stages and of the task files once a folder: 2,000 names take the work of two', () => {
    expect(asked(2_000)).toBe(asked(2))
  })
})

describe('the order of what is said', () => {
  it('says what a folder that breaks every rule beside a blueprint once lacks in the order of the files and of their lines, a thing of a whole file first', () => {
    const files = {
      ...ORCHARD,
      'factory.yaml': factoryWith({ 8: '  worker: picker', 13: '      worker: carter', 15: '      to: [press, cellar]', 18: '      to: pick' }),
      [PICKER]: picker('spawnableBy: []', 'runner: cart'),
      [AT_DAWN]: atDawn('stage: cellar'),
      [RIPENESS]: '---\nname: ripeness\nworkers: [carter]\n---\n',
      [HARVESTS]: [...SUITE.slice(0, 4), '  - windfalls', '  - early-apples', ...SUITE.slice(5)].join('\n'),
    }
    const expected = {
      found: 12,
      kept: [
        { kind: 'endNotReached', file: 'factory.yaml', line: 7 },
        { kind: 'blueprintWorkerNotForeman', file: 'factory.yaml', line: 8, name: 'picker' },
        { kind: 'workerNotThere', file: 'factory.yaml', line: 13, name: 'carter' },
        { kind: 'wayOnToNoStage', file: 'factory.yaml', line: 15, name: 'cellar' },
        { kind: 'spawnableByWithBlueprint', file: PICKER, line: 3 },
        { kind: 'runnerNotThere', file: PICKER, line: 4, name: 'cart' },
        { kind: 'stageNotThere', file: AT_DAWN, line: 3, name: 'cellar' },
        { kind: 'noRubric', file: RIPENESS, line: null },
        { kind: 'workerNotThere', file: RIPENESS, line: 3, name: 'carter' },
        { kind: 'taskNotThere', file: HARVESTS, line: 5, name: 'windfalls' },
        { kind: 'taskListedTwice', file: HARVESTS, line: 6, name: 'early-apples' },
        { kind: 'taskNotListed', file: taskFile('late-pears'), line: null },
      ],
    }
    expect(lacks(files)).toEqual(expected)
    expect(lacks(Object.fromEntries(Object.entries(files).reverse()))).toEqual(expected)
  })
})
