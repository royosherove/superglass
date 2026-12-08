// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toasts } from '../../commands/defs/testkit'
import { getCommand, shortcutLabel } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { cannotHighlight } from '../../visited/words'
import { atRest } from '../visited/testkit'
import { goOutside } from './goOutside'
import { goBack as back, goIn, IN, insidePage } from './outsideTestkit'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * What a going out of a diagram says. A file of its own: "the first going since the page was loaded" is the
 * first of this file, so the cases stand in the order they are told in.
 */

const said = () => document.querySelector('[data-testid="inside-left-status"]')?.textContent ?? ''

beforeEach(insidePage)

describe('what the going says', () => {
  it('the first going after the page is loaded shows the way back with its chord; a later one is silent, but one whose press travelled', async () => {
    const message = `At Route. ${getCommand('visited.back')!.title} returns inside (${shortcutLabel('visited.back')}).`
    await goIn('c')
    goOutside(IN)
    await atRest()
    expect(toasts()).toEqual([message])

    useUI.setState({ toasts: [] })
    await back()
    goOutside(IN)
    await atRest()
    expect(toasts()).toEqual([])

    await back()
    const up = { clientX: 10, clientY: 10, timeStamp: 0, target: document.body }
    goOutside(IN, undefined, up, true)
    await atRest()
    expect(toasts()).toEqual([message])
  })

  it('the screen reader hears once what was left and where the person stands, the way back by its command’s name', async () => {
    await goIn('c')
    goOutside(IN)
    await atRest()
    expect(said()).toBe(`Left “Inside Client”. At Route, in “Test diagram”. ${getCommand('visited.back')!.title} returns.`)
  })

  it('a shape outside on a layer whose eye is closed: the going is made, nothing is lit, and the visited places’ own sentence says why', async () => {
    await goIn('c')
    useDoc.getState().apply((draft) => {
      for (const layer of draft.trail![0].layers) layer.visible = false
    })
    expect(goOutside(IN)).toBe(true)
    await atRest()
    const { doc } = useDoc.getState()
    expect(useUI.getState().selection.nodeIds).toEqual([])
    expect(toasts().at(-1)).toBe(cannotHighlight({ drawing: doc.id, way: [], nodeIds: ['b'], edgeIds: [], said: 'Route' }, doc, 'hidden'))
  })

  it('where no shape of the inside can be lit, the screen reader hears that the way back will not return, as the message says', async () => {
    await goIn('c')
    useDoc.getState().apply((draft) => {
      for (const layer of draft.layers) layer.locked = true
    })
    goOutside(IN)
    await atRest()
    expect(said()).toBe(`Left “Inside Client”. At Route, in “Test diagram”. ${getCommand('visited.back')!.title} will not return inside: nothing there can be lit.`)
  })
})
