import { describe, expect, it } from 'vitest'
import { factoryOf } from '../testing/factoryFolders'
import { acrossFiles } from './acrossFiles'
import type { AcrossFiles, AcrossFinding } from './acrossFiles'
import { factoryTree } from './tree'

/**
 * A name that begins with a dot is passed over by a door: what stands there is not looked at. A worker, a runner
 * or a task of that very name is then not said to be missing, and every other name is judged as always. The
 * folder of every row is a made-up print shop: a typesetter (the foreman), a binder, and a suite of proofs.
 */

const BINDER = 'workers/binder/worker.md'
const PROOFS = 'benchmarks/proofs/suite.yaml'
const PLATES = 'benchmarks/plates/suite.yaml'
const REPRINT = 'benchmarks/proofs/tasks/reprint.yaml'

const factoryFile = (runner: string): string => ['schemaVersion: "0.1"', 'name: print-shop', 'repositories: []', 'workerDefaults:', '  model: auto', `  runner: ${runner}`].join('\n')
const binder = (startedBy: string): string => ['---', 'description: binds the sheets', 'runner: guillotine', 'spawnableBy:', `  - ${startedBy}`, '---', 'Bind.', ''].join('\n')
const suite = (name: string, ...tasks: string[]): string => [`name: ${name}`, 'worker: binder', 'tasks:', ...tasks.map((task) => `  - ${task}`)].join('\n')

/** The shop names a runner, a worker and a task that begin with a dot, a runner that it does not have, and has a task file that its suite does not list. */
const SHOP: Record<string, string> = {
  'factory.yaml': factoryFile('.spare-press'),
  'workers/typesetter/worker.md': '---\nworkerRole: foreman\n---\nSet the type.\n',
  [BINDER]: binder('.night-shift'),
  [PROOFS]: suite('proofs', 'first-proof', '.draft'),
  'benchmarks/proofs/tasks/first-proof.yaml': 'description: the first proof of a page\n',
  [REPRINT]: 'description: a page that is printed again\n',
}

/** Where the three names of the shop stand: the folder of a worker, the file of a runner, the file of a task of the proofs. */
const AT_THEIR_PLACES = ['workers/.night-shift', 'runners/.spare-press.yaml', 'benchmarks/proofs/tasks/.draft.yaml']

const NO_SPARE_PRESS: AcrossFinding = { kind: 'runnerNotThere', file: 'factory.yaml', line: 6, name: '.spare-press' }
const NO_NIGHT_SHIFT: AcrossFinding = { kind: 'workerNotThere', file: BINDER, line: 5, name: '.night-shift' }
const NO_DRAFT: AcrossFinding = { kind: 'taskNotThere', file: PROOFS, line: 5, name: '.draft' }
/** What the shop lacks whatever was passed over. */
const NO_GUILLOTINE: AcrossFinding = { kind: 'runnerNotThere', file: BINDER, line: 3, name: 'guillotine' }
const REPRINT_NOT_LISTED: AcrossFinding = { kind: 'taskNotListed', file: REPRINT, line: null }

/** What the folder with these files lacks, where a door passed these paths over for their dot. */
const lacks = (files: Record<string, string>, passedForADot?: readonly string[]): AcrossFiles =>
  acrossFiles(factoryOf(Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) }))), { notWhole: [], leftOut: [], ...(passedForADot === undefined ? {} : { passedForADot }) })

describe('a worker, a runner and a task whose place was passed over for a dot', () => {
  it('says none of the three to be missing, and everything else of the folder as before, in its order', () => {
    expect(lacks(SHOP, AT_THEIR_PLACES)).toEqual({ found: 2, kept: [NO_GUILLOTINE, REPRINT_NOT_LISTED] })
  })

  it('says all three where nothing stands at their places', () => {
    const all = { found: 5, kept: [NO_SPARE_PRESS, NO_GUILLOTINE, NO_NIGHT_SHIFT, NO_DRAFT, REPRINT_NOT_LISTED] }
    expect(lacks(SHOP)).toEqual(all)
    expect(lacks(SHOP, [])).toEqual(all)
  })

  it('says each of the three where the place of another was passed over, one place at a time', () => {
    const [worker, runner, task] = AT_THEIR_PLACES
    expect(lacks(SHOP, [worker]).kept).toEqual([NO_SPARE_PRESS, NO_GUILLOTINE, NO_DRAFT, REPRINT_NOT_LISTED])
    expect(lacks(SHOP, [runner]).kept).toEqual([NO_GUILLOTINE, NO_NIGHT_SHIFT, NO_DRAFT, REPRINT_NOT_LISTED])
    expect(lacks(SHOP, [task]).kept).toEqual([NO_SPARE_PRESS, NO_GUILLOTINE, NO_NIGHT_SHIFT, REPRINT_NOT_LISTED])
  })

  it('says a task of that name that another suite lists, and a runner of the name that stands under workers', () => {
    const files = { ...SHOP, 'factory.yaml': factoryFile('.night-shift'), [PLATES]: suite('plates', '.draft') }
    expect(lacks(files, AT_THEIR_PLACES).kept).toEqual([{ ...NO_SPARE_PRESS, name: '.night-shift' }, NO_GUILLOTINE, { kind: 'taskNotThere', file: PLATES, line: 4, name: '.draft' }, REPRINT_NOT_LISTED])
  })

  it('is silent for the seventh of seven such names under the tasks of one suite, as a tree keeps them', () => {
    const passed = [...Array.from({ length: 6 }, (_, nth) => `benchmarks/proofs/tasks/.a-sheet-${nth}.yaml`), 'benchmarks/proofs/tasks/.draft.yaml'].map((path) => ({ path, why: 'dot' as const }))
    const tree = factoryTree({ files: [{ path: 'factory.yaml', bytes: 100 }], passed, cut: false })
    if ('refused' in tree) throw new Error(`refused: ${tree.refused}`)
    expect(tree.passedForADot?.at(-1)).toBe('benchmarks/proofs/tasks/.draft.yaml')
    expect(lacks(SHOP, tree.passedForADot).kept).toEqual([NO_SPARE_PRESS, NO_GUILLOTINE, NO_NIGHT_SHIFT, REPRINT_NOT_LISTED])
  })
})

