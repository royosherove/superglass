// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { drawMapDots, mapStrokes } from './mapDots'
import type { MapStroke } from './mapDots'

/*
 * What is read of the strokes of a small map and where a dot is drawn on one. The page here has no layout: the
 * test says where the boxes lie, and a sheet of its own stands in for the one of the app. How the dots look beside
 * those of the live card is seen in the browser (e2e/record-kinds.spec.ts).
 */

const SHEET = `
.neighbours__stroke { color: rgb(10, 20, 30) }
.neighbours[data-flow='travel'] .neighbours__stroke[data-way] { background-image: radial-gradient(circle closest-side, red 80%, transparent); background-size: 4px 4px }
.neighbours[data-flow='still'] .neighbours__stroke[data-way] { background-image: none; background-size: 5px 3px }
`

/** A card at 100, 50 whose map holds these strokes, each 30 by 20, one under the other. */
function cardOf(strokes: string): HTMLElement {
  document.body.innerHTML = `<div class="whatis"><div class="neighbours">${strokes}</div></div>`
  const card = document.body.firstElementChild as HTMLElement
  card.getBoundingClientRect = () => new DOMRect(100, 50, 200, 90)
  card.querySelectorAll('svg').forEach((stroke, at) => (stroke.getBoundingClientRect = () => new DOMRect(140, 70 + 20 * at, 30, 20)))
  return card
}
const stroke = (more: string): string => `<svg class="neighbours__stroke" ${more}></svg>`

beforeEach(() => (document.head.innerHTML = `<style>${SHEET}</style>`))
afterEach(() => (document.head.innerHTML = document.body.innerHTML = ''))

describe('the strokes of the small map that wear dots', () => {
  it('are those that carry, each where it lies in the card, with the size, the edge and the colour that the sheet of the page gives its marks', () => {
    const card = cardOf(stroke('data-way="one" style="color: rgb(200, 0, 0)"') + stroke('') + stroke('data-way="both"'))
    const looks = { width: 30, height: 20, left: 40, dot: { size: 4, whole: 0.8 }, head: { width: 5, height: 6 } }
    expect(mapStrokes(card)).toEqual([
      { ...looks, top: 20, colour: 'rgb(200, 0, 0)', bothWays: false },
      { ...looks, top: 60, colour: 'rgb(10, 20, 30)', bothWays: true },
    ])
  })

  it('are read without a trace: the map wears what it wore', () => {
    const card = cardOf(stroke('data-way="one"'))
    const before = card.outerHTML
    mapStrokes(card)
    expect(card.outerHTML).toBe(before)
    card.innerHTML = card.innerHTML.replace('class="neighbours"', 'class="neighbours" data-flow="still" style="--neighbours-beside: 4em"')
    const dressed = card.outerHTML
    mapStrokes(card)
    expect(card.outerHTML).toBe(dressed)
  })

  it('are none in a card without a map, and none where the sheet gives no dot', () => {
    const bare = cardOf(stroke('data-way="one"'))
    document.head.innerHTML = ''
    expect(mapStrokes(bare)).toEqual([])
    bare.innerHTML = '<p>Tide</p>'
    expect(mapStrokes(bare)).toEqual([])
  })
})

describe('the marks drawn over the photograph', () => {
  const ONE: MapStroke = { left: 40, top: 20, width: 30, height: 20, colour: 'rgb(200, 0, 0)', bothWays: false, dot: { size: 4, whole: 0.8 }, head: { width: 5, height: 6 } }
  const CARD = { left: 10, top: 5, scale: 2 }
  /** What the pen is asked for. */
  function drawnWith(strokes: MapStroke[], beat: Parameters<typeof drawMapDots>[2]): { boxes: number[][]; dots: number[][]; heads: number[][]; colours: string[] } {
    const said = { boxes: [] as number[][], dots: [] as number[][], heads: [] as number[][], colours: [] as string[] }
    const nothing = (): void => {}
    const pen = {
      save: nothing, restore: nothing, beginPath: nothing, clip: nothing, closePath: nothing, fillStyle: '',
      rect: (...box: number[]) => void said.boxes.push(box),
      arc: (...circle: number[]) => void said.dots.push(circle.slice(0, 3)),
      moveTo: (...at: number[]) => void said.heads.push(at),
      lineTo: (...at: number[]) => void said.heads.push(at),
      fill() { said.colours.push(this.fillStyle) },
    }
    drawMapDots(pen as never, strokes, beat, CARD)
    return said
  }
  const middle = (beat: { phase: number; back: boolean }, stroke = ONE): number => drawnWith([stroke], beat).dots[0][0]

  it('are a dot that comes from just left of the box of its stroke and goes to just right of it, cut by that box, in the colour of the stroke', () => {
    // The box lies from 90 to 150 of the film; the box of the dot is 8 wide.
    expect([0, 0.5, 1].map((phase) => middle({ phase, back: false }))).toEqual([86, 120, 154])
    const { boxes, dots, colours } = drawnWith([ONE], { phase: 0.5, back: false })
    expect([boxes, colours]).toEqual([[[90, 45, 60, 40]], ['rgb(200, 0, 0)']])
    expect(dots[0][1]).toBe(65)
    expect(dots[0][2]).toBeCloseTo(3.6, 9)
  })

  it('go back in every other beat on a stroke with two ways, and never on one with one', () => {
    const both = { ...ONE, bothWays: true }
    expect([middle({ phase: 0.25, back: false }, both), middle({ phase: 0.25, back: true }, both)]).toEqual([middle({ phase: 0.25, back: false }), middle({ phase: 0.75, back: false })])
    expect(middle({ phase: 0.25, back: true })).toBe(middle({ phase: 0.25, back: false }))
  })

  it('are an arrowhead at the middle that points right where nothing moves', () => {
    const { dots, heads } = drawnWith([ONE], 'still')
    expect([dots, heads]).toEqual([[], [[115, 59], [125, 65], [115, 71]]])
  })
})
