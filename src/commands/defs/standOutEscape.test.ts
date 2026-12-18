// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { runCommand } from '../registry'
import { registerAllCommands } from './index'

/** Escape ends what stands out for a while: after the selection, before "show only". */

const startUi = useUI.getState()
const startDoc = useDoc.getState()
const shapes = () => Object.keys(useDoc.getState().doc.nodes)

beforeEach(() => {
  const doc = applyOps(createDocument('Stand out'), [
    { op: 'addShape', concept: 'database', label: 'Orders DB' },
    { op: 'addShape', concept: 'database', label: 'Archive' },
  ]).doc
  useDoc.setState((s) => ({ doc, past: [], future: [], revision: s.revision + 1 }))
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, shownNodeIds: null, shownBy: null, standOut: null, asideLayerIds: [], toasts: [] })
  registerAllCommands()
})

afterEach(() => {
  useUI.setState(startUi, true)
  useDoc.setState(startDoc, true)
})

describe('Escape, while some shapes stand out', () => {
  it('ends it with one press, and says nothing', () => {
    useUI.getState().setStandOut({ nodeIds: [shapes()[0]], edgeIds: [] })
    runCommand('tool.cancel')
    expect(useUI.getState().standOut).toBeNull()
    expect(useUI.getState().toasts).toEqual([])
  })

  it('lets go of the selection first, and keeps "show only" for the press after', () => {
    const [first] = shapes()
    useUI.getState().showOnly([first])
    useUI.getState().setStandOut({ nodeIds: [first], edgeIds: [] })
    useUI.getState().select({ nodeIds: [first] })
    runCommand('tool.cancel')
    expect(useUI.getState().selection.nodeIds).toEqual([])
    expect(useUI.getState().standOut).not.toBeNull()
    runCommand('tool.cancel')
    expect(useUI.getState().standOut).toBeNull()
    expect(useUI.getState().shownNodeIds).toEqual([first])
    runCommand('tool.cancel')
    expect(useUI.getState().shownNodeIds).toBeNull()
  })
})
