// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { colourOn, RIM_DARK, RIM_WHITE } from '../../hereMarker/colours'
import { SIZE_PX } from '../../hereMarker/outline'
import { pictureOf } from '../../hereMarker/picture'
import { contrast } from '../../model/colors'
import { BACKGROUNDS } from '../../model/defaults'
import { createPlate } from '../factory/plate'
import { BAND_SEEN_THROUGH, paintMarker, plateSize, SEEN_THROUGH } from './herePaint'
import type { HereLook } from './herePaint'

/**
 * The stage's picture of the marker, on a canvas that only writes down what is drawn: the layers both painters
 * read, in their order, and the badge. How it looks is seen in the app.
 */

interface Drawn {
  /** Each thing laid, in order: a fill or a stroke with its colour (and a stroke's width), over how many points. */
  laid: string[]
  moved: Array<[number, number]>
  discs: Array<[number, number, number]>
  texts: Array<[string, number, number]>
  cleared: number
}

let drawn: Drawn

beforeEach(() => {
  drawn = { laid: [], moved: [], discs: [], texts: [], cleared: 0 }
  let points = 0
  const context = {
    fillStyle: '',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    strokeStyle: '',
    lineWidth: 0,
    lineJoin: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    setTransform() {},
    save() {},
    restore() {},
    clip() {},
    clearRect: () => void drawn.cleared++,
    translate: (x: number, y: number) => void drawn.moved.push([x, y]),
    beginPath: () => void (points = 0),
    moveTo: () => void points++,
    lineTo: () => void points++,
    closePath() {},
    arc: (x: number, y: number, radius: number) => void drawn.discs.push([x, y, radius]),
    fill: () => void drawn.laid.push(`fill ${context.fillStyle} ${points}${context.globalCompositeOperation === 'destination-out' ? ' taken out' : ''}${context.globalAlpha < 1 ? ` at ${context.globalAlpha}` : ''}`),
    stroke: () => void drawn.laid.push(`stroke ${context.strokeStyle} ${context.lineWidth} ${points}${context.globalAlpha < 1 ? ` at ${context.globalAlpha}` : ''}`),
    fillText: (text: string, x: number, y: number) => void drawn.texts.push([text, x, y]),
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
})

const BLUEPRINT = '#0f2440'
const look = (changes: Partial<HereLook> = {}): HereLook => ({ marker: { shape: 'drop', colour: 'auto', size: 'medium' }, canvas: BLUEPRINT, side: 'down', count: 1, through: false, resolution: 2, ...changes })
const plate = () => createPlate({ order: 950, depthTest: false })

/** What the layers of a look are, as the canvas writes them down. */
const layersSaid = (of: HereLook): string[] =>
  pictureOf(of.marker, SIZE_PX[of.marker.size], of.canvas, of.side).map((layer) => {
    const points = layer.lines.flat().length
    return layer.fill !== null ? `fill ${layer.fill} ${points}` : `stroke ${layer.stroke?.colour} ${layer.stroke?.width} ${points}`
  })

describe('the stage\'s picture of the marker', () => {
  it('is on a plate as large as the marker with the badge\'s reach at both sides and at its head', () => {
    const marker = plate()
    paintMarker(marker, look())
    expect(plateSize(SIZE_PX.medium)).toEqual({ width: 44, height: 48 })
    expect(marker.uniforms.size.value.toArray()).toEqual([44, 48])
  })

  it('stands on its tip: the middle of the plate\'s lower edge where it points down, of its upper edge where it points up', () => {
    const marker = plate()
    paintMarker(marker, look())
    expect(marker.uniforms.align.value.toArray()).toEqual([0.5, 0])
    expect(drawn.moved).toEqual([[6, 6]])
    paintMarker(marker, look({ side: 'up' }))
    expect(marker.uniforms.align.value.toArray()).toEqual([0.5, 1])
    expect(drawn.moved[1]).toEqual([6, 0])
  })

  it('lays the layers both painters read, in their order, for every form on a dark and on a light canvas', () => {
    for (const shape of ['drop', 'pin', 'arrow'] as const) for (const canvas of [BLUEPRINT, '#f3f5f9']) {
      drawn.laid = []
      const of = look({ marker: { shape, colour: '#cc79a7', size: 'large' }, canvas })
      paintMarker(plate(), of)
      expect(drawn.laid).toEqual(layersSaid(of))
    }
  })

  it('is filled thinly where it is seen through, over a form emptied first, keeps its rims whole, and inside them a band of its own colour at its whole strength', () => {
    const of = look({ through: true })
    paintMarker(plate(), of)
    const whole = layersSaid(of)
    const [, , form] = whole
    const band = `stroke ${colourOn(of.marker.colour, of.canvas)} ${2 * BAND_SEEN_THROUGH} ${form.split(' ')[2]}`
    const thin = whole.flatMap((said) => (said.startsWith('fill') ? [`${said} taken out`, `${said} at ${SEEN_THROUGH}`, ...(said === form ? [band] : [])] : [said]))
    expect(drawn.laid).toEqual(thin)
    expect(thin.filter((said) => said.startsWith('stroke') && said !== band)).toEqual(whole.filter((said) => said.startsWith('stroke')))
  })

  it('is found where it is seen through: on each canvas the app offers its band is 4 px of the selection\'s colour, which stands off that canvas at 5.5 to 1', () => {
    expect(BAND_SEEN_THROUGH).toBeGreaterThanOrEqual(4)
    for (const { name, color } of BACKGROUNDS) {
      drawn.laid = []
      paintMarker(plate(), look({ through: true, canvas: color }))
      const band = drawn.laid.find((said) => said.startsWith(`stroke ${colourOn('auto', color)} ${2 * BAND_SEEN_THROUGH} `))
      expect(band, name).toBeDefined()
      expect(band, name).not.toContain(' at ')
      expect(contrast(colourOn('auto', color), color), name).toBeGreaterThanOrEqual(5.5)
    }
  })

  it('is painted again when it comes to be seen through', () => {
    const marker = plate()
    paintMarker(marker, look())
    paintMarker(marker, look({ through: true }))
    expect(drawn.cleared).toBe(2)
  })

  it('paints no badge for one item', () => {
    paintMarker(plate(), look({ count: 1 }))
    expect([drawn.discs, drawn.texts]).toEqual([[], []])
  })

  it('paints a round badge of 18 px at the right of its head that says how many are selected', () => {
    paintMarker(plate(), look({ count: 3 }))
    expect(drawn.discs).toEqual([[29, 3, 8.5]])
    expect(drawn.texts).toEqual([['3', 29, 3]])
    expect(drawn.laid.slice(-2)).toEqual([`fill ${RIM_WHITE} 0`, `stroke ${RIM_DARK} 1 0`])
  })

  it('says "9+" of more than nine, and puts the badge at the head of a marker that points up, which is its lower end', () => {
    paintMarker(plate(), look({ count: 51, side: 'up' }))
    expect(drawn.texts).toEqual([['9+', 29, 39]])
  })

  it('is painted once for a look', () => {
    const marker = plate()
    paintMarker(marker, look())
    paintMarker(marker, look())
    paintMarker(marker, look({ count: 0 }))
    expect(drawn.cleared).toBe(1)
  })

  it('is painted again when its form, colour, size, canvas, side, count or resolution is another, and not for a count the badge says the same of', () => {
    const marker = plate()
    const looks = [look(), look({ marker: { shape: 'pin', colour: 'auto', size: 'medium' } }), look({ marker: { shape: 'drop', colour: '#cc79a7', size: 'medium' } }), look({ marker: { shape: 'drop', colour: 'auto', size: 'small' } }), look({ canvas: '#f3f5f9' }), look({ side: 'up' }), look({ count: 2 }), look({ count: 10 }), look({ resolution: 3 })]
    for (const one of looks) paintMarker(marker, one)
    expect(drawn.cleared).toBe(looks.length)
    paintMarker(marker, look({ count: 10 }))
    paintMarker(marker, look({ count: 44 }))
    expect(drawn.cleared).toBe(looks.length + 1)
  })

  it('is painted again after its plate forgot the picture: the graphics context was lost', () => {
    const marker = plate()
    paintMarker(marker, look())
    marker.forget()
    paintMarker(marker, look())
    expect(drawn.cleared).toBe(2)
  })
})
