import { describe, expect, it } from 'vitest'
import { factoryOf, fixtureFiles, READABLE } from '../testing/factoryFolders'
import { acrossFiles, endReached } from './acrossFiles'
import type { AcrossFiles, NotRead } from './acrossFiles'
import { SPEC_FINDINGS_LIMITS } from './limits'
import type { Scope, Stage } from './model'

/**
 * What a factory folder lacks across its files. Every folder here is made up in its row: a kiln with a warden
 * (the foreman), a potter, a shed to run in and a scorer of the gloss.
 */

const EVERYTHING_READ: NotRead = { notWhole: [], leftOut: [] }

/** factory.yaml of the kiln: `shape` leads to `fire` and `fire` to the end. A row turns one line of it by its number. */
const FACTORY = [
  'schemaVersion: "0.1"', // 1
  'name: kiln', // 2
  'repositories: []', // 3
  'workerDefaults:', // 4
  '  model: auto', // 5
  '  runner: shed', // 6
  'blueprint:', // 7
  '  worker: warden', // 8
  '  start:', // 9
  '    to: shape', // 10
  '  stages:', // 11
  '    shape:', // 12
  '      worker: potter', // 13
  '      prompt: Shape it.', // 14
  '      to: fire', // 15
  '    fire:', // 16
  '      worker: warden', // 17
  '      prompt: Fire it.', // 18
  '      to: end', // 19
]

const KILN: Record<string, string> = {
  'factory.yaml': FACTORY.join('\n'),
  'workers/warden/worker.md': '---\nworkerRole: foreman\n---\nKeep the kiln.\n',
  'workers/potter/worker.md': '---\ndescription: shapes clay\nmodel: auto\nrunner: shed\n---\nShape the clay.\n',
  'runners/shed.yaml': 'description: a shed\n',
  'scorers/gloss/scorer.md': '---\nname: gloss\nrunner: shed\n---\nIs it glossy?\n',
}

/** factory.yaml with some of its lines written anew, each by its number. */
const factoryWith = (lines: Record<number, string>): string => FACTORY.map((line, nth) => lines[nth + 1] ?? line).join('\n')

/** What the folder with these files lacks. */
const lacks = (files: Record<string, string>, notRead: NotRead = EVERYTHING_READ): AcrossFiles =>
  acrossFiles(factoryOf(Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) }))), notRead)

/** A blueprint's stages in a ring, each leading to the next and the last to the first; `reads` counts how often the transitions of a stage are asked for. */
function ring(count: number, reads: { count: number }): Scope {
  const stages = Array.from({ length: count }, (_, nth): Stage => {
    const to = [{ to: `stage-${(nth + 1) % count}`, line: nth + 2 }]
    return {
      name: `stage-${nth}`,
      line: nth + 2,
      gates: [],
      get to() {
        reads.count += 1
        return to
      },
    }
  })
  return { start: [{ to: 'stage-0', line: 1 }], stages }
}

