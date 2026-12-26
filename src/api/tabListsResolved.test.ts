import { describe, expect, it } from 'vitest'
import type { ID } from '../model/types'
import { observatory } from './testing/observatoryDrawing'
import { dealerBySeed } from './testing/pairsCounted'
import { resolveUiActions, UI_ACTION_TYPES, UiActionError } from './view'

/**
 * What the reader of view commands answers to the lists of a tab, held whole by a mark: lists of every kind of
 * view command, dealt by a seed, are read against an observatory whose diagrams lie one inside the other
 * (./testing/observatoryDrawing.ts), with each of its diagrams handed as the one on the stage and with none
 * handed. The mark counts the lists that were answered and those that were refused, and sums the letters of
 * every answer: the actions as they go to a tab, or the sentence of the refusal. A reader that answers one list
 * otherwise moves the mark.
 */

const SEED = 0x0b5e7a70
const LISTS = 600

const DRAWING = observatory()
const INNER: ID[] = Object.keys(DRAWING.diagrams!)
const EVERY_DIAGRAM = [DRAWING, ...Object.values(DRAWING.diagrams!)]

/** What a list may name a shape by: every id and every label of every diagram, the diagrams themselves, and a name that nothing bears. */
const SHAPE_NAMES = [...new Set([...EVERY_DIAGRAM.flatMap(({ nodes }) => Object.values(nodes).flatMap(({ id, label }) => [id, label])), ...Object.values(DRAWING.diagrams!).flatMap(({ id, name }) => [id, name]), 'Orrery'])]
/** What a list may name a layer by: every id and every name, and a name that no layer bears. */
const LAYER_NAMES = [...new Set([...EVERY_DIAGRAM.flatMap(({ layers }) => layers.flatMap(({ id, name }) => [id, name])), 'Attic'])]

type Deal = (below: number) => number
const one = <Name extends string>(deal: Deal, of: readonly Name[]): Name => of[deal(of.length)]

/** One view command of each kind that a tab is sent, with the names that it bears dealt. */
const OF_KIND: Record<(typeof UI_ACTION_TYPES)[number], (deal: Deal) => object> = {
  select: (deal) => ({ type: 'select', shapes: [one(deal, SHAPE_NAMES), one(deal, SHAPE_NAMES)] }),
  showOnly: (deal) => ({ type: 'showOnly', shapes: [one(deal, SHAPE_NAMES)] }),
  showAll: () => ({ type: 'showAll' }),
  focusLayers: (deal) => ({ type: 'focusLayers', layers: [one(deal, LAYER_NAMES)] }),
  raiseLayer: (deal) => ({ type: 'raiseLayer', do: 'raise', layer: one(deal, LAYER_NAMES) }),
  view: (deal) => (deal(2) === 0 ? { type: 'view', mode: '3d' } : { type: 'view', fit: [one(deal, SHAPE_NAMES)] }),
  openDiagram: (deal) => ({ type: 'openDiagram', shape: one(deal, SHAPE_NAMES), ...(deal(5) === 0 ? { tab: true } : {}) }),
  closeDiagram: () => ({ type: 'closeDiagram' }),
  openDrawing: () => ({ type: 'openDrawing', drawing: 'star-chart' }),
  open: () => ({ type: 'open', what: 'shortcuts' }),
  toast: () => ({ type: 'toast', message: 'The shutter is open' }),
  factory: () => ({ type: 'factory', mode: 'basic' }),
  playback: (deal) => ({ type: 'playback', do: 'pause', pick: one(deal, SHAPE_NAMES) }),
  breakpoint: (deal) => ({ type: 'breakpoint', do: 'set', shape: one(deal, SHAPE_NAMES) }),
  flow: () => ({ type: 'flow', do: 'pause' }),
  record: () => ({ type: 'record', do: 'start' }),
}

/** The kinds of a list that goes in and out and names nothing by the way: every second list is made of these, so that many lists are read to their end. */
const GOES = ['openDiagram', 'closeDiagram', 'closeDiagram', 'showAll', 'toast'] as const

/** The lists: one to six commands each; every second one of the kinds that go in and out, the others of all kinds. */
function listsDealt(): object[][] {
  const deal = dealerBySeed(SEED)
  return Array.from({ length: LISTS }, (_, k) => Array.from({ length: 1 + deal(6) }, () => OF_KIND[k % 2 === 0 ? one(deal, GOES) : one(deal, UI_ACTION_TYPES)](deal)))
}

/** What the reader answers to a list as the request of a tab asks it: the actions, or the sentence of its refusal. */
function answered(list: object[], options: { diagram?: ID | null }): { actions: string } | { refusal: string } {
  try {
    return { actions: JSON.stringify(resolveUiActions(DRAWING, list, options)) }
  } catch (error) {
    if (error instanceof UiActionError) return { refusal: error.message }
    throw error
  }
}

/** A sum over the letters of a text, carried on from the sum before it. */
const summed = (sum: number, text: string): number => [...text].reduce((carried, letter) => (Math.imul(carried, 31) + letter.codePointAt(0)!) >>> 0, sum)

describe('the lists of a tab, read against diagrams that lie one inside the other', () => {
  it('answers every dealt list with the same actions and the same sentences, with each diagram on the stage and with none handed', () => {
    const stages: Array<{ diagram?: ID | null }> = [{}, { diagram: null }, ...INNER.map((diagram) => ({ diagram }))]
    const mark = { answered: 0, refused: 0, letters: 0, sum: 0 }
    const kinds = new Set<string>()
    for (const list of listsDealt()) {
      for (const options of stages) {
        const said = answered(list, options)
        const text = 'actions' in said ? said.actions : said.refusal
        if ('actions' in said) {
          mark.answered += 1
          for (const { type } of JSON.parse(said.actions) as Array<{ type: string }>) kinds.add(type)
        } else mark.refused += 1
        mark.letters += text.length
        mark.sum = summed(mark.sum, text)
      }
    }
    expect([INNER, stages.length]).toEqual([['g1', 'g2', 'g3', 'cellar'], 6])
    expect([...kinds].sort()).toEqual([...UI_ACTION_TYPES].sort())
    expect(mark).toEqual({ answered: 975, refused: 2625, letters: 437486, sum: 3786696293 })
  })
})
