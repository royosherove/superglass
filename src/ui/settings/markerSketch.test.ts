import { describe, expect, it } from 'vitest'
import { APPEARS, DEFAULT_MARKER, PULSES, SIZES } from '../../hereMarker/choice'
import type { Appears, Pulses } from '../../hereMarker/choice'
import { HOP_MS, HOP_PX, HOPS } from '../../hereMarker/place'
import { CARD_SKETCH } from './cardSketch'
import { MARKER_SKETCH, markerBox, markerPlayMs, markerSketch, markerStill, SHAPES } from './markerSketch'

/** Every tenth of a hundredth of a play, from its first moment to just before its last. */
const MOMENTS = Array.from({ length: 1000 }, (_, k) => k / 1000)
const PAIRS = PULSES.flatMap((pulses) => APPEARS.map((appears) => [pulses, appears] as [Pulses, Appears]))

const play = (pulses: Pulses, appears: Appears, shown = DEFAULT_MARKER.shown) => MOMENTS.map((moment) => markerSketch({ shown, pulses, appears }, moment))
/** How often the marker reaches the top of a hop in a play. */
const hopsOf = (lifts: number[]): number => lifts.filter((lift, k) => lift > HOP_PX * 0.95 && !(lifts[k - 1] > HOP_PX * 0.95)).length
const liftsOf = (pulses: Pulses, appears: Appears): number[] => play(pulses, appears).map(({ marker }) => marker?.lift ?? 0)
/** Whether a place lies on a shape of the picture. */
const onShape = ([x, y]: readonly [number, number], which: 0 | 1): boolean => x >= SHAPES[which].x && x <= SHAPES[which].x + SHAPES[which].width && y >= SHAPES[which].y && y <= SHAPES[which].y + SHAPES[which].height

describe('the marker at a moment of its play in the picture of Settings', () => {
  it('the picture is as wide as the picture of the card and no higher than 112', () => {
    expect(MARKER_SKETCH.width).toBe(CARD_SKETCH.width)
    expect(MARKER_SKETCH.height).toBeLessThanOrEqual(112)
  })

  it.each(APPEARS)('pulses "When it arrives", appears %s: the marker hops as often as a marker that comes to an item, then stands for the rest of the play', (appears) => {
    const lifts = liftsOf('arriving', appears)
    expect(hopsOf(lifts)).toBe(HOPS)
    const hopsEnd = Math.ceil((markerStill(appears) * MOMENTS.length))
    expect(lifts.slice(hopsEnd + 1).every((lift) => lift === 0)).toBe(true)
    expect(MOMENTS.length - hopsEnd).toBeGreaterThan(MOMENTS.length / 5)
  })

  it.each(APPEARS)('pulses "Always", appears %s: the marker hops on to the last moment of the play', (appears) => {
    const lifts = liftsOf('showing', appears)
    expect(hopsOf(lifts)).toBeGreaterThan(HOPS)
    const halfAHop = HOP_MS / 2 / markerPlayMs(appears)
    expect(markerSketch({ ...DEFAULT_MARKER, pulses: 'showing', appears }, 1 - halfAHop).marker?.lift).toBeCloseTo(HOP_PX, 5)
  })

  it.each(APPEARS)('pulses "Never", appears %s: the marker comes and stands', (appears) => {
    const stands = play('off', appears).filter(({ marker }) => marker)
    expect(stands.length).toBeGreaterThan(MOMENTS.length / 2)
    expect(hopsOf(liftsOf('off', appears))).toBe(0)
    expect(stands.every(({ marker }) => marker!.lift === 0)).toBe(true)
  })

  it.each(PULSES)('appears "On every selection", pulses %s: the pointer comes to the left shape and selects it, and the marker comes to that shape; no marker stands before', (pulses) => {
    const moments = play(pulses, 'selecting')
    const first = moments.findIndex(({ selected }) => selected !== null)
    expect(first).toBeGreaterThan(0)
    expect(moments.slice(0, first).every(({ marker }) => marker === null)).toBe(true)
    expect(onShape(moments[first].pointer, 0)).toBe(true)
    expect(moments.slice(first).every(({ selected, marker }) => selected === 0 && marker?.over === 0)).toBe(true)
  })

  it.each(PULSES)('appears "After going to an item", pulses %s: the shape that the pointer selects gets no marker; the pointer leaves, the selection goes on to the other shape with no pointer on it, and the marker comes there', (pulses) => {
    const moments = play(pulses, 'going')
    const [first, goesOn] = [moments.findIndex(({ selected }) => selected === 0), moments.findIndex(({ selected }) => selected === 1)]
    expect(first).toBeGreaterThan(0)
    expect(goesOn).toBeGreaterThan(first)
    expect(onShape(moments[first].pointer, 0)).toBe(true)
    expect(moments.slice(0, goesOn).every(({ marker }) => marker === null)).toBe(true)
    expect(moments.slice(goesOn).every(({ selected, marker, pointer }) => selected === 1 && marker?.over === 1 && !onShape(pointer, 0) && !onShape(pointer, 1))).toBe(true)
  })

  it.each(PAIRS)('pulses %s, appears %s: while the marker is not shown no marker stands at any moment, and the still moment is a selected shape', (pulses, appears) => {
    expect(play(pulses, appears, 'never').every(({ marker }) => marker === null)).toBe(true)
    expect(markerSketch({ shown: 'never', pulses, appears }, markerStill(appears)).selected).not.toBeNull()
  })

  it.each(PAIRS)('pulses %s, appears %s: at the still moment the marker stands, not lifted, over the selected shape', (pulses, appears) => {
    const { selected, marker } = markerSketch({ ...DEFAULT_MARKER, pulses, appears }, markerStill(appears))
    expect(marker?.over).toBe(selected)
    expect(marker?.lift).toBeCloseTo(0, 6)
  })

  it.each(PAIRS)('pulses %s, appears %s: the play ends where it began: nothing selected, no marker, the pointer on the bare canvas', (pulses, appears) => {
    const [begins, ends] = [0, 1].map((moment) => markerSketch({ ...DEFAULT_MARKER, pulses, appears }, moment))
    expect(ends).toEqual(begins)
    expect([begins.selected, begins.marker, onShape(begins.pointer, 0), onShape(begins.pointer, 1)]).toEqual([null, null, false, false])
  })

  it.each(SIZES.flatMap((size) => ([0, 1] as const).map((over) => [size, over] as const)))('a %s marker over shape %i lies whole inside the picture at the top of a hop, and its tip is over the shape that bears it', (size, over) => {
    const [atTop, stands] = [markerBox(size, over, HOP_PX), markerBox(size, over, 0)]
    expect(atTop.x).toBeGreaterThanOrEqual(0)
    expect(atTop.y).toBeGreaterThanOrEqual(0)
    expect(atTop.x + atTop.width).toBeLessThanOrEqual(MARKER_SKETCH.width)
    expect(stands.y - atTop.y).toBe(HOP_PX)
    const tip = { x: stands.x + stands.width / 2, y: stands.y + stands.height }
    expect(tip.x).toBe(SHAPES[over].x + SHAPES[over].width / 2)
    expect(tip.y).toBeLessThan(SHAPES[over].y)
    expect(SHAPES[over].y + SHAPES[over].height).toBeLessThan(MARKER_SKETCH.height)
  })

  it('a play takes the same time with every choice of "Pulses": only what the marker does in it differs', () => {
    expect(APPEARS.map(markerPlayMs).every((ms) => ms > HOPS * HOP_MS)).toBe(true)
  })
})
