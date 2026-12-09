// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryGraph, openScenario, registerAdvice, useRun } from '../../../factory'
import { adviseFactory } from '../../../factory/advice'
import type { Finding } from '../../../factory/advice'
import { gapsDoc, lineToFinishDoc } from '../../../factory/advice/testkit'
import { createEdge } from '../../../model/defaults'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { findings, useBuild, useFindings } from './store'

/* The real advice behind a counter: what the runtime asks of it, and how often. */
vi.mock('../../../factory/advice', async (original) => {
  const real = await original<typeof import('../../../factory/advice')>()
  return { ...real, adviseFactory: vi.fn(real.adviseFactory) }
})

const advised = (): number => vi.mocked(adviseFactory).mock.calls.length
/** What a list says, to compare two of them: a fix is a function, and no two are the same one. */
const told = (list: readonly Finding[]): unknown => list.map((one) => [one.id, one.level, one.say, one.all, one.involves, one.fixes.map((fix) => fix.label)])
/** What the advice says of the document on the stage and the scenario in hand, asked afresh. */
const asked = (): readonly Finding[] => adviseFactory(useDoc.getState().doc, factoryGraph(), openScenario())

/** "A line to finish": three rows to fix, the loop first. Another document each time, so that nothing is remembered from the test before. */
let loaded = 0
function load(doc = lineToFinishDoc()): void {
  doc.id = `${doc.id}-${++loaded}`
  useDoc.getState().setDocument(doc)
}

/** Takes the advice out of the runtime again; what `registerAdvice` handed back. */
let stop = (): void => {}

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, scenarioId: null })
  load()
  // What the view's `index.ts` does when it loads: the advice module's own function, handed to the runtime. After
  // the document, so that the list of each test is made from its own drawing (the runtime keeps a list for as
  // long as it says the same, and the one before said the same of the drawing before).
  stop = registerAdvice(adviseFactory)
  useBuild.setState({ showIdeas: false, openFinding: null, lastEdge: null })
})

afterEach(() => {
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
  stop()
  vi.unstubAllGlobals()
})

describe('what the store keeps', () => {
  it('is "Show ideas", the open finding and the connector made last: no list, and no colouring of its own', () => {
    expect(Object.keys(useBuild.getState()).sort()).toEqual(['lastEdge', 'openFinding', 'setOpenFinding', 'setShowIdeas', 'showIdeas'])
  })
})

describe('"Show ideas"', () => {
  it('is remembered in this browser under superglass.build.ideas', async () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    })
    useBuild.getState().setShowIdeas(true)
    expect(useBuild.getState().showIdeas).toBe(true)
    expect(kept.get('superglass.build.ideas')).toBe('1')
    // The next time the app is loaded.
    vi.resetModules()
    const again = await import('./store')
    expect(again.useBuild.getState().showIdeas).toBe(true)
    again.useBuild.getState().setShowIdeas(false)
    expect(kept.get('superglass.build.ideas')).toBe('0')
  })
})

describe('the finding that is open', () => {
  it('is one finding or none', () => {
    useBuild.getState().setOpenFinding('loopWithoutLimit:n_agent')
    expect(useBuild.getState().openFinding).toBe('loopWithoutLimit:n_agent')
    useBuild.getState().setOpenFinding(null)
    expect(useBuild.getState().openFinding).toBeNull()
  })
})

