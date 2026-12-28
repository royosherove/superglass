import { describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { readScript } from './takeScript'
import { LONGEST_NAME, resolveUiActions, UiActionError } from './view'

/**
 * The field `cut` of the view action `focusLayers`, as the server reads it: one layer by its id or its name, or
 * null, alone in its action; and the script of a film, which takes the action without it.
 */

/** A lighthouse, bottom to top: Rock, Stair, Lamp, and two layers that are both called Gallery. */
const DOC: ArchDocument = (() => {
  const doc = createDocument('Lighthouse')
  doc.layers = [createLayer('Rock', 0, 'rock'), createLayer('Stair', 1, 'stair'), createLayer('Lamp', 2, 'lamp'), createLayer('Gallery', 3, 'g1'), createLayer('Gallery', 4, 'g2')]
  doc.groundLayerId = 'rock'
  return doc
})()

const resolved = (...actions: unknown[]): unknown[] => resolveUiActions(DOC, actions)

function refused(action: Record<string, unknown>): string {
  try {
    resolveUiActions(DOC, [{ type: 'focusLayers', ...action }])
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

describe('focusLayers with cut', () => {
  it.each([
    ['its id', 'stair'],
    ['its name', 'Stair'],
    ['its name in other letters', ' stair '],
  ])('takes one layer by %s, and hands on its id alone', (_how, cut) => {
    expect(resolved({ type: 'focusLayers', cut })).toEqual([{ type: 'focusLayers', cut: 'stair' }])
  })

  it('takes null to take the cut away, and evenPresenting beside either', () => {
    expect(resolved({ type: 'focusLayers', cut: null }, { type: 'focusLayers', cut: null, evenPresenting: true }, { type: 'focusLayers', cut: 'Lamp', evenPresenting: true })).toEqual([
      { type: 'focusLayers', cut: null },
      { type: 'focusLayers', cut: null, evenPresenting: true },
      { type: 'focusLayers', cut: 'lamp', evenPresenting: true },
    ])
  })

  it.each([
    ['layers', []],
    ['hide', ['Lamp']],
    ['show', ['Lamp']],
  ])('is refused beside %s in one sentence, and two actions of one list do both', (beside, value) => {
    for (const cut of ['stair', null]) expect(refused({ cut, [beside]: value })).toContain(`"cut" stands alone in its action, so it was not taken beside "${beside}": send two actions in one list to do both.`)
    expect(resolved({ type: 'focusLayers', cut: 'stair' }, { type: 'focusLayers', [beside]: value })).toHaveLength(2)
  })

  it.each([
    ['a list', ['stair'], 'a list'],
    ['a number', 2, '2'],
    ['true', true, 'true'],
    ['an empty text', '', '""'],
  ])('%s in its place is refused with what is taken', (_name, cut, said) => {
    expect(refused({ cut })).toContain(`"cut" needs the name of one layer, or its id, or null to take the cut away, not ${said}.`)
  })

  it('refuses a name that several layers bear with their ids, and takes the id of one of them', () => {
    expect(refused({ cut: 'Gallery' })).toContain('"cut" "Gallery" is ambiguous: 2 layers in the diagram have that name (top first: g2, g1). Use the id of the layer that is meant.')
    expect(resolved({ type: 'focusLayers', cut: 'g1' })).toEqual([{ type: 'focusLayers', cut: 'g1' }])
  })

  it('refuses a layer that is not there with the layers that are, and a name past the bound of a name', () => {
    expect(refused({ cut: 'Cellar' })).toContain('"cut": "Cellar" is not the id or the name of a layer in the diagram. Layers there, top first: ')
    expect(refused({ cut: '__proto__' })).toContain('is not the id or the name of a layer')
    expect(refused({ cut: 'q'.repeat(LONGEST_NAME + 1) })).toMatch(/^.*"cut"/)
    expect(refused({ cut: 'q'.repeat(LONGEST_NAME + 1) }).length).toBeLessThan(300)
  })

  it('leaves the action without it as it was', () => {
    for (const action of [{ layers: [] }, { layers: ['lamp'] }, { hide: ['lamp'] }, { show: ['lamp'] }, { layers: ['rock'], hide: ['lamp'], show: ['stair'] }]) {
      expect(resolved({ type: 'focusLayers', ...action })).toEqual([{ type: 'focusLayers', ...action }])
    }
  })
})

describe('the script of a film', () => {
  const film = (action: Record<string, unknown>): unknown => readScript(DOC, [{ at: 0, actions: [{ type: 'showAll' }] }, { at: 1, actions: [action] }], { gif: false })

  it.each([['a layer', 'stair'], ['null', null]])('refuses cut with %s in one sentence', (_name, cut) => {
    expect(film({ type: 'focusLayers', cut })).toEqual({
      refused: 'steps[1]: actions[0] (focusLayers): "cut" cuts the stack on a page that a person looks at, and a film does not hold a cut: hide the layers above with "hide" instead.',
    })
  })

  it('takes a focus and a hide of layers as before', () => {
    for (const action of [{ type: 'focusLayers', layers: ['Lamp'] }, { type: 'focusLayers', hide: ['Lamp'] }]) expect(film(action)).toMatchObject({ steps: [{}, { actions: resolved(action) }] })
  })
})
