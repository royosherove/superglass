import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import { homeLoopsOf, putHomeLoop } from '../model/homeLoop'
import { withManyHomeLoops } from '../model/testing/homeLoops'
import { JPEG, PNG } from '../model/testing/pictures'
import type { ArchDocument, HomeLoop } from '../model/types'
import { itByTheClock, quickestOf } from '../testing/time'
import { after, asRead, idOf, ticketLine, withRecords, withSteps } from './testing'
import { whatChanged } from './whatChanged'
import type { Changed } from './whatChanged'

/** What changed, each as "kind how name [which]". */
function told(before: ArchDocument, ops: readonly unknown[]): string[] {
  return whatChanged(before, after(before, ops)).map(line)
}

const line = (changed: Changed): string => [changed.kind, changed.how, changed.name, ...changed.which].join(' ')

describe('what others changed, item by item', () => {
  const base = ticketLine()

  it('finds nothing between a drawing and the same drawing read again', () => {
    expect(whatChanged(base, asRead(base))).toEqual([])
  })

  it('names each sort of change of a shape by what changed', () => {
    expect(told(base, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }])).toEqual(['shape changed Senior reviewer renamed'])
    expect(told(base, [{ op: 'updateShape', shape: 'CI', position: { x: 900, z: 400 } }])).toEqual(['shape changed CI moved'])
    expect(told(base, [{ op: 'updateShape', shape: 'CI', size: { width: 300 } }])).toEqual(['shape changed CI resized'])
    expect(told(base, [{ op: 'updateShape', shape: 'CI', style: { fill: '#112233' } }])).toEqual(['shape changed CI restyled'])
    expect(told(base, [{ op: 'updateShape', shape: 'CI', factory: { workers: 4 } }])).toEqual(['shape changed CI run'])
    expect(told(base, [{ op: 'updateShape', shape: 'CI', lift: 40 }])).toEqual(['shape changed CI other'])
    expect(told(base, [{ op: 'updateShape', shape: 'CI', label: 'Checks', style: { fill: '#112233' } }])).toEqual(['shape changed Checks renamed restyled'])
  })

  it('tells a sticky note whose text was kept anew as renamed, whether or not it reads as Markdown from then on, and a note that only reads otherwise as changed', () => {
    const withNote = (label: string, labelAs?: 'markdown'): ArchDocument => {
      const drawing = structuredClone(base)
      drawing.nodes.memo = { ...createNode({ id: 'memo', layerId: drawing.layers[0].id, kind: 'note', label }), ...(labelAs && { labelAs }) }
      return drawing
    }
    expect(whatChanged(withNote('Rota'), withNote('# Rota', 'markdown')).map(line)).toEqual(['shape changed # Rota renamed'])
    expect(whatChanged(withNote('# Rota', 'markdown'), withNote('Rota')).map(line)).toEqual(['shape changed Rota renamed'])
    expect(whatChanged(withNote('- milk'), withNote('- milk', 'markdown')).map(line)).toEqual(['shape changed - milk other'])
    expect(whatChanged(withNote('- milk', 'markdown'), withNote('- milk', 'markdown'))).toEqual([])
  })

  it('tells a note that gained a picture with the line that names it as renamed, and a note whose picture alone is another as changed', () => {
    const withNote = (label: string, pictures?: string[]): ArchDocument => {
      const drawing = structuredClone(base)
      drawing.nodes.memo = { ...createNode({ id: 'memo', layerId: drawing.layers[0].id, kind: 'note', label }), labelAs: 'markdown', ...(pictures && { pictures }) }
      return drawing
    }
    const named = '# Gate\n\n![the gate](picture 1)'
    expect(whatChanged(withNote('# Gate'), withNote(named, [PNG])).map(line)).toEqual([`shape changed ${named} renamed`])
    expect(whatChanged(withNote(named, [PNG]), withNote(named, [JPEG])).map(line)).toEqual([`shape changed ${named} other`])
    expect(whatChanged(withNote(named, [PNG]), withNote(named, [PNG]))).toEqual([])
  })

  it('tells a shape sent to another layer as a change of the shape, and the new layer as added', () => {
    expect(told(base, [{ op: 'addLayer', name: 'People' }, { op: 'moveToLayer', shapes: ['Reviewer'], layer: 'People' }])).toEqual(['shape changed Reviewer layer', 'layer added People'])
  })

  it('tells what was added and what was removed, the removed by the name it had, a shape’s connectors with the shape', () => {
    expect(told(base, [{ op: 'addShape', kind: 'box', label: 'Deploy' }, { op: 'connect', from: 'Merged', to: 'Deploy' }])).toEqual(['shape added Deploy', 'connector added Merged to Deploy'])
    expect(told(base, [{ op: 'removeShape', shapes: ['Ticket'] }])).toEqual(['shape removed Ticket'])
    expect(told(base, [{ op: 'removeConnector', connector: 'green' }])).toEqual(['connector removed green (CI to Reviewer)'])
  })

  it('tells one removal once: the steps of a story that went along what left with it are no changes of their own', () => {
    const gone = after(base, [{ op: 'removeShape', shapes: ['CI'] }])
    const emptied = gone.factory!.scenarios[0].steps.filter((step, at) => step.hops.length < base.factory!.scenarios[0].steps[at].hops.length)
    expect(emptied.length).toBeGreaterThan(1)
    expect(whatChanged(base, gone).map(line)).toEqual(['shape removed CI'])
  })

  it('still tells a step that was reworded in the change that removed a shape', () => {
    const gone = after(base, [{ op: 'removeShape', shapes: ['CI'] }])
    const reworded = withSteps(gone, (all) => all.map((step, at) => (at === 0 ? { ...step, say: 'A ticket comes in.' } : step)))
    expect(whatChanged(base, reworded).map(line)).toEqual(['step changed A ticket comes in. other', 'shape removed CI'])
  })

  it('flags a shape that moved alone: its connectors, whose paths are worked out, did not change', () => {
    const moved = whatChanged(base, after(base, [{ op: 'updateShape', shape: 'Coding agent', position: { x: -500, z: 300 } }]))
    expect(moved.map((changed) => changed.kind)).toEqual(['shape'])
  })

  it('names a connector by its words and its two shapes, and what of it changed', () => {
    expect(told(base, [{ op: 'updateConnector', connector: 'green', label: 'passed' }])).toEqual(['connector changed passed (CI to Reviewer) renamed'])
    expect(told(base, [{ op: 'updateConnector', connector: 'green', routing: 'straight' }])).toEqual(['connector changed green (CI to Reviewer) route'])
    expect(told(base, [{ op: 'updateConnector', connector: 'green', style: { color: '#ff0000' } }])).toEqual(['connector changed green (CI to Reviewer) restyled'])
    expect(told(base, [{ op: 'updateConnector', connector: 'green', factory: { on: 'failed' } }])).toEqual(['connector changed green (CI to Reviewer) run'])
  })

  it('tells a layer hidden, locked or made solid as the layer’s look, never as a change of its shapes', () => {
    const layer = base.layers[0].name
    const hidden = whatChanged(base, after(base, [{ op: 'updateLayer', layer, visible: false }]))
    expect(hidden).toEqual([expect.objectContaining({ kind: 'layer', how: 'changed', which: ['look'], eye: 'hidden', name: layer })])
    expect(told(base, [{ op: 'updateLayer', layer, locked: true }])).toEqual([`layer changed ${layer} look`])
    expect(told(base, [{ op: 'updateLayer', layer, name: 'Line' }])).toEqual(['layer changed Line renamed'])
  })

  it('tells a switch of the shape theme as the drawing’s look and restyles no shape', () => {
    const themed = told(base, [{ op: 'setSettings', shapeTheme: 'classic' }])
    expect(themed).toEqual(['drawing changed Ticket line look'])
  })

  describe('a turn of the whole drawing to a look', () => {
    /** Plain shapes, a zone and a connector, which a look writes, one of the shapes with a plain shape in a diagram inside it. */
    const drawn = after(base, [
      { op: 'addShape', id: 'deploy', kind: 'box', label: 'Deploy', position: { x: 0, z: 600 } },
      { op: 'addShape', id: 'audit', kind: 'box', label: 'Audit', position: { x: 400, z: 600 } },
      { op: 'addShape', id: 'ship', kind: 'box', label: 'Ship', position: { x: 800, z: 600 } },
      { op: 'addShape', id: 'area', kind: 'zone', label: 'Area', position: { x: 200, z: 1000 } },
      { op: 'connect', from: 'deploy', to: 'audit' },
      { op: 'createSubDiagram', shape: 'deploy', name: 'Inside Deploy' },
      { op: 'addShape', id: 'step', kind: 'box', label: 'Step', diagram: 'g1' },
    ])
    const dark = after(drawn, [{ op: 'setSettings', palette: 'dark' }])
    const ONE = ['drawing changed Ticket line restyled']

    it('the look writes shapes of the drawing and the shape inside', () => {
      const written = (was: ArchDocument['nodes'], now: ArchDocument['nodes']): number => Object.values(now).filter((node) => JSON.stringify(node.style) !== JSON.stringify(was[node.id].style)).length
      expect(written(drawn.nodes, dark.nodes)).toBeGreaterThanOrEqual(4)
      expect(written(drawn.diagrams!.g1.nodes, dark.diagrams!.g1.nodes)).toBe(1)
    })

    it.each([
      ['to Dark', drawn, 'dark'],
      ['to Neon', drawn, 'neon'],
      ['from Dark to Neon', dark, 'neon'],
      ['back to as drawn', dark, 'none'],
    ])('tells a drawing turned %s as one change of the drawing: no shape, no connector and nothing inside', (_how, from, palette) => {
      expect(told(from, [{ op: 'setSettings', palette }])).toEqual(ONE)
    })

    it('still tells a shape that was moved and a shape whose fill a hand set in the same change', () => {
      expect(told(drawn, [{ op: 'setSettings', palette: 'dark' }, { op: 'updateShape', shape: 'audit', position: { x: 900, z: 900 } }, { op: 'updateShape', shape: 'ship', style: { fill: '#123456' } }]).sort()).toEqual([...ONE, 'shape changed Audit moved', 'shape changed Ship restyled'])
    })

    it('tells a look laid with a canvas colour of its own as several changes of the drawing, and no shape', () => {
      expect(told(drawn, [{ op: 'setSettings', palette: 'dark', background: '#102030' }])).toEqual(['drawing changed Ticket line restyled other'])
    })
  })

  it('tells the text size on the shapes of the drawing as a change of the drawing and flags no shape', () => {
    expect(told(base, [{ op: 'setSettings', shapeFontSize: 20 }])).toEqual(['drawing changed Ticket line other'])
  })

  it('tells the drawing’s own name and settings as a change of the drawing', () => {
    expect(told(base, [{ op: 'rename', name: 'The line' }])).toEqual(['drawing changed The line renamed'])
    expect(told(base, [{ op: 'setSettings', showGrid: false }])).toEqual(['drawing changed Ticket line other'])
  })

  it('tells a step of a story by its id: added, reworded, moved and removed, each with its place', () => {
    const steps = base.factory!.scenarios[0].steps
    const reworded = whatChanged(base, withSteps(base, (all) => all.map((step, at) => (at === 1 ? { ...step, say: 'The checks run.' } : step))))
    expect(reworded).toEqual([expect.objectContaining({ kind: 'step', id: steps[1].id, how: 'changed', which: ['other'], name: 'The checks run.', place: 2, scenario: expect.objectContaining({ name: 'Ticket to merge' }) })])
    const removed = whatChanged(base, withSteps(base, (all) => all.filter((_, at) => at !== 2)))
    expect(removed).toEqual([expect.objectContaining({ kind: 'step', id: steps[2].id, how: 'removed', place: 3 })])
    const added = whatChanged(base, withSteps(base, (all) => [...all.slice(0, 2), { id: 'new', hops: [], say: 'A word between.' }, ...all.slice(2)]))
    expect(added).toEqual([expect.objectContaining({ kind: 'step', id: 'new', how: 'added', place: 3, name: 'A word between.' })])
    const moved = whatChanged(base, withSteps(base, (all) => [all[0], all[4], all[1], all[2], all[3], all[5]]))
    expect(moved.map((changed) => [changed.kind, changed.id, changed.which, changed.place])).toEqual([['step', steps[4].id, ['moved'], 2]])
  })

  it('tells a scenario that is new or gone as one change, and a what-if by its name', () => {
    expect(told(base, [{ op: 'setScenario', scenario: 'A quiet night', load: 'stream' }])).toEqual(['scenario added A quiet night'])
    const withWhatIf = after(base, [{ op: 'setScenario', scenario: 'Ticket to merge', addWhatIf: { name: 'Two reviewers', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] } }])
    expect(whatChanged(base, withWhatIf).map(line)).toEqual(['whatIf added Two reviewers'])
    expect(whatChanged(withWhatIf, base).map(line)).toEqual(['whatIf removed Two reviewers'])
  })

  it('reads a diagram inside a shape item by item, with the way of shapes to it', () => {
    const wrapped = after(base, [{ op: 'createSubDiagram', shape: 'CI', name: 'Inside CI' }, { op: 'addShape', kind: 'box', label: 'Lint', diagram: 'g1' }])
    const inside = after(wrapped, [{ op: 'updateShape', shape: 'Lint', diagram: 'g1', label: 'Linter' }])
    expect(whatChanged(wrapped, inside)).toEqual([expect.objectContaining({ kind: 'shape', name: 'Linter', which: ['renamed'], way: [idOf(wrapped, 'CI')] })])
  })

  it('tells a diagram inside that is new or gone once, by the shape that holds it', () => {
    const wrapped = after(base, [{ op: 'createSubDiagram', shape: 'CI', name: 'Inside CI' }, { op: 'addShape', kind: 'box', label: 'Lint', diagram: 'Inside CI' }])
    expect(whatChanged(base, wrapped).map(line)).toEqual(['shape changed CI other'])
    expect(whatChanged(wrapped, base).map(line)).toEqual(['shape changed CI other'])
  })

  it('tells a layer of a diagram inside with the shape that holds its diagram', () => {
    const wrapped = after(base, [{ op: 'createSubDiagram', shape: 'CI', name: 'Inside CI' }])
    const layered = after(wrapped, [{ op: 'addLayer', name: 'Checks', diagram: 'Inside CI' }])
    expect(whatChanged(wrapped, layered)).toEqual([expect.objectContaining({ kind: 'layer', how: 'added', name: 'Checks', way: [idOf(wrapped, 'CI')], inside: 'CI' })])
    expect(whatChanged(base, after(base, [{ op: 'addLayer', name: 'People' }]))[0].inside).toBeUndefined()
  })

  it('tells a decision that was recorded, changed or removed, by its tag and its title', () => {
    const decided = after(base, [{ op: 'setDecision', title: 'A person reviews every merge', shapes: ['Reviewer'] }])
    expect(whatChanged(base, decided).map((changed) => [line(changed), changed.id, changed.tag])).toEqual([['decision added A person reviews every merge', 'dec1', 'D1']])
    expect(told(decided, [{ op: 'setDecision', decision: 'D1', why: 'A merge is not taken back' }])).toEqual(['decision changed A person reviews every merge other'])
    expect(told(decided, [{ op: 'removeDecision', decision: 'D1' }])).toEqual(['decision removed A person reviews every merge'])
  })

  it('tells nothing of a decision whose shape was renamed or removed: the name that it keeps of the shape is no part of it', () => {
    const decided = after(base, [{ op: 'setDecision', title: 'A person reviews every merge', shapes: ['Reviewer'] }])
    expect(told(decided, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }])).toEqual(['shape changed Senior reviewer renamed'])
    expect(told(decided, [{ op: 'removeShape', shapes: ['Reviewer'] }]).filter((one) => one.startsWith('decision'))).toEqual([])
    expect(whatChanged(decided, withRecords(decided, ([record]) => [{ ...record, about: [{ ...record.about[0], name: 'Senior reviewer' }] }]))).toEqual([])
  })

  it('tells a decision that keeps its id and takes another number as changed, by the tag that it has now', () => {
    const decided = after(base, [{ op: 'setDecision', title: 'A person reviews every merge', shapes: ['Reviewer'] }])
    const numbered = withRecords(decided, ([record]) => [{ ...record, number: 7 }])
    expect(whatChanged(decided, numbered).map((changed) => [line(changed), changed.id, changed.tag])).toEqual([['decision changed A person reviews every merge other', 'dec1', 'D7']])
  })

  it('says where the walk goes for a decision that stands: to the first shape or connector that it is about and that is in the drawing, by the way to its diagram', () => {
    const about = (before: ArchDocument, ops: readonly unknown[]): unknown => whatChanged(before, after(before, ops)).find((changed) => changed.kind === 'decision')?.about
    const reviewer = { kind: 'shape', id: idOf(base, 'Reviewer'), way: [] }
    expect(about(base, [{ op: 'setDecision', title: 'A person reviews every merge', shapes: ['Reviewer'] }])).toEqual(reviewer)
    expect(about(base, [{ op: 'setDecision', title: 'Only a green run is merged', connectors: ['green'] }])).toEqual({ kind: 'connector', id: idOf(base, 'green'), way: [] })
    const wrapped = after(base, [{ op: 'createSubDiagram', shape: 'CI', name: 'Inside CI' }, { op: 'addShape', kind: 'box', label: 'Lint', diagram: 'g1' }])
    expect(about(wrapped, [{ op: 'setDecision', title: 'Lint comes first', diagram: 'g1', shapes: ['Lint'] }])).toMatchObject({ kind: 'shape', way: [idOf(wrapped, 'CI')] })
    const two = after(base, [{ op: 'setDecision', title: 'A person reviews every merge', shapes: ['Ticket', 'Reviewer'] }])
    expect(about(two, [{ op: 'removeShape', shapes: ['Ticket'] }, { op: 'setDecision', decision: 'D1', state: 'proposed' }])).toEqual(reviewer)
  })

  it('says nowhere for a decision about the whole drawing, about things that are all gone, and for one that is removed', () => {
    const about = (before: ArchDocument, ops: readonly unknown[]): unknown[] => whatChanged(before, after(before, ops)).filter((changed) => changed.kind === 'decision').map((changed) => changed.about)
    const decided = after(base, [{ op: 'setDecision', title: 'A person reviews every merge', shapes: ['Reviewer'] }])
    expect(about(base, [{ op: 'setDecision', title: 'Nothing is kept for more than a day' }])).toEqual([undefined])
    expect(about(decided, [{ op: 'removeShape', shapes: ['Reviewer'] }, { op: 'setDecision', decision: 'D1', state: 'proposed' }])).toEqual([undefined])
    expect(about(decided, [{ op: 'removeDecision', decision: 'D1' }])).toEqual([undefined])
  })

  it('counts a kept run and how the data flow is watched as no change: no Undo takes them back', () => {
    const watched: ArchDocument = { ...base, settings: { ...base.settings, sim: { ...base.settings.sim, speed: 4, showCounters: !base.settings.sim.showCounters } } }
    expect(whatChanged(base, watched)).toEqual([])
  })

  /** The ticket line with 200 shapes and 300 connectors more, and the same with one shape named anew. */
  const bigAndChanged = (): [ArchDocument, ArchDocument] => {
    const shapes = Array.from({ length: 200 }, (_, at) => ({ op: 'addShape', kind: 'box', label: `Shape ${at}`, position: { x: (at % 20) * 200, z: Math.floor(at / 20) * 200 } }))
    const lines = Array.from({ length: 300 }, (_, at) => ({ op: 'connect', from: `Shape ${at % 200}`, to: `Shape ${(at * 7 + 3) % 200}` }))
    const big = after(ticketLine(), [...shapes, ...lines])
    return [big, after(big, [{ op: 'updateShape', shape: 'Shape 17', label: 'Seventeen' }])]
  }

  it('tells the one change between two versions of 200 shapes and 300 connectors', () => {
    expect(whatChanged(...bigAndChanged())).toHaveLength(1)
  })

  itByTheClock('compares 200 shapes and 300 connectors in under 5 ms', () => {
    const [big, changed] = bigAndChanged()
    expect(quickestOf(20, () => whatChanged(big, changed))).toBeLessThan(5)
  })
})