describe('a name with a dot that is not the named thing', () => {
  const ALL_THREE = [NO_SPARE_PRESS, NO_GUILLOTINE, NO_NIGHT_SHIFT, NO_DRAFT, REPRINT_NOT_LISTED]

  it('silences nothing: files that a desktop leaves in every folder stand beside three things that are not there', () => {
    const left = ['.DS_Store', 'workers/.DS_Store', 'workers/.gitkeep', 'runners/.DS_Store', 'runners/.gitkeep', 'benchmarks/.DS_Store', 'benchmarks/proofs/.DS_Store', 'benchmarks/proofs/tasks/.DS_Store', 'benchmarks/proofs/tasks/.gitkeep']
    expect(lacks(SHOP, left)).toEqual({ found: 5, kept: ALL_THREE })
  })

  it('silences nothing where the name stands at another place: a runner with no ending, a task beside the folder of tasks, a name inside a worker, the three names at the top', () => {
    const elsewhere = ['runners/.spare-press', 'runners/.spare-press.yml', 'benchmarks/proofs/.draft.yaml', 'benchmarks/.draft.yaml', 'workers/binder/.night-shift', 'skills/.night-shift', '.night-shift', '.spare-press.yaml', '.draft.yaml']
    expect(lacks(SHOP, elsewhere).kept).toEqual(ALL_THREE)
  })

  it('compares a name as a text: other capitals are another name', () => {
    expect(lacks(SHOP, ['workers/.Night-Shift', 'runners/.SPARE-PRESS.yaml', 'benchmarks/proofs/tasks/.Draft.yaml']).kept).toEqual(ALL_THREE)
  })
})

describe('names that an object answers for by itself', () => {
  const ODD = ['__proto__', 'constructor', 'toString']
  const files = { ...SHOP, ...Object.fromEntries(ODD.map((name) => [`benchmarks/${name}/suite.yaml`, suite(name, '.draft')])) }
  const notThere = (name: string): AcrossFinding => ({ kind: 'taskNotThere', file: `benchmarks/${name}/suite.yaml`, line: 4, name: '.draft' })
  const ofTheOdd = (found: AcrossFiles): AcrossFinding[] => found.kept.filter((one) => one.kind === 'taskNotThere' && one.file !== PROOFS)

  it('says the task of each such suite where nothing stands at its place', () => {
    expect(ofTheOdd(lacks(files, AT_THEIR_PLACES))).toEqual(ODD.map(notThere))
  })

  it.each(ODD)('is silent for the task of the suite %s alone where its place was passed over', (name) => {
    expect(ofTheOdd(lacks(files, [`benchmarks/${name}/tasks/.draft.yaml`]))).toEqual(ODD.filter((other) => other !== name).map(notThere))
  })
})

describe('how much work it takes', () => {
  /** How often the list of what was passed over is asked for anything while a folder that names `named` workers and tasks is judged beside 2,000 such paths. */
  function asked(named: number): number {
    const names = Array.from({ length: named }, (_, nth) => `.sheet-${nth}`)
    const passed = Array.from({ length: 2_000 }, (_, nth) => (nth % 2 === 0 ? `workers/.sheet-${nth}` : `benchmarks/proofs/tasks/.sheet-${nth}.yaml`))
    let reads = 0
    const counting = new Proxy(passed, {
      get(target, asks, receiver) {
        reads += 1
        return Reflect.get(target, asks, receiver)
      },
    })
    const files = { ...SHOP, [BINDER]: ['---', 'description: binds the sheets', 'spawnableBy:', ...names.map((name) => `  - ${name}`), '---', 'Bind.', ''].join('\n'), [PROOFS]: suite('proofs', 'first-proof', 'reprint', ...names) }
    // Of the names 0 to 1,999 a worker stands at each even one and a task at each odd one: half of each kind is said.
    expect(lacks(files, counting).found).toBe(1 + named)
    return reads
  }

  it('walks what was passed over once a folder: 2,000 names beside 2,000 such paths take the work of two', () => {
    expect(asked(2_000)).toBe(asked(2))
  })
})