describe('the connector made last', () => {
  const connect = (id: string, source: string, target: string): void => {
    useDoc.getState().apply((draft) => {
      draft.edges[id] = createEdge({ id, source, target })
    })
  }

  it('follows the document: the one made last, and none once it is gone', () => {
    expect(useBuild.getState().lastEdge).toBeNull()
    connect('one', 'n_bedrock', 'n_computers')
    expect(useBuild.getState().lastEdge).toBe('one')
    connect('two', 'n_computers', 'n_production')
    expect(useBuild.getState().lastEdge).toBe('two')
    // Moving a shape and removing another connector leave it.
    useDoc.getState().updateNode('n_bedrock', { position: { x: 5 } })
    useDoc.getState().removeEdges(['one'])
    expect(useBuild.getState().lastEdge).toBe('two')
    useDoc.getState().removeEdges(['two'])
    expect(useBuild.getState().lastEdge).toBeNull()
  })

  it('is made again by an undo that is redone', () => {
    connect('one', 'n_bedrock', 'n_computers')
    useDoc.getState().undo()
    expect(useBuild.getState().lastEdge).toBeNull()
    useDoc.getState().redo()
    expect(useBuild.getState().lastEdge).toBe('one')
  })

  it('is one the person made: a change that makes several at once makes none of them the last', () => {
    const several = (first: string, second: string): void => {
      useDoc.getState().apply((draft) => {
        draft.edges[first] = createEdge({ id: first, source: 'n_bedrock', target: 'n_computers' })
        draft.edges[second] = createEdge({ id: second, source: 'n_computers', target: 'n_production' })
      })
    }
    // A block, a paste: with none drawn before there is still none.
    several('a', 'b')
    expect(useBuild.getState().lastEdge).toBeNull()
    connect('one', 'n_bedrock', 'n_production')
    several('c', 'd')
    expect(useBuild.getState().lastEdge).toBe('one')
    // An undo that brings several back: the one drawn last is still the one.
    useDoc.getState().removeEdges(['a', 'b', 'c'])
    useDoc.getState().undo()
    expect(useBuild.getState().lastEdge).toBe('one')
  })

  it('is forgotten when another diagram or another document comes onto the stage', () => {
    connect('one', 'n_bedrock', 'n_computers')
    useDoc.getState().createSubDiagram('n_agent')
    useDoc.getState().enterDiagram('n_agent')
    expect(useBuild.getState().lastEdge).toBeNull()
    useDoc.getState().exitDiagram()
    connect('two', 'n_computers', 'n_production')
    expect(useBuild.getState().lastEdge).toBe('two')
    load()
    expect(useBuild.getState().lastEdge).toBeNull()
  })
})

describe('the list of what to fix', () => {
  it('is the runtime’s: one list for the strip, the marks and the dock, and Build keeps none of its own', () => {
    const list = findings()
    expect(list).toBe(useRun.getState().advice)
    expect(list.map((one) => one.code)).toEqual(['loopWithoutLimit', 'badEndsHere', 'unreached'])
    expect(told(list)).toEqual(told(asked()))
    expect(list[0].fixes.length).toBeGreaterThan(0)
  })

  it('is the same array for as long as it says the same', () => {
    const list = findings()
    expect(findings()).toBe(list)
    useUI.getState().select({ nodeIds: ['n_ci'] })
    useDoc.getState().updateNode('n_ci', { style: { fill: '#123456' } })
    expect(findings()).toBe(list)
  })

  it('gives a component the same array as everything else, and draws it again when the list says something else', () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const seen: Array<readonly Finding[]> = []
    const Probe = (): null => {
      seen.push(useFindings())
      return null
    }
    const host = document.createElement('div')
    const root = createRoot(host)
    try {
      act(() => root.render(createElement(Probe)))
      expect(seen).toHaveLength(1)
      expect(seen[0]).toBe(findings())
      // A look changes nothing the list says: the component is not drawn again.
      act(() => useDoc.getState().updateNode('n_ci', { style: { fill: '#123456' } }))
      expect(seen).toHaveLength(1)
      // A new name does.
      act(() => useDoc.getState().updateNode('n_ci', { label: 'Checks' }))
      expect(seen).toHaveLength(2)
      expect(seen[1]).toBe(findings())
      expect(seen[1]).not.toBe(seen[0])
    } finally {
      act(() => root.unmount())
    }
  })

  it('is the engine’s own problems, with no fixes, until the advice has been handed to the runtime', () => {
    stop()
    const plain = findings()
    expect(plain.length).toBeGreaterThan(0)
    expect(plain.every((one) => one.fixes.length === 0 && one.intendedAt === null)).toBe(true)
    expect(plain.map((one) => one.code)).toEqual(useRun.getState().problems.map((one) => one.code))
    // Handed over again, it is the advice's list again.
    stop = registerAdvice(adviseFactory)
    expect(findings().map((one) => one.code)).toEqual(['loopWithoutLimit', 'badEndsHere', 'unreached'])
  })

  it('falls back to the engine’s own problems, and nothing fails, when the advice cannot read a drawing', () => {
    vi.mocked(adviseFactory).mockImplementationOnce(() => {
      throw new Error('not built yet')
    })
    expect(() => useDoc.getState().updateNode('n_production', { label: 'Broken' })).not.toThrow()
    expect(findings().length).toBeGreaterThan(0)
    expect(findings().every((one) => one.fixes.length === 0)).toBe(true)
    // The next change is read as always.
    useDoc.getState().updateNode('n_production', { label: 'Production' })
    expect(findings().map((one) => one.code)).toEqual(['loopWithoutLimit', 'badEndsHere', 'unreached'])
    expect(findings()[0].fixes.length).toBeGreaterThan(0)
  })
})

