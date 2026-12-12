// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { isUnknownSet, lookArtwork, registerShapeTheme } from '../../../art/registry'
import type { Extension } from '../../../extend/format'
import { setKnown } from '../../../extend/known'
import { applyShapeTheme } from '../../../model/themes'
import type { ArchDocument } from '../../../model/types'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { startIconSets } from './start'
import { KEPT_SIZES } from './stepTelling'

/**
 * The page's start for icon sets: the one sentence of a step out of a set this app does not have,
 * and the shelf's sets that nobody draws, kept at rest from the first one on.
 */

const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const drawnIn = (set: string, id: string): ArchDocument => ({ ...applyShapeTheme(loadSample('ticket-to-pull-request')!, set), id })

beforeAll(() => startIconSets(Promise.resolve()))
beforeEach(() => useUI.setState({ toasts: [] }))
afterEach(() => {
  setKnown([])
  useDoc.getState().setDocument(loadSample('tiny')!)
})

describe('a step to another shape theme out of a set this app does not have', () => {
  it('is said in one sentence, once; the way back by undo says nothing more', () => {
    useDoc.getState().setDocument(drawnIn('x-start-elsewhere', 'step-1'))
    useUI.setState({ toasts: [] })
    useDoc.getState().setShapeTheme('notation')
    expect(said().filter((sentence) => sentence === KEPT_SIZES)).toHaveLength(1)

    useUI.setState({ toasts: [] })
    useDoc.getState().undo()
    expect(useDoc.getState().doc.settings.shapeTheme).toBe('x-start-elsewhere')
    expect(said()).not.toContain(KEPT_SIZES)
  })

  it('is not said of a set that is there, of one that rests, nor of a built-in set', () => {
    const giveBack = registerShapeTheme({ id: 'x-start-known', name: 'Known', description: '' }, {})
    useDoc.getState().setDocument(drawnIn('x-start-known', 'step-2'))
    useDoc.getState().setShapeTheme('notation')
    useDoc.getState().undo()
    giveBack()
    useDoc.getState().setShapeTheme('notation')
    useDoc.getState().setShapeTheme('tiles')
    expect(said()).not.toContain(KEPT_SIZES)
  })
})

describe('the shelf\'s sets that nobody draws', () => {
  it('are laid at rest with the first one the shelf holds: a switched-off set is known to this page without ever having been drawn in it', async () => {
    const id = 'x-start-off'
    const off: Extension = {
      format: 'superglass-extension', version: 1, id, kind: 'icons', contract: 1, name: 'Off', about: 'A set.', by: 'person', made: '', changed: '', accepted: true, on: false,
      content: { pictures: {}, grammar: { paper: '#0b6b3a', ink: '#ffffff', pen: 2, dash: false, corner: 6, frames: {}, sign: 'glyph' } },
    }
    expect(isUnknownSet(id)).toBe(true)
    setKnown([{ id, extension: off }])
    // What keeps the sets at rest brings the grammar, and is loaded with the first such set.
    await expect.poll(() => isUnknownSet(id), { timeout: 10_000 }).toBe(false)
    expect(lookArtwork(`${id}/inbox`)?.bodyFill).toBe('#0b6b3a')
  })
})