describe('what a factory folder lacks across its files', () => {
  it('finds nothing in a folder where every name that is named is there, the start reaches the end and the scorer has a rubric', () => {
    expect(lacks(KILN)).toEqual({ found: 0, kept: [] })
  })

  it('says a worker that a stage names and the folder does not have, on the line of the name', () => {
    expect(lacks({ ...KILN, 'factory.yaml': factoryWith({ 13: '      worker: thrower' }) })).toEqual({ found: 1, kept: [{ kind: 'workerNotThere', file: 'factory.yaml', line: 13, name: 'thrower' }] })
  })

  it('says the worker of the blueprint that the folder does not have', () => {
    expect(lacks({ ...KILN, 'factory.yaml': factoryWith({ 8: '  worker: keeper' }) }).kept).toEqual([{ kind: 'workerNotThere', file: 'factory.yaml', line: 8, name: 'keeper' }])
  })

  it('says a transition of a stage to a name that is no stage beside it and not the end', () => {
    expect(lacks({ ...KILN, 'factory.yaml': factoryWith({ 15: '      to: [fire, yard]' }) })).toEqual({ found: 1, kept: [{ kind: 'wayOnToNoStage', file: 'factory.yaml', line: 15, name: 'yard' }] })
  })

  it('says a transition of the start to a name that is no stage', () => {
    expect(lacks({ ...KILN, 'factory.yaml': factoryWith({ 10: '    to: [shape, yard]' }) }).kept).toEqual([{ kind: 'wayOnToNoStage', file: 'factory.yaml', line: 10, name: 'yard' }])
  })

  it('says an end that the start cannot reach once, on the line of the blueprint', () => {
    expect(lacks({ ...KILN, 'factory.yaml': factoryWith({ 19: '      to: shape' }) })).toEqual({ found: 1, kept: [{ kind: 'endNotReached', file: 'factory.yaml', line: 7 }] })
  })

  it('says a runner that a worker names on its line 4 and the folder does not have, with line 4', () => {
    expect(lacks({ ...KILN, 'workers/potter/worker.md': '---\ndescription: shapes clay\nmodel: auto\nrunner: barn\n---\nShape the clay.\n' })).toEqual({ found: 1, kept: [{ kind: 'runnerNotThere', file: 'workers/potter/worker.md', line: 4, name: 'barn' }] })
  })

  it('says a runner that factory.yaml, an automation, a scorer and a benchmark name and the folder does not have, each at its place', () => {
    const files = {
      ...KILN,
      'factory.yaml': factoryWith({ 6: '  runner: barn' }),
      'automations/each-night/automation.md': '---\ntriggers: []\nrunner: barn\n---\nSweep.\n',
      'scorers/gloss/scorer.md': '---\nname: gloss\nrunner: barn\n---\nIs it glossy?\n',
      'benchmarks/glazes/suite.yaml': 'name: glazes\ncorrectnessScorer:\n  runner: barn\n',
    }
    expect(lacks(files).kept.map(({ kind, file, line }) => [kind, file, line])).toEqual([
      ['runnerNotThere', 'factory.yaml', 6],
      ['runnerNotThere', 'automations/each-night/automation.md', 3],
      ['runnerNotThere', 'scorers/gloss/scorer.md', 3],
      ['runnerNotThere', 'benchmarks/glazes/suite.yaml', 3],
    ])
  })

  it.each([
    ['empty', ''],
    ['blanks alone', ' \n\t\n  \n'],
  ])('says a scorer whose text after its settings is %s, with no line', (_, body) => {
    expect(lacks({ ...KILN, 'scorers/gloss/scorer.md': `---\nname: gloss\nrunner: shed\n---\n${body}` })).toEqual({ found: 1, kept: [{ kind: 'noRubric', file: 'scorers/gloss/scorer.md', line: null }] })
  })

  it('says all five of a folder that breaks each rule once, in the order of the files and of their lines', () => {
    const files = {
      ...KILN,
      'factory.yaml': factoryWith({ 13: '      worker: thrower', 15: '      to: [fire, yard]', 19: '      to: shape' }),
      'workers/potter/worker.md': '---\ndescription: shapes clay\nmodel: auto\nrunner: barn\n---\nShape the clay.\n',
      'scorers/gloss/scorer.md': '---\nname: gloss\nrunner: shed\n---\n',
    }
    expect(lacks(files)).toEqual({
      found: 5,
      kept: [
        { kind: 'endNotReached', file: 'factory.yaml', line: 7 },
        { kind: 'workerNotThere', file: 'factory.yaml', line: 13, name: 'thrower' },
        { kind: 'wayOnToNoStage', file: 'factory.yaml', line: 15, name: 'yard' },
        { kind: 'runnerNotThere', file: 'workers/potter/worker.md', line: 4, name: 'barn' },
        { kind: 'noRubric', file: 'scorers/gloss/scorer.md', line: null },
      ],
    })
  })
})

