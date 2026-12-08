import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { FactoryLens, FactoryView } from '../store/uiStore'
import { lineWithReviewer } from './engine/testcases'
import { factoryDoc } from './engine/testkit'
import { connectorLook, hideRun } from './stage'

/**
 * The signs a connector wears, as the stage contract hands them to the scene (`ConnectorLook.signs`): at rest,
 * in every view of AI factory and whatever the lens; never in Basic, and not in a picture taken with the run
 * left out. On "a line with a reviewer": one hand-off asks for "approved", three connectors ask for nothing;
 * of those a call names a model call and a hand-off was set to carry pull requests.
 */

const VIEWS: readonly FactoryView[] = ['build', 'story', 'simulate', 'observe', 'bottleneck']
const LENSES: readonly FactoryLens[] = ['none', 'setup', 'waiting']
const APPROVED = { when: { outcome: 'approved', glyph: 'check', tone: 'good', said: false } }
const PULL_REQUEST = { carries: { kind: 'pull-request', glyph: 'git-pull-request', color: '#2fc55e', words: 'pull request', tag: 0 } }

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false })
  const { shapes, connectors } = lineWithReviewer()
  useDoc.getState().setDocument(factoryDoc(shapes, connectors))
})

afterEach(() => {
  hideRun(false)
})

describe('the signs of a connector on the stage contract', () => {
  it.each(VIEWS)('in %s, whatever the lens: the hand-off that asks for "approved" wears its sign', (view) => {
    useUI.getState().setFactoryView(view)
    for (const lens of LENSES) {
      useUI.getState().setLens(lens)
      expect(connectorLook('toMerged').signs, lens).toEqual(APPROVED)
    }
  })

  it('while presenting it wears it too, and it is the same object look after look', () => {
    useUI.setState({ presenting: true })
    const signs = connectorLook('toMerged').signs
    expect(signs).toEqual(APPROVED)
    useUI.getState().setFactoryView('story')
    expect(connectorLook('toMerged').signs).toBe(signs)
  })

  it('a connector with nothing set has no such field and is the one frozen look of its kind, as before', () => {
    const quiet = connectorLook('toAgent')
    expect(quiet).toEqual({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
    expect(Object.isFrozen(quiet)).toBe(true)
    expect(connectorLook('toAgent')).toBe(quiet)
  })

  it('a connector that names a kind of work wears that kind’s tile, and no sign of "When" where it asks for no outcome', () => {
    // The call says a model call and "×3"; the hand-off was set to carry pull requests.
    expect(connectorLook('askModel').signs).toEqual({ carries: { kind: 'model-call', glyph: 'sparkles', color: '#a66bff', words: 'model call', tag: 0 } })
    expect(connectorLook('toReviewer').signs).toEqual(PULL_REQUEST)
  })

  it.each(VIEWS)('in %s, whatever the lens, the kind’s tile is worn; the tags’ words are what they were', (view) => {
    useUI.getState().setFactoryView(view)
    for (const lens of LENSES) {
      useUI.getState().setLens(lens)
      const look = connectorLook('toReviewer')
      expect(look.signs, lens).toEqual(PULL_REQUEST)
      expect(look.tags.map((tag) => tag.text), lens).toEqual(view === 'build' || lens === 'setup' ? ['pull request'] : [])
    }
  })

  it('follows the document: another outcome is another sign, and "any way" takes it off', () => {
    const ask = (on: string): void =>
      useDoc.getState().apply((draft) => {
        draft.edges.toMerged.factory = { ...draft.edges.toMerged.factory, on }
      })
    ask('rejected')
    expect(connectorLook('toMerged').signs?.when).toMatchObject({ outcome: 'rejected', glyph: 'run:cross', tone: 'bad' })
    ask('')
    expect(connectorLook('toMerged')).toBe(connectorLook('toAgent'))
  })

  it('in Basic no connector wears one', () => {
    useUI.setState({ appMode: 'basic' })
    for (const id of ['toMerged', 'toReviewer', 'askModel']) expect('signs' in connectorLook(id), id).toBe(false)
  })

  it('in a picture taken with the run left out none is worn, and it is back when the picture is taken', () => {
    hideRun(true)
    for (const id of ['toMerged', 'toReviewer']) expect('signs' in connectorLook(id), id).toBe(false)
    hideRun(false)
    expect(connectorLook('toMerged').signs).toEqual(APPROVED)
  })
})
