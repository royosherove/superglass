import { beforeEach, describe, expect, it } from 'vitest'
import { ROW } from '../../../aws'
import { loadSample } from '../../../samples'
import { afterEach } from 'vitest'
import { useDoc } from '../../../store/docStore'
import { startShell } from '../../../store/shellChoice'
import { useUI } from '../../../store/uiStore'
import { resetFolds } from '../../factory/build/panel/fieldParts'
import { STANDS_FOR_COMMAND, standsForCommands } from './commands'
import { openStandsFor } from './open'

const [command] = standsForCommands()
const unavailable = () => (typeof command.meta?.unavailable === 'function' ? command.meta.unavailable() : command.meta?.unavailable)

beforeEach(() => {
  useDoc.getState().setDocument(loadSample('agentcore-on-aws')!)
  useUI.setState({ appMode: 'factory', sidePanel: 'view' })
  useUI.getState().select({ nodeIds: [], edgeIds: [] })
  resetFolds()
})

describe('the command "Say what this shape stands for in AWS…"', () => {
  it('is one command with no chord, titled by the words a person would type', () => {
    expect(standsForCommands().map((def) => [def.id, def.title, def.keys])).toEqual([[STANDS_FOR_COMMAND, 'Say what this shape stands for in AWS…', undefined]])
  })

  it('goes to the row of the one selected shape: the shape stays selected and the Design tab comes forward', () => {
    const [shape] = Object.keys(useDoc.getState().doc.nodes)
    useUI.getState().select({ nodeIds: [shape], edgeIds: [] })
    expect(command.enabled?.()).toBe(true)
    command.run()
    expect(useUI.getState().sidePanel).toBe('design')
    expect(useUI.getState().selection.nodeIds).toEqual([shape])
  })

  it('says to select one shape where none or several are selected, and that it is AI factory\'s in Basic', () => {
    expect(command.enabled?.()).toBe(false)
    expect(unavailable()).toBe(ROW.selectOne)
    useUI.getState().select({ nodeIds: Object.keys(useDoc.getState().doc.nodes).slice(0, 2), edgeIds: [] })
    expect(unavailable()).toBe(ROW.selectOne)
    useUI.setState({ appMode: 'basic' })
    expect(command.enabled?.()).toBe(false)
    expect(unavailable()).not.toBe(ROW.selectOne)
  })
})

describe('the same deed where the side panel’s two parts are closed', () => {
  const CLOSED = { layers: false, inspector: false }
  const side = () => [useUI.getState().sidePanel, useUI.getState().panels]
  /** One shape selected, and the panel closed as a person's hide or the simple UI leaves it. */
  function oneShape(): string {
    const [shape] = Object.keys(useDoc.getState().doc.nodes)
    useUI.getState().select({ nodeIds: [shape], edgeIds: [] })
    useUI.setState({ panels: CLOSED, sidePanel: 'design' })
    return shape
  }
  afterEach(() => {
    startShell(null)
    useUI.setState({ panels: { layers: true, inspector: true } })
  })

  it('in the simple UI (UI-v2) brings the properties, in which the row stands', () => {
    startShell('lean')
    oneShape()
    command.run()
    expect(side()).toEqual(['design', { layers: false, inspector: true }])
  })

  it('in the classic UI lays Design and switches no part on, and in Basic selects the shape alone, as it always did (a guard)', () => {
    const shape = oneShape()
    command.run()
    expect(side()).toEqual(['design', CLOSED])
    startShell('lean')
    useUI.setState({ appMode: 'basic', sidePanel: 'agent' })
    openStandsFor(shape)
    expect(side()).toEqual(['agent', CLOSED])
  })
})