describe('a thing that was not read is never said to be missing', () => {
  const NAMES_BOTH = { ...KILN, 'factory.yaml': factoryWith({ 6: '  runner: barn', 13: '      worker: thrower' }) }

  it('says both where everything was read', () => {
    expect(lacks(NAMES_BOTH).kept.map((one) => one.kind)).toEqual(['runnerNotThere', 'workerNotThere'])
  })

  it('says no worker to be missing where not every worker was read, and no runner where not every runner was', () => {
    expect(lacks(NAMES_BOTH, { notWhole: ['workers'], leftOut: [] }).kept.map((one) => one.kind)).toEqual(['runnerNotThere'])
    expect(lacks(NAMES_BOTH, { notWhole: ['runners'], leftOut: [] }).kept.map((one) => one.kind)).toEqual(['workerNotThere'])
  })

  it('says no runner to be missing where the person left a runner out, and no worker where they left a worker out', () => {
    expect(lacks(NAMES_BOTH, { notWhole: [], leftOut: ['runners/barn.yaml'] }).kept.map((one) => one.kind)).toEqual(['workerNotThere'])
    expect(lacks(NAMES_BOTH, { notWhole: [], leftOut: ['workers/thrower/worker.md'] }).kept.map((one) => one.kind)).toEqual(['runnerNotThere'])
  })

  it('goes on saying both where what was left out or not read whole is of another kind: a skill of a worker, a webhook, the scorers', () => {
    expect(lacks(NAMES_BOTH, { notWhole: ['scorers', 'skills'], leftOut: ['workers/potter/skills/wedge/SKILL.md', 'webhooks/door.yaml'] }).found).toBe(2)
  })
})

describe('the walk from the start', () => {
  it('visits each stage of a ring of 2,000 once and finds no end', () => {
    const reads = { count: 0 }
    expect(endReached(ring(2_000, reads))).toBe(false)
    expect(reads.count).toBe(2_000)
  })

  it('says a ring of 2,000 stages with no way to the end in one line', () => {
    const stages = Array.from({ length: 2_000 }, (_, nth) => `    stage-${nth}:\n      worker: warden\n      prompt: Go on.\n      to: stage-${(nth + 1) % 2_000}`)
    const factory = [...FACTORY.slice(0, 9), '    to: stage-0', '  stages:', ...stages].join('\n')
    expect(lacks({ ...KILN, 'factory.yaml': factory })).toEqual({ found: 1, kept: [{ kind: 'endNotReached', file: 'factory.yaml', line: 7 }] })
  })

  it('finds no end where the one stage leads to itself, and finds it where the stage also leads on', () => {
    const itself = (to: string): Scope => ({ start: [{ to: 'shape', line: 1 }], stages: [{ name: 'shape', line: 2, gates: [], to: [{ to: 'shape', line: 3 }, ...(to === '' ? [] : [{ to, line: 4 }])] }] })
    expect([endReached(itself('')), endReached(itself('end'))]).toEqual([false, true])
  })

  it('finds no end in a blueprint with no start, and none where the start leads to no stage', () => {
    expect(endReached({ start: [], stages: [{ name: 'shape', line: 2, gates: [], to: [{ to: 'end', line: 3 }] }] })).toBe(false)
    expect(endReached({ start: [{ to: 'yard', line: 1 }], stages: [{ name: 'shape', line: 2, gates: [], to: [{ to: 'end', line: 3 }] }] })).toBe(false)
  })
})

