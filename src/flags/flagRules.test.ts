import { describe, expect, it } from 'vitest'
import { withManyHomeLoops } from '../model/testing/homeLoops'
import { itByTheClock, quickestOf } from '../testing/time'
import { afterUndo, flagKey, loopEnds, MOST_RUNS, noted, saying, standsOnStage, withoutFlags, withoutGone } from './flagRules'
import type { Run } from './flagRules'
import { after, idOf, ticketLine } from './testing'
import { whatChanged } from './whatChanged'

const base = ticketLine()
const RENAME = [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }]
const names = (runs: readonly Run[]): string[][] => runs.map((run) => run.flags.map((flag) => `${flag.changed.how} ${flag.changed.name}`))

describe('the rules of the flags', () => {
  it('begins a run at the first change and goes on with it while each change starts from the drawing the last one ended on', () => {
    const one = after(base, RENAME)
    const two = after(one, [{ op: 'addShape', kind: 'box', label: 'Deploy' }])
    const runs = noted(noted([], base, one, 'mcp'), one, two, 'mcp')
    expect(names(runs)).toEqual([['changed Senior reviewer', 'added Deploy']])
    expect(runs[0].after).toBe(two)
  })

  it('begins another run when the change starts from another drawing: the person sent something between', () => {
    const one = after(base, RENAME)
    const mine = after(one, [{ op: 'updateShape', shape: 'Ticket', label: 'Issue' }])
    const two = after(mine, [{ op: 'addShape', kind: 'box', label: 'Deploy' }])
    const runs = noted(noted([], base, one, 'mcp'), mine, two, 'mcp')
    expect(names(runs)).toEqual([['changed Senior reviewer'], ['added Deploy']])
    expect(runs.map((run) => run.after)).toEqual([one, two])
  })

  it('keeps one flag on an item that is changed again, wherever its run: added stays added, two changes say both', () => {
    const one = after(base, [...RENAME, { op: 'addShape', kind: 'box', label: 'Deploy' }])
    const two = after(one, [{ op: 'updateShape', shape: 'Senior reviewer', position: { x: 900, z: 900 } }, { op: 'updateShape', shape: 'Deploy', label: 'Ship' }])
    const flags = noted(noted([], base, one, 'mcp'), one, two, 'cli')[0].flags
    expect(flags.map((flag) => [flag.changed.how, flag.changed.name, flag.changed.which, flag.by])).toEqual([
      ['changed', 'Senior reviewer', ['renamed', 'moved'], 'cli'],
      ['added', 'Ship', [], 'cli'],
    ])
  })

  it('moves a flag to the run of its item’s newest change: one flag, as others last left the item', () => {
    const one = after(base, RENAME)
    const mine = after(one, [{ op: 'updateShape', shape: 'Ticket', label: 'Issue' }])
    const two = after(mine, [{ op: 'updateShape', shape: 'Senior reviewer', style: { fill: '#112233' } }])
    const runs = noted(noted([], base, one, 'mcp'), mine, two, 'mcp')
    expect(runs).toHaveLength(1)
    expect(runs[0].after).toBe(two)
    expect(runs[0].flags.map((flag) => flag.changed.which)).toEqual([['renamed', 'restyled']])
  })

  it('flags nothing for a change of nothing a flag stands for, and goes on with the run from where it ended', () => {
    const runs = noted([], base, after(base, RENAME), 'mcp')
    const same = after(runs[0].after, [])
    const next = noted(runs, runs[0].after, same, 'mcp')
    expect(names(next)).toEqual(names(runs))
    expect(next[0].after).toBe(same)
    expect(noted(runs, base, after(base, []), 'mcp')).toBe(runs)
  })

  it('takes a flag by its key and drops the run, with the drawing it kept, when its last flag goes', () => {
    const runs = noted([], base, after(base, [...RENAME, { op: 'addShape', kind: 'box', label: 'Deploy' }]), 'mcp')
    const left = withoutFlags(runs, new Set([runs[0].flags[0].key]))
    expect(names(left)).toEqual([['added Deploy']])
    expect(withoutFlags(left, new Set([left[0].flags[0].key]))).toEqual([])
    expect(withoutFlags(runs, new Set(['shape::nothing']))).toBe(runs)
  })

  it('takes the flags of an undone run off, by value: the drawing an Undo hands back is another object', () => {
    const one = after(base, [...RENAME, { op: 'addShape', kind: 'box', label: 'Deploy' }, { op: 'removeShape', shapes: ['Merged'] }])
    const runs = noted([], base, one, 'mcp')
    expect(names(afterUndo(runs, one, after(base, [])))).toEqual([])
  })

  it('takes the flags off also where the Undo went further back than the run began', () => {
    const start = after(base, [{ op: 'updateShape', shape: 'Ticket', position: { x: -200, z: 300 } }])
    const one = after(start, [{ op: 'updateShape', shape: 'Ticket', position: { x: -400, z: 500 } }, ...RENAME])
    expect(afterUndo(noted([], start, one, 'mcp'), one, base)).toEqual([])
  })

  it('keeps the flag of an item after an Undo of the person’s own later change of it, and after an Undo of something else', () => {
    const one = after(base, RENAME)
    const runs = noted([], base, one, 'mcp')
    const moved = after(one, [{ op: 'updateShape', shape: 'Senior reviewer', position: { x: 700, z: 700 } }])
    expect(afterUndo(runs, moved, one)).toBe(runs)
    const other = after(one, [{ op: 'updateShape', shape: 'Ticket', position: { x: 700, z: 700 } }])
    expect(afterUndo(runs, other, one)).toBe(runs)
    expect(afterUndo(runs, after(moved, [{ op: 'addShape', kind: 'box', label: 'Mine' }]), moved)).toBe(runs)
  })

  it('gathers what a run removed to be said once, and counts it until it is cleared', () => {
    const runs = noted([], base, after(base, [{ op: 'removeShape', shapes: ['CI'] }]), 'mcp')
    const said = saying(runs)
    expect(said.removed.filter((flag) => flag.changed.kind === 'shape').map((flag) => flag.changed.name)).toEqual(['CI'])
    expect(saying(said.runs).removed).toEqual([])
    expect(said.runs[0].flags.length).toBe(runs[0].flags.length)
  })

  it('says nothing removed of an item that is back before the run was quiet: what is said is what the run removed', () => {
    const gone = after(base, [{ op: 'removeShape', shapes: ['Merged'] }])
    const back = noted(noted([], base, gone, 'mcp'), gone, base, 'browser-aaaaaa.1')
    expect(saying(back).removed).toEqual([])
    expect(names(back).flat()).toContain('added Merged')
    const again = noted(back, base, after(base, [{ op: 'removeShape', shapes: ['Merged'] }]), 'mcp')
    expect(saying(again).removed.map((flag) => flag.changed.name)).toEqual(['Merged'])
  })

  it('takes the flag off an item that somebody removes later, and leaves what others removed counted', () => {
    const one = after(base, [...RENAME, { op: 'removeShape', shapes: ['Ticket'] }])
    const runs = noted([], base, one, 'mcp')
    const gone = after(one, [{ op: 'removeShape', shapes: ['Senior reviewer'] }])
    expect(names(withoutGone(runs, gone)).flat()).toEqual(['removed Ticket'])
    expect(withoutGone(runs, one)).toBe(runs)
  })

  it('never keeps more than a few drawings: beyond that the two oldest runs become one', () => {
    let runs: readonly Run[] = []
    let file = base
    for (let at = 0; at < MOST_RUNS + 3; at++) {
      const mine = after(file, [{ op: 'updateShape', shape: 'Ticket', lift: at + 1 }])
      file = after(mine, [{ op: 'addShape', kind: 'box', label: `Shape ${at}` }])
      runs = noted(runs, mine, file, 'mcp')
    }
    expect(runs).toHaveLength(MOST_RUNS)
    expect(runs.flatMap((run) => run.flags)).toHaveLength(MOST_RUNS + 3)
  })

  it('says where a flagged item stands for the stage: a shape of the open diagram on a shown layer, and nothing else', () => {
    const one = after(base, [...RENAME, { op: 'removeShape', shapes: ['Ticket'] }, { op: 'updateConnector', connector: 'green', label: 'passed' }])
    const changes = whatChanged(base, one)
    const [renamed, removed, connector] = ['Senior reviewer', 'Ticket', 'passed (CI to Senior reviewer)'].map((name) => changes.find((changed) => changed.name === name)!)
    expect([renamed, removed, connector].map((changed) => standsOnStage(changed, one))).toEqual(['here', 'none', 'here'])
    const hidden = after(one, [{ op: 'updateLayer', layer: one.layers[0].name, visible: false }])
    expect(standsOnStage(renamed, hidden)).toBe('hidden')
    expect(standsOnStage({ ...renamed, way: ['n9'] }, one)).toBe('inside')
    expect(standsOnStage(whatChanged(one, hidden)[0], hidden)).toBe('none')
  })

  it('keys a shape and a connector by the way to their diagram, a step by its scenario', () => {
    expect(flagKey({ kind: 'shape', id: idOf(base, 'CI'), way: [] })).toBe(`shape::${idOf(base, 'CI')}`)
    expect(flagKey({ kind: 'shape', id: 'n1', way: ['n4', 'n7'] })).toBe('shape:n4/n7:n1')
    expect(flagKey({ kind: 'step', id: 't2', way: [], scenario: { id: 's1', name: 'Ticket to merge' } })).toBe('step:s1:t2')
  })
})

