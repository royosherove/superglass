// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { registerShapeTheme } from '../../../art/registry'
import type { Extension } from '../../../extend/format'
import { setKnown } from '../../../extend/known'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { awayNotice } from './away'
import { forgetAwayNotices, holdAwayNotice, startAwayTelling } from './awayTelling'

/**
 * A person is told once that Icon tiles stand in for the pictures of a set
 * that is away.
 */

const LOOK = { id: 'x-look', name: 'Look', description: 'A set from outside.' }
const kept = (accepted: boolean, on: boolean): Extension =>
  ({ format: 'superglass-extension', version: 1, id: 'x-look', kind: 'icons', contract: 1, name: 'Look', about: 'A set.', by: 'agent', made: '', changed: '', accepted, on, content: { pictures: {} } })
/** The tick after which a notice that nobody holds is said. */
const aTick = async (): Promise<void> => {
  await Promise.resolve()
  await Promise.resolve()
}

beforeAll(startAwayTelling)
afterEach(() => setKnown([]))

describe('the notice that Icon tiles stand in', () => {
  const inSet = (id: string, shapeTheme: string) => {
    const doc = loadSample('ticket-to-pull-request')!
    return { ...doc, id, settings: { ...doc.settings, shapeTheme } }
  }
  /** Everything that was said since the test began: a toast goes by itself after a few seconds. */
  let heard: string[] = []
  let stop = () => {}
  const said = (): string[] => heard

  beforeEach(() => {
    useDoc.getState().setDocument(inSet('at-rest', 'tiles'))
    forgetAwayNotices()
    useUI.setState({ toasts: [] })
    heard = []
    const seen = new Set<number>()
    stop = useUI.subscribe((state) => {
      for (const toast of state.toasts) {
        if (seen.has(toast.id)) continue
        seen.add(toast.id)
        heard.push(toast.message)
      }
    })
  })
  afterEach(() => {
    stop()
    useDoc.getState().setDocument(inSet('at-rest', 'tiles'))
    forgetAwayNotices()
  })

  it('says what a diagram is drawn in and what stands in, in the shelf\'s words where the shelf knows the set', () => {
    expect(awayNotice(inSet('d1', 'tiles'))).toBeNull()
    expect(awayNotice(inSet('d1', 'no-such-theme'))).toBeNull()
    expect(awayNotice(inSet('d1', 'x-look'))).toBe('This diagram is drawn in the icon set "x-look", which is not in this app: Icon tiles stand in. It comes back when the pack "look" is installed (Settings, Packs) or it is added as an icon set (File, Extensions).')
    setKnown([{ id: 'x-look', extension: kept(true, false) }])
    expect(awayNotice(inSet('d1', 'x-look'))).toBe(
      'This diagram is drawn in the icon set "Look", which is switched off: Icon tiles stand in. File, Extensions switches it on.',
    )
    const giveBack = registerShapeTheme(LOOK, {})
    expect(awayNotice(inSet('d1', 'x-look'))).toBeNull()
    giveBack()
  })

  it('is said once for a diagram, a tick after its set is found away, and never of a set that is there', async () => {
    useDoc.getState().setDocument(inSet('notice-1', 'tiles'))
    await aTick()
    expect(said()).toEqual([])

    useDoc.getState().setDocument(inSet('notice-1', 'x-look'))
    expect(said()).toEqual([])
    await aTick()
    expect(said()).toEqual(['This diagram is drawn in the icon set "x-look", which is not in this app: Icon tiles stand in. It comes back when the pack "look" is installed (Settings, Packs) or it is added as an icon set (File, Extensions).'])

    // An edit, and the same diagram opened again: nothing more is said.
    useDoc.getState().updateSettings({ gridSize: 25 })
    useDoc.getState().setDocument(inSet('notice-1', 'x-look'))
    await aTick()
    expect(said()).toHaveLength(1)

    // Another diagram in the set is told of once too (the first sentence has gone by then).
    useUI.setState({ toasts: [] })
    useDoc.getState().setDocument(inSet('notice-2', 'x-look'))
    await aTick()
    expect(said()).toHaveLength(2)
  })

  it('is taken down the moment it is no longer true: the set comes while the sentence is still on the page', async () => {
    useDoc.getState().setDocument(inSet('notice-back', 'x-look'))
    await aTick()
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['This diagram is drawn in the icon set "x-look", which is not in this app: Icon tiles stand in. It comes back when the pack "look" is installed (Settings, Packs) or it is added as an icon set (File, Extensions).'])
    const giveBack = registerShapeTheme(LOOK, {})
    expect(useUI.getState().toasts).toEqual([])
    giveBack()
  })

  it('is not said of a set that is given back and taken in again in one tick (a change)', async () => {
    let giveBack = registerShapeTheme(LOOK, {})
    useDoc.getState().setDocument(inSet('notice-3', 'x-look'))
    giveBack()
    giveBack = registerShapeTheme({ ...LOOK, name: 'Look 2' }, {})
    await aTick()
    expect(said()).toEqual([])

    // Switched off for good: said.
    giveBack()
    await aTick()
    expect(said()).toHaveLength(1)
  })

  it('waits for whoever holds it (the tab\'s start, until the first taking is over), and then says it at once', async () => {
    let over = () => {}
    holdAwayNotice(new Promise<void>((resolve) => (over = resolve)))
    useDoc.getState().setDocument(inSet('notice-4', 'x-look'))
    await aTick()
    expect(said()).toEqual([])
    over()
    await aTick()
    expect(said()).toHaveLength(1)
  })

  it('is not said when the set came before the first taking was over', async () => {
    let over = () => {}
    holdAwayNotice(new Promise<void>((resolve) => (over = resolve)))
    useDoc.getState().setDocument(inSet('notice-5', 'x-look'))
    const giveBack = registerShapeTheme(LOOK, {})
    over()
    await aTick()
    expect(said()).toEqual([])
    giveBack()
  })
})