describe('a loop that others added, changed or removed', () => {
  const base = ticketLine()
  const looped = after(base, [{ op: 'addLoop', home: 'Coding agent', end: 'CI' }])
  /** The drawing with each of its loops as `change` leaves it, as a file can write one. */
  const withLoops = (doc: ArchDocument, change: (loop: HomeLoop) => HomeLoop): ArchDocument => {
    const now = structuredClone(doc)
    for (const loop of homeLoopsOf(now)) putHomeLoop(now, change(loop))
    return now
  }

  it('is one change, named by its two shapes', () => {
    expect(whatChanged(base, looped)).toEqual([{ kind: 'loop', id: 'h1', how: 'added', which: [], name: 'Coding agent to CI', ends: ['Coding agent', 'CI'], way: [] }])
    expect(told(looped, [{ op: 'removeLoop', loop: 'h1' }])).toEqual(['loop removed Coding agent to CI'])
  })

  it('says what of it changed by the words that stand: a turn and other shapes are its route, a colour its style, the rest other', () => {
    expect(told(looped, [{ op: 'updateLoop', loop: 'h1', reverse: true }])).toEqual(['loop changed CI to Coding agent route'])
    expect(told(looped, [{ op: 'updateLoop', loop: 'h1', end: 'Reviewer' }])).toEqual(['loop changed Coding agent to Reviewer route'])
    expect(told(looped, [{ op: 'updateLoop', loop: 'h1', out: ['Ticket'] }])).toEqual(['loop changed Coding agent to CI route'])
    expect(told(looped, [{ op: 'updateLoop', loop: 'h1', color: '#ff8fb1' }])).toEqual(['loop changed Coding agent to CI restyled'])
    expect(told(looped, [{ op: 'updateLoop', loop: 'h1', outLabel: 'retry' }])).toEqual(['loop changed Coding agent to CI other'])
    expect(told(looped, [{ op: 'updateLoop', loop: 'h1', hidden: 'back' }])).toEqual(['loop changed Coding agent to CI other'])
    expect(told(looped, [{ op: 'updateLoop', loop: 'h1', wide: 0.3 }])).toEqual(['loop changed Coding agent to CI other'])
    expect(told(looped, [{ op: 'updateLoop', loop: 'h1', color: '#ff8fb1', outLabel: 'retry' }])).toEqual(['loop changed Coding agent to CI restyled other'])
  })

  it('tells a turn once: the shapes passed, the texts and the hidden trip that went round with it are no change of their own', () => {
    const full = after(looped, [{ op: 'updateLoop', loop: 'h1', out: ['Ticket'], outLabel: 'retry', hidden: 'out' }])
    expect(told(full, [{ op: 'updateLoop', loop: 'h1', reverse: true }])).toEqual(['loop changed CI to Coding agent route'])
  })

  it('finds no change in the same file read again, nor in the colour that a loop has in other letters', () => {
    expect(whatChanged(looped, asRead(looped))).toEqual([])
    expect(whatChanged(looped, withLoops(looped, (loop) => ({ ...loop, color: loop.color.toUpperCase() })))).toEqual([])
  })

  it('a field that a later build adds to a loop is a change', () => {
    expect(whatChanged(looped, withLoops(looped, (loop) => ({ ...loop, later: 1 }) as HomeLoop)).map(line)).toEqual(['loop changed Coding agent to CI other'])
  })

  it('tells a removal once: a loop that went with a shape at one of its ends, and a loop that passes one shape fewer because that shape is gone, are no changes of their own', () => {
    expect(told(looped, [{ op: 'removeShape', shapes: ['CI'] }])).toEqual(['shape removed CI'])
    const passing = after(looped, [{ op: 'updateLoop', loop: 'h1', out: ['Ticket'] }])
    expect(told(passing, [{ op: 'removeShape', shapes: ['Ticket'] }])).toEqual(['shape removed Ticket'])
  })

  it('tells a loop of a diagram inside with the way to its diagram', () => {
    const wrapped = after(base, [{ op: 'createSubDiagram', shape: 'CI', name: 'Inside CI' }, { op: 'addShape', kind: 'box', label: 'Lint', diagram: 'g1' }, { op: 'addShape', kind: 'box', label: 'Format', diagram: 'g1' }])
    const [changed] = whatChanged(wrapped, after(wrapped, [{ op: 'addLoop', home: 'Lint', end: 'Format', diagram: 'g1' }]))
    expect(changed).toMatchObject({ kind: 'loop', how: 'added', name: 'Lint to Format', way: [idOf(wrapped, 'CI')], inside: 'CI' })
  })

  it('names a loop of a shape that shows no name by that shape’s id, and keeps the empty name for the sentence', () => {
    const [changed] = whatChanged(base, after(looped, [{ op: 'updateShape', shape: 'CI', label: ' ' }])).filter((one) => one.kind === 'loop')
    expect([changed.name, changed.ends]).toEqual([`Coding agent to ${idOf(base, 'CI')}`, ['Coding agent', '']])
  })

  /** So many loops in one version, and the same loops in another colour in the next. */
  const differing = (count: number): [ArchDocument, ArchDocument] => {
    const was = withManyHomeLoops(ticketLine(), count)
    return [was, withLoops(was, (loop) => ({ ...loop, color: '#ff8fb1' }))]
  }

  it('tells each of 2,000 loops that differ', () => {
    expect(whatChanged(...differing(2000))).toHaveLength(2000)
  })

  itByTheClock('ten times the loops that differ take under forty times as long to tell', () => {
    const [few, many] = [differing(200), differing(2000)]
    expect(quickestOf(5, () => whatChanged(...many))).toBeLessThan(40 * quickestOf(20, () => whatChanged(...few)))
  })
})
