import { describe, expect, it } from 'vitest'
import { contrast } from '../../model/colors'
import { BACKGROUNDS } from '../../model/defaults'
import { paintPennant } from './flagPaint'
import { PENNANT } from './flagStands'

/** The picture of a flag: what is painted along its pole, read from a context that only writes down each stroke. */

interface Stroke {
  colour: string
  width: number
  path: string
}

/** Every stroke of the picture, in the order it is painted, with the points of its path. */
function strokes(): Stroke[] {
  const painted: Stroke[] = []
  let path: string[] = []
  const context = {
    strokeStyle: '',
    lineWidth: 0,
    beginPath: () => void (path = []),
    moveTo: (x: number, y: number) => void path.push(`${x},${y}`),
    lineTo: (x: number, y: number) => void path.push(`${x},${y}`),
    closePath: () => void path.push('closed'),
    fill() {},
    stroke() {
      painted.push({ colour: this.strokeStyle, width: this.lineWidth, path: path.join(' ') })
    },
  }
  paintPennant(context as unknown as CanvasRenderingContext2D)
  return painted
}

/** The strokes along the pole, from its top to its foot. */
function alongPole(): Stroke[] {
  const { pole } = PENNANT
  return strokes().filter((stroke) => stroke.path === `${pole.x},${pole.top} ${pole.x},${pole.foot}`)
}

describe('the pole of a flag', () => {
  it('stands out from each of the canvas colours of the app by 3 to 1 or more', () => {
    const pole = alongPole().at(-1)!
    for (const canvas of BACKGROUNDS) expect(contrast(pole.colour, canvas.color), canvas.name).toBeGreaterThanOrEqual(3)
  })

  it('is as thick as the pole of the pennant, with the edge of the cloth round it', () => {
    const [edge, pole] = alongPole()
    const cloth = strokes().find((stroke) => stroke.path.endsWith('closed'))!
    expect(pole.width).toBe(PENNANT.pole.thick)
    expect(edge.width).toBe(pole.width + cloth.width)
    expect(edge.colour).toBe(cloth.colour)
    expect(pole.colour).not.toBe(edge.colour)
  })
})
