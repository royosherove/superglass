// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { keepShown } from '../commands/context'
import { useDoc } from './docStore'
import { startStoreSync } from './sync'
import { useUI } from './uiStore'

/**
 * Who holds "show only" (docs/design/ai-factory-spec.md, 5.1 and 6.6) when a shape only JOINS the set: the
 * holder stays. A story that brings parts onto the stage goes on doing so after a shape was drawn in between.
 */

const doc = () => useDoc.getState()
const ui = () => useUI.getState()
let stop: () => void

beforeEach(() => {
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, shownNodeIds: null, shownBy: null })
  doc().newDocument('Shown by')
  stop = startStoreSync()
})
afterEach(() => {
  stop()
  useUI.setState({ shownNodeIds: null, shownBy: null })
})

describe('a shape that joins the shown set', () => {
  it('made by hand while a story holds the set: it is on the stage, and the set is still the story’s', () => {
    const layerId = doc().doc.layers[0].id
    const a = doc().addNode({ layerId })
    ui().showOnly([a], 'story')
    const made = doc().addNode({ layerId })
    keepShown([made])
    expect(ui().shownNodeIds).toEqual([a, made])
    expect(ui().shownBy).toBe('story')
  })

  it('made by hand while a person holds the set: still the person’s', () => {
    const layerId = doc().doc.layers[0].id
    const a = doc().addNode({ layerId })
    ui().showOnly([a])
    const made = doc().addNode({ layerId })
    keepShown([made])
    expect(ui().shownNodeIds).toEqual([a, made])
    expect(ui().shownBy).toBe('person')
  })

  it('changes nothing while everything is shown', () => {
    const layerId = doc().doc.layers[0].id
    const made = doc().addNode({ layerId })
    keepShown([made])
    expect(ui().shownNodeIds).toBeNull()
    expect(ui().shownBy).toBeNull()
  })
})