describe('stages inside a stage inside a stage', () => {
  /** `fire` holds `stack` and `stack` holds `seal`: three scopes. `line` writes where `seal` leads. */
  const nested = (sealTo: string): string =>
    [
      ...FACTORY.slice(0, 16), // to "fire:" on line 16
      '      worker: warden', // 17
      '      to: end', // 18
      '      start:', // 19
      '        to: stack', // 20
      '      stages:', // 21
      '        stack:', // 22
      '          worker: potter', // 23
      '          to: end', // 24
      '          start:', // 25
      '            to: seal', // 26
      '          stages:', // 27
      '            seal:', // 28
      '              worker: potter', // 29
      '              prompt: Seal it.', // 30
      `              to: ${sealTo}`, // 31
    ].join('\n')

  it('finds nothing where each of the three reaches its own end', () => {
    expect(lacks({ ...KILN, 'factory.yaml': nested('end') }).found).toBe(0)
  })

  it('judges each alone: the name of a stage two levels up is no stage of the innermost, whose end is then not reached', () => {
    expect(lacks({ ...KILN, 'factory.yaml': nested('shape') }).kept).toEqual([
      { kind: 'endNotReached', file: 'factory.yaml', line: 22, stage: 'stack' },
      { kind: 'wayOnToNoStage', file: 'factory.yaml', line: 31, name: 'shape' },
    ])
  })
})

describe('names that an object answers for by itself', () => {
  const NAMES = ['__proto__', 'constructor', 'toString']

  it.each(NAMES)('says %s as a worker, a runner and a stage that are named and not there', (name) => {
    const files = { ...KILN, 'factory.yaml': factoryWith({ 6: `  runner: ${name}`, 13: `      worker: ${name}`, 15: `      to: [fire, ${name}]` }) }
    expect(lacks(files).kept).toEqual([
      { kind: 'runnerNotThere', file: 'factory.yaml', line: 6, name },
      { kind: 'workerNotThere', file: 'factory.yaml', line: 13, name },
      { kind: 'wayOnToNoStage', file: 'factory.yaml', line: 15, name },
    ])
  })

  it.each(NAMES)('finds nothing where %s is a worker, a runner and a stage of the folder', (name) => {
    const files = {
      ...KILN,
      'factory.yaml': [...factoryWith({ 6: `  runner: ${name}`, 13: `      worker: ${name}`, 15: `      to: ${name}` }).split('\n'), `    ${name}:`, '      worker: warden', '      prompt: Go on.', '      to: fire'].join('\n'),
      [`workers/${name}/worker.md`]: '---\ndescription: one more\n---\nWork.\n',
      [`runners/${name}.yaml`]: 'description: one more\n',
    }
    expect(lacks(files)).toEqual({ found: 0, kept: [] })
  })
})

describe('how much is kept', () => {
  it('counts 1,500 transitions to no stage in one file and keeps the first 1,000, in the order of their lines', () => {
    const ways = Array.from({ length: 1_500 }, (_, nth) => `        - yard-${nth}`)
    const factory = [...FACTORY.slice(0, 14), '      to:', '        - fire', ...ways, ...FACTORY.slice(15)].join('\n')
    const { found, kept } = lacks({ ...KILN, 'factory.yaml': factory })
    expect([found, kept.length, kept[0], kept[SPEC_FINDINGS_LIMITS.kept - 1]]).toEqual([1_500, SPEC_FINDINGS_LIMITS.kept, { kind: 'wayOnToNoStage', file: 'factory.yaml', line: 17, name: 'yard-0' }, { kind: 'wayOnToNoStage', file: 'factory.yaml', line: 1_016, name: 'yard-999' }])
  })
})

describe('the made-up folders that stand', () => {
  it('pins what each lacks: a task file under a suite with no list in two of them, and nothing in the others', () => {
    expect(READABLE.map((name) => [name, acrossFiles(factoryOf(fixtureFiles(name)), EVERYTHING_READ).kept.map(({ kind, file }) => `${kind} ${file}`)])).toEqual([
      ['tiny', []],
      ['ticket-line', []],
      ['page-line', []],
      ['odd', ['taskNotListed benchmarks/sheets/tasks/a4.yaml']],
      ['as-the-examples', []],
      ['busy', ['taskNotListed benchmarks/rush-jobs/tasks/flyers.yaml']],
    ])
  })
})
