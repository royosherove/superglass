import { describe, expect, it } from 'vitest'
import { NAMES_WRITTEN } from './mark'
import { scaffoldSays } from './tree'
import type { Scaffold } from './types'

const file = (path: string, toWrite = 0) => ({ path, text: '', toWrite })

const scaffold = (over: Partial<Scaffold>): Scaffold => ({ name: 'A', files: [file('README.md')], names: NAMES_WRITTEN, shapes: 1, toWrite: 1, homes: [], leftOut: 0, whole: { accounts: 0, files: 0 }, notMeantToRun: false, ...over })

describe('what every door says of a starter', () => {
  it('says one file, one shape and one place in the singular', () => {
    expect(scaffoldSays(scaffold({}))[0]).toBe('1 file, made from 1 shape that works. 1 place is left for a person to write.')
  })

  it('groups the thousands of a large starter', () => {
    const files = Array.from({ length: 1200 }, (_, index) => file(`steps/${index}.md`, 2))
    expect(scaffoldSays(scaffold({ files, shapes: 1199, toWrite: 2400 }))[0]).toBe('1,200 files, made from 1,199 shapes that work. 2,400 places are left for a person to write.')
  })

  it('draws the tree of paths after an empty line: a folder once, its files under it, each with its count where it has places', () => {
    const files = [file('README.md'), file('agents/a/README.md', 6), file('agents/a/instructions.md', 1), file('people.md', 3), file('agents/b/README.md'), file('.superglass-starter.json')]
    expect(scaffoldSays(scaffold({ files, toWrite: 10 })).slice(1)).toEqual(['', 'README.md', 'people.md  (3 places)', '.superglass-starter.json', 'agents/', '  a/', '    README.md  (6 places)', '    instructions.md  (1 place)', '  b/', '    README.md'])
  })

  it('says each thing that holds in a line of its own, before the tree', () => {
    const says = scaffoldSays(scaffold({ shapes: 0, toWrite: 0, notMeantToRun: true, leftOut: 1, whole: { accounts: 2, files: 0 } }))
    expect(says.slice(1, 6)).toEqual([
      'No shape of this drawing does work, so there is no place to make.',
      'Nothing in this drawing says how work runs, so no figure of a run is written here. It says so once it holds a shape that takes part in work, such as an agent, a workflow or a step of a flow, or a number of a run set on a shape.',
      '1 diagram that no working shape opens is not in it.',
      'docs/drawing.superglass.json is the drawing whole: it holds 2 account numbers as pasted.',
      '',
    ])
  })
})