/**
 * What the list has to follow, and what it may cost (docs/design/ai-factory-spec.md, 5.3, 5.5 and 8.5, "How the
 * list behaves"). Build used to remember a list of its own for this; the runtime's list, asked of the advice
 * module's own function, holds every case, so that memory gave way. These stay as the proof: they fail when the
 * runtime stops following one of them, and Build's keys (Shift+Z and then Shift+Y, pressed in a row) with it.
 */
describe('the runtime’s list follows the drawing', () => {
  const row = (code: string): Finding => {
    const found = findings().find((one) => one.code === code)
    if (!found) throw new Error(`The list has no row ${code}`)
    return found
  }

  it('follows a fix in the same tick: the row is gone before the next key is read', () => {
    const loop = row('loopWithoutLimit')
    useDoc.getState().apply((draft) => void loop.fixes[0].apply(draft))
    // No timer, no frame: what "Fix it" and then "the next" read, pressed in a row.
    expect(findings().some((one) => one.id === loop.id)).toBe(false)
    expect(told(findings())).toEqual(told(asked()))
    useDoc.getState().undo()
    expect(findings().some((one) => one.id === loop.id)).toBe(true)
    useDoc.getState().redo()
    expect(findings().some((one) => one.id === loop.id)).toBe(false)
  })

  it('follows a shape that is renamed: the sentence names it as it is called now', () => {
    useDoc.getState().updateNode('n_ci', { label: 'Checks' })
    expect(row('loopWithoutLimit').say).toBe('Work can go round Coding agent, Pull request, Checks and Reviewer for ever.')
    expect(row('badEndsHere').say).toContain('Checks can end as failed')
  })

  it('follows a shape dragged past another when the drag ends: the order of a row, and nothing while it is held', () => {
    load(gapsDoc())
    const before = row('badEndsHere')
    expect(before.all).toEqual([{ node: 'unit' }, { node: 'evals' }])
    const held = findings()
    useDoc.getState().begin()
    for (let frame = 1; frame <= 30; frame++) {
      useDoc.getState().updateNode('evals', { position: { x: 240 - frame * 12, z: 200 } })
      expect(findings()).toBe(held)
    }
    useDoc.getState().commit()
    // Evals now stands to the west of Unit tests: the row leads with it.
    expect(row('badEndsHere').all).toEqual([{ node: 'evals' }, { node: 'unit' }])
    expect(row('badEndsHere').say).toContain('Evals and Unit tests')
    expect(told(findings())).toEqual(told(asked()))
  })

  it('follows a shape moved by anything else than a drag: a key or an operation, an undo and a redo', () => {
    load(gapsDoc())
    const order = (): unknown => row('badEndsHere').all
    const asDrawn = [{ node: 'unit' }, { node: 'evals' }]
    const swapped = [{ node: 'evals' }, { node: 'unit' }]
    expect(order()).toEqual(asDrawn)
    // No gesture: an arrow key, "Align", what an agent does.
    useDoc.getState().updateNode('evals', { position: { x: -200, z: 200 } })
    expect(order()).toEqual(swapped)
    useDoc.getState().undo()
    expect(order()).toEqual(asDrawn)
    // A drag, taken back and done again.
    useDoc.getState().begin()
    useDoc.getState().updateNode('evals', { position: { x: -200, z: 200 } })
    useDoc.getState().commit()
    expect(order()).toEqual(swapped)
    useDoc.getState().undo()
    expect(order()).toEqual(asDrawn)
    useDoc.getState().redo()
    expect(order()).toEqual(swapped)
    expect(told(findings())).toEqual(told(asked()))
  })

  it('follows a layer that is hidden: the row stays, and its fix still works there', () => {
    const before = told(findings())
    useDoc.getState().updateLayer('line', { visible: false })
    expect(told(findings())).toEqual(before)
    const noWayIn = row('unreached')
    useDoc.getState().apply((draft) => void noWayIn.fixes[0].apply(draft))
    expect(findings().some((one) => one.id === noWayIn.id)).toBe(false)
  })

  it('follows a number, a connector that is removed, a mark of intended and another scenario in hand', () => {
    /** The list after a change: another array, which says what the advice says of the drawing as it is now. */
    const changed = (change: () => void): readonly Finding[] => {
      const before = findings()
      change()
      const next = findings()
      expect(next).not.toBe(before)
      expect(told(next)).toEqual(told(asked()))
      return next
    }
    // Coding agent gives up after two laps: the loop has its limit.
    expect(changed(() => useDoc.getState().updateNode('n_agent', { factory: { laps: 2 } })).some((one) => one.code === 'loopWithoutLimit')).toBe(false)
    // Nothing leads on from Staging any more: the row is no longer one for Staging and Production.
    const apart = changed(() => useDoc.getState().removeEdges(['e_staging_to_production']))
    expect(apart.some((one) => one.say === 'No work can get to Staging and Production.')).toBe(false)
    expect(apart.some((one) => one.id === 'badEndsHere:n_ci:failed')).toBe(true)
    const intended = changed(() => useDoc.getState().updateNode('n_ci', { factory: { facts: { 'intended.badEndsHere': 'yes' } } }))
    expect(intended.some((one) => one.id === 'badEndsHere:n_ci:failed')).toBe(false)
    // A scenario of the document's own is the one in hand; its one step names a connector that is not there.
    const withStep = changed(() => void useDoc.getState().addScenario({ name: 'Told', steps: [{ id: 's1', hops: [{ edge: 'gone' }], say: '' }] }))
    expect(withStep.some((one) => 'scenario' in one.at)).toBe(true)
    // The built-in scenario tells no step.
    expect(changed(() => useUI.getState().setScenario('builtin:day')).some((one) => 'scenario' in one.at)).toBe(false)
  })

  it('asks the advice nothing while a drag is held, and once when it is let go', () => {
    const list = findings()
    const before = advised()
    useDoc.getState().begin()
    for (let frame = 1; frame <= 60; frame++) {
      useDoc.getState().updateNode('n_ci', { position: { x: frame * 3, z: frame } })
      expect(findings()).toBe(list)
    }
    expect(advised()).toBe(before)
    useDoc.getState().commit()
    expect(advised()).toBe(before + 1)
    // It says what it said: the same array, so nothing that reads it draws again.
    expect(findings()).toBe(list)
  })

  it('asks nothing while a drag that is called off is held, and the list is the one it was', () => {
    const list = findings()
    const before = advised()
    useDoc.getState().begin()
    for (let frame = 1; frame <= 30; frame++) useDoc.getState().updateNode('n_ci', { position: { x: 900 + frame } })
    expect(advised()).toBe(before)
    useDoc.getState().cancel()
    // The runtime looks once more when any gesture ends, and finds what it had.
    expect(advised()).toBeLessThanOrEqual(before + 1)
    expect(findings()).toBe(list)
  })

  it('asks nothing for what the advice does not read: a look, a size, the selection', () => {
    const list = findings()
    const before = advised()
    useDoc.getState().updateNode('n_ci', { style: { fill: '#123456' } })
    useDoc.getState().updateNode('n_ci', { size: { width: 150 } })
    useUI.getState().select({ nodeIds: ['n_ci'] })
    expect(advised()).toBe(before)
    expect(findings()).toBe(list)
  })

  it('asks once for a change it does read', () => {
    const before = advised()
    useDoc.getState().updateNode('n_production', { label: 'Live' })
    expect(advised()).toBe(before + 1)
    findings()
    findings()
    expect(advised()).toBe(before + 1)
  })
})