describe('the rules of the flags, of a loop', () => {
  const looped = after(base, [{ op: 'addLoop', home: 'Coding agent', end: 'CI' }])
  const added = whatChanged(base, looped)[0]

  it('flags a loop that others added, by a key of its own', () => {
    const runs = noted([], base, looped, 'mcp')
    expect(names(runs)).toEqual([['added Coding agent to CI']])
    expect(runs[0].flags[0].key).toBe('loop::h1')
  })

  it('a flagged loop stands where its diagram is open and its two shapes are on shown layers', () => {
    expect(standsOnStage(added, looped)).toBe('here')
    const away = after(looped, [{ op: 'addLayer', name: 'Back' }, { op: 'moveToLayer', shapes: ['CI'], layer: 'Back' }, { op: 'updateLayer', layer: 'Back', visible: false }])
    expect(standsOnStage(added, away)).toBe('hidden')
    expect(standsOnStage({ ...added, way: ['n9'] }, looped)).toBe('inside')
    expect(standsOnStage({ ...added, how: 'removed' }, looped)).toBe('none')
    expect(standsOnStage(added, base)).toBe('none')
  })

  it('names the two shapes by which the stage goes to a flagged loop, and none of a loop that is gone', () => {
    expect(loopEnds(added, looped)).toEqual([idOf(looped, 'Coding agent'), idOf(looped, 'CI')])
    expect(loopEnds(added, base)).toEqual([])
  })

  it('the flag of a loop goes when the loop is no longer in the drawing, whoever removed it; one that others removed stays flagged as removed', () => {
    const runs = noted([], base, looped, 'mcp')
    expect(withoutGone(runs, looped)).toBe(runs)
    expect(withoutGone(runs, after(looped, [{ op: 'removeLoop', loop: 'h1' }]))).toEqual([])
    expect(withoutGone(runs, after(looped, [{ op: 'removeShape', shapes: ['CI'] }]))).toEqual([])
    const gone = after(looped, [{ op: 'removeLoop', loop: 'h1' }])
    const removed = noted([], looped, gone, 'mcp')
    expect(names(withoutGone(removed, gone))).toEqual([['removed Coding agent to CI']])
  })

  it('an Undo that puts a flagged loop back as it was takes its flag', () => {
    const turned = after(looped, [{ op: 'updateLoop', loop: 'h1', reverse: true }])
    const runs = noted([], looped, turned, 'mcp')
    expect(names(runs)).toEqual([['changed CI to Coding agent']])
    expect(afterUndo(runs, turned, looped)).toEqual([])
  })

  /** A version of the diagram with 2,000 loops more, the flag of each, and what asks where so many of them stand. */
  const manyFlagged = () => {
    const many = withManyHomeLoops(after(base, []), 2000)
    const flags = whatChanged(base, many).filter((changed) => changed.kind === 'loop')
    const stood = (asked: typeof flags) => () => asked.map((changed) => standsOnStage(changed, many))
    return { flags, stood }
  }

  it('2,000 flagged loops of a version of a diagram each stand here', () => {
    const { flags, stood } = manyFlagged()
    expect(flags).toHaveLength(2000)
    expect(new Set(stood(flags)())).toEqual(new Set(['here']))
  })

  itByTheClock('asks the loops of a version of a diagram once, however many flagged loops ask where they stand', () => {
    const { flags, stood } = manyFlagged()
    const few = flags.slice(0, 200)
    expect(quickestOf(5, stood(flags))).toBeLessThan(40 * quickestOf(20, stood(few)))
  })
})
