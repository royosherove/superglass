import { describe, expect, it } from 'vitest'
import type { LoopTrip } from '../../geometry/homeLoopArch'
import type { LookAsked } from '../../look/palette'
import type { Shown } from '../../startEnd/flag/choice'
import { SHOWN } from '../../startEnd/flag/choice'
import { LOOK_NAMES } from '../look/words'
import { CARD_STAYS } from '../whatIs/staysFor'
import type { CardStay } from '../whatIs/staysFor'
import { CARD_APPEARS } from './cardAppearsChoices'
import type { CardAppears } from './cardAppearsChoices'
import { closedLine, onLineOf } from './closedLine'
import type { SaidValue } from './closedLine'
import { LAYER_NAMES_ON_LINE } from './layerNameChoices'
import { LOOP_ARCH_TRIPS } from './loopArchChoices'
import { SHEET_FITS } from './sheetFitChoices'
import type { SheetFit } from './sheetFitChoices'

/**
 * What a closed line of Settings says: the words of every value of the settings that Settings itself names, to
 * the letter (those of the mouse stand with the pointer's words, src/pointer), and the one function that makes a
 * line of them.
 */

/** A setting at the value that the app opens with, and one that differs from it. */
const usual = (words: string): SaidValue => ({ words, usual: true })
const differs = (words: string): SaidValue => ({ words, usual: false })

describe('the words of a value on a closed line', () => {
  it('say every time and every place of the card: the label of the list, and shorter words where the label is long', () => {
    const times: Record<CardStay, string> = { half: 'Half a second', one: '1 second', two: '2 seconds', five: '5 seconds', untilMovedOn: 'Until I move on' }
    expect(CARD_STAYS.map(({ value }) => onLineOf(CARD_STAYS, value))).toEqual(CARD_STAYS.map(({ value }) => times[value]))
    const places: Record<CardAppears, string> = { corner: 'In the corner', beside: 'Beside the shape' }
    expect(CARD_APPEARS.map(({ value }) => onLineOf(CARD_APPEARS, value))).toEqual(CARD_APPEARS.map(({ value }) => places[value]))
  })

  it('say every value of the three settings of the 3D view with what it is a value of', () => {
    const names: Record<Shown, string> = { always: 'Layer names shown', never: 'Layer names hidden' }
    expect(SHOWN.map(({ value }) => LAYER_NAMES_ON_LINE[value])).toEqual(SHOWN.map(({ value }) => names[value]))
    const fits: Record<SheetFit, string> = { own: 'Sheets fit their shapes', whole: 'Sheets fit the drawing' }
    expect(SHEET_FITS.map(({ value }) => onLineOf(SHEET_FITS, value))).toEqual(SHEET_FITS.map(({ value }) => fits[value]))
    const trips: Record<LoopTrip, string> = { wayOut: 'Arch on the way out', wayBack: 'Arch on the way back' }
    expect(LOOP_ARCH_TRIPS.map(({ value }) => onLineOf(LOOP_ARCH_TRIPS, value))).toEqual(LOOP_ARCH_TRIPS.map(({ value }) => trips[value]))
  })

  it('say every look by its name in the list', () => {
    const looks: Record<LookAsked, string> = { none: 'As drawn', dark: 'Dark', neon: 'Neon' }
    expect(LOOK_NAMES).toEqual(looks)
  })
})

describe('the line of the settings behind a closed line', () => {
  it.each<[string, SaidValue[]]>([
    ['Drag pans, scroll zooms', [usual('Drag pans'), usual('Scroll zooms')]],
    ['Drag selects, scroll zooms', [differs('Drag selects'), usual('Scroll zooms')]],
    ['Scroll pans, drag pans', [usual('Drag pans'), differs('Scroll pans')]],
    ['Track pad pans, drag pans', [usual('Drag pans'), differs('Track pad pans')]],
    ['Drag rotates, track pad pans', [differs('Drag rotates'), differs('Track pad pans')]],
    ['1 second, in the corner', [usual('1 second'), usual('In the corner')]],
    ['5 seconds, in the corner', [differs('5 seconds'), usual('In the corner')]],
    ['Beside the shape, 1 second', [usual('1 second'), differs('Beside the shape')]],
    ['Until I move on, beside the shape', [differs('Until I move on'), differs('Beside the shape')]],
    ['Layer names shown, sheets fit their shapes', [usual('Layer names shown'), usual('Sheets fit their shapes'), usual('Arch on the way out')]],
    ['Sheets fit the drawing, layer names shown', [usual('Layer names shown'), differs('Sheets fit the drawing'), usual('Arch on the way out')]],
    ['Arch on the way back, layer names shown', [usual('Layer names shown'), usual('Sheets fit their shapes'), differs('Arch on the way back')]],
    ['Sheets fit the drawing, arch on the way back', [usual('Layer names shown'), differs('Sheets fit the drawing'), differs('Arch on the way back')]],
    ['Layer names hidden, sheets fit the drawing', [differs('Layer names hidden'), differs('Sheets fit the drawing'), differs('Arch on the way back')]],
    ['As drawn, text on shapes 15', [usual('As drawn'), usual('Text on shapes 15'), usual('Text on lines 13')]],
    ['Dark, text on shapes 15', [differs('Dark'), usual('Text on shapes 15'), usual('Text on lines 13')]],
    ['Text on shapes 18, as drawn', [usual('As drawn'), differs('Text on shapes 18'), usual('Text on lines 13')]],
    ['Text on lines 16, as drawn', [usual('As drawn'), usual('Text on shapes 15'), differs('Text on lines 16')]],
    ['Text on shapes 18, text on lines 16', [usual('As drawn'), differs('Text on shapes 18'), differs('Text on lines 16')]],
  ])('says “%s”: those that differ from what the app opens with first, then the usual ones, in the order of their rows, two at the most', (line, values) => {
    expect(closedLine(values)).toBe(line)
  })

  it('says one setting alone with a capital, and nothing where there is none', () => {
    expect([closedLine([usual('as drawn')]), closedLine([])]).toEqual(['As drawn', ''])
  })
})
