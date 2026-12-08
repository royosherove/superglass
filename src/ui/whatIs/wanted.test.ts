// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { between, onStage } from '../lineCard/testing/lines'
import { lineCardWanted } from './wanted'

/**
 * Which connector's card the pointer has asked for, where that card shows the connector's two ends: what the
 * stage asks before it says where an end leads in a tooltip of its own.
 */

const pointAt = (edgeId: string | null) => useUI.getState().setHovered({ nodeId: null, edgeId })

beforeEach(() => {
  onStage(ticketToPullRequest())
  useUI.setState({ tool: 'select', gesture: null, editing: null, dialog: null, exporting: false, diagramTransition: null, selection: { nodeIds: [], edgeIds: [] } })
})
afterEach(() => {
  pointAt(null)
  useUI.setState({ appMode: 'factory', tool: 'select' })
  useDoc.setState({ doc: createDocument() })
})

describe('the connector whose card the pointer has asked for', () => {
  it('is the connector the pointer is on, in AI factory', () => {
    const { id } = between('CI pipeline', 'Coding agent')
    pointAt(id)

    expect(lineCardWanted()).toBe(id)
  })

  it('is none with the pointer on no connector, none with another tool in hand, none in Basic: there the stage says its own words', () => {
    const { id } = between('CI pipeline', 'Coding agent')
    expect(lineCardWanted()).toBeNull()

    pointAt(id)
    useUI.setState({ tool: 'connect' })
    expect(lineCardWanted()).toBeNull()

    useUI.setState({ tool: 'select', appMode: 'basic' })
    expect(lineCardWanted()).toBeNull()
  })

  it('is none in Basic for a connector that shows an explanation: that card shows no ends', () => {
    const { id } = between('CI pipeline', 'Coding agent')
    useDoc.getState().explain([], [id], { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'Tries again.' }] }] })
    useUI.setState({ appMode: 'basic' })
    pointAt(id)

    expect(lineCardWanted()).toBeNull()
  })
})
