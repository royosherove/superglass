// @vitest-environment jsdom
import { Mesh, OrthographicCamera, PerspectiveCamera } from 'three'
import type { Color, InstancedBufferGeometry, InterleavedBufferAttribute, ShaderMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Artwork } from '../../art/parse'
import { FORMS } from '../../cornerMark/forms'
import type { FormName } from '../../cornerMark/forms'
import { marksOf } from '../../cornerMark/worn'
import { INK_DARK, INK_LIGHT } from '../../model/colors'
import { GLYPH_FROM_PIXELS, GLYPH_GONE_PIXELS } from '../factory/itemBuffers'
import { noRaycast } from '../nodes/constants'
import { createMarkMesh } from './markMesh'
import type { MarkMesh } from './markMesh'
import { NAME_FLOOR } from '../names/nameRules'
import { seatOnStage, WEAR } from './markRules'
import type { MarkStands } from './markRules'
import { MARKS_NAME } from './named'
import { signSeat } from './zoneSignRules'
import { SHOWN_AT, SIZE_AT, SLOT_FLOATS } from './slots'

/**
 * The one object of the marks with no graphics card behind it: what it hands to the card, how many marks it
 * draws and with what; how a mark looks is seen in the app.
 */

const NAMES = Object.keys(FORMS) as FormName[]
const SEAT = seatOnStage(marksOf({ state: 'planned' })[0].corner, 'box', { width: 160, depth: 80, height: 24 })
const stands = (x: number): MarkStands => ({ x, y: 0, z: 0, turn: 0, growth: 1, solid: 1 })

/** How many cells of the picture were painted: a painting begins by clearing its cell. */
let paintings = 0
let marks: MarkMesh

const geometry = (): InstancedBufferGeometry => marks.mesh.geometry as InstancedBufferGeometry
const material = (): ShaderMaterial => marks.mesh.material as ShaderMaterial
/** The array as the graphics card is handed it. */
const handed = () => (geometry().getAttribute('stands') as InterleavedBufferAttribute).data
/** The graphics card takes what it was handed, as a drawing has it do. */
function drawn(): void {
  handed().clearUpdateRanges()
  handed().onUploadCallback()
}

beforeEach(() => {
  paintings = 0
  const context = { fillStyle: '', clearRect: () => void paintings++, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, closePath() {}, fill() {}, save() {}, restore() {}, translate() {}, scale() {} }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  marks = createMarkMesh()
})

afterEach(() => {
  marks.dispose()
  vi.restoreAllMocks()
})

/** A camera that looks straight down on an 800 by 600 stage and shows a unit of the drawing `zoom` pixels wide. */
function above(zoom: number): OrthographicCamera {
  const camera = new OrthographicCamera(-400, 400, 300, -300, 1, 2000)
  camera.position.set(0, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return camera
}

describe('the one object of the marks', () => {
  it.each([1, 20_000])('is one mesh with one material that draws %i marks in one draw', (count) => {
    for (let at = 0; at < count; at++) marks.stand(marks.take(), stands(at))
    const meshes: Mesh[] = []
    marks.mesh.traverse((object) => void (object instanceof Mesh && meshes.push(object)))
    expect(meshes).toEqual([marks.mesh])
    expect(Array.isArray(marks.mesh.material)).toBe(false)
    expect(geometry().groups).toEqual([])
    expect(geometry().instanceCount).toBe(count)
    expect(handed().array.length).toBeGreaterThanOrEqual(count * SLOT_FLOATS)
    expect(handed().array[(count - 1) * SLOT_FLOATS]).toBe(count - 1)
  })

  it('is found by its name, takes no press, is hidden by what stands before it and hides nothing', () => {
    expect(marks.mesh.name).toBe(MARKS_NAME)
    expect(marks.mesh.raycast).toBe(noRaycast)
    expect(material().depthTest).toBe(true)
    expect(material().depthWrite).toBe(false)
    expect(material().transparent).toBe(true)
  })

  it('draws the light plate and the ink in the two tones of the files, on every fill and every canvas', () => {
    const { plate, ink, leastPixels } = material().uniforms
    expect(`#${(plate.value as Color).getHexString()}`).toBe(INK_LIGHT)
    expect(`#${(ink.value as Color).getHexString()}`).toBe(INK_DARK)
    expect([leastPixels.value.x, leastPixels.value.y]).toEqual([GLYPH_GONE_PIXELS, GLYPH_FROM_PIXELS])
  })

  it('hands the graphics card nothing while nothing moves, and the one slot that moved when one does', () => {
    const slots = [marks.take(), marks.take(), marks.take()]
    slots.forEach((slot, at) => {
      marks.seat(slot, 'built', SEAT)
      marks.stand(slot, stands(at * 300))
    })
    drawn()
    const version = handed().version
    slots.forEach((slot, at) => marks.stand(slot, stands(at * 300)))
    expect(handed().version).toBe(version)
    expect(handed().updateRanges).toEqual([])

    marks.stand(slots[1], stands(350))
    expect(handed().version).toBe(version + 1)
    expect(handed().updateRanges).toEqual([{ start: SLOT_FLOATS, count: SLOT_FLOATS }])
    // Until the card has taken it, more of the same drawing widens the one stretch and asks for nothing twice.
    marks.stand(slots[2], stands(650))
    expect(handed().version).toBe(version + 1)
    expect(handed().updateRanges).toEqual([{ start: SLOT_FLOATS, count: 2 * SLOT_FLOATS }])
  })

  it('hands the card a larger array whole once the first has no room, and goes on from there', () => {
    const first = handed()
    for (let at = 0; at < 65; at++) marks.stand(marks.take(), stands(at))
    expect(handed()).not.toBe(first)
    expect(handed().updateRanges).toEqual([])
    drawn()
    const version = handed().version
    marks.stand(marks.take(), stands(1000))
    expect(handed().version).toBe(version + 1)
    expect(handed().updateRanges).toEqual([{ start: 65 * SLOT_FLOATS, count: SLOT_FLOATS }])
  })

  it('draws one mark fewer when a slot is given back', () => {
    const [first, second] = [marks.take(), marks.take()]
    marks.stand(second, stands(300))
    marks.give(first)
    expect(marks.taken).toBe(1)
    expect(geometry().instanceCount).toBe(1)
    expect(handed().array[0]).toBe(300)
  })
})

describe('the picture of the forms', () => {
  it('holds a cell for each form, painted once, when a mark first shows it', () => {
    expect(paintings).toBe(1)
    const slot = marks.take()
    const cells = NAMES.map((form) => {
      marks.seat(slot, form, SEAT)
      return handed().array[slot.at * SLOT_FLOATS + 7]
    })
    expect([...cells].sort()).toEqual(NAMES.map((_, cell) => cell))
    expect(paintings).toBe(NAMES.length)
    for (const form of NAMES) marks.seat(slot, form, SEAT)
    expect(paintings).toBe(NAMES.length)
  })

  it('is painted again, every cell that is in use, when it is asked', () => {
    const slot = marks.take()
    marks.seat(slot, 'tested', SEAT)
    const before = paintings
    marks.repaint()
    expect(paintings).toBe(before * 2)
  })
})

describe('what the graphics card draws, said for whoever looks', () => {
  const one = (zoom: number) => marks.seen(above(zoom), 600)[0]

  beforeEach(() => {
    const slot = marks.take()
    marks.seat(slot, 'planned', SEAT)
    marks.stand(slot, { x: 100, y: 12, z: -40, turn: 0, growth: 1, solid: 0.5 })
  })

  it('a mark lies in the bottom left corner of the top face of its shape, as solid as the shape', () => {
    const mark = one(1)
    expect(mark.across).toBe(20)
    expect(mark.strength).toBe(1)
    expect(mark.solid).toBe(0.5)
    // West of the middle and south of it, a little inside the outline of a shape of 160 by 80 at 100, -40.
    expect(mark.x).toBeCloseTo(100 - 80 + 2.4 + 10, 4)
    expect(mark.z).toBeCloseTo(-40 + 40 - 2.4 - 10, 4)
    expect(mark.y).toBeCloseTo(12 + SEAT.y, 4)
  })

  it('zoomed out it stays 14 pixels wide and keeps its corner', () => {
    const mark = one(0.5)
    expect(mark.across).toBe(14)
    expect(mark.strength).toBe(1)
    expect(mark.x - 14).toBeCloseTo(100 - 80 + 2.4, 4)
    expect(mark.z + 14).toBeCloseTo(-40 + 40 - 2.4, 4)
  })

  it('zoomed out until its corner has under 13 pixels it is not drawn', () => {
    expect(one(0.18).strength).toBeGreaterThan(0)
    expect(one(0.18).strength).toBeLessThan(1)
    expect(one(0.17).strength).toBe(0)
  })

  it('a shape that is drawn at half its size has half the room for its mark', () => {
    const slot = marks.take()
    marks.seat(slot, 'planned', SEAT)
    marks.stand(slot, { x: 100, y: 12, z: -40, turn: 0, growth: 0.5, solid: 1 })
    const half = (zoom: number) => marks.seen(above(zoom), 600)[1]
    expect(half(1)).toMatchObject({ across: 14, strength: 1 })
    expect(half(0.4).strength).toBe(1)
    expect(half(0.3).strength).toBe(0)
  })

  it('through a lens a mark far from the eye is drawn smaller than one near it', () => {
    const raised = marks.take()
    marks.seat(raised, 'planned', SEAT)
    marks.stand(raised, { x: 100, y: 512, z: -40, turn: 0, growth: 1, solid: 1 })
    const eye = new PerspectiveCamera(50, 800 / 600, 1, 5000)
    eye.position.set(0, 1000, 0)
    eye.up.set(0, 0, -1)
    eye.lookAt(0, 0, 0)
    eye.updateMatrixWorld()
    const [far, near] = marks.seen(eye, 600)
    expect(near.across).toBeGreaterThan(far.across)
    expect(far.across).toBe(14)
  })
})

describe('a picture that a zone wears, among the marks', () => {
  const art = (): Artwork => ({ width: 60, depth: 60, elements: [], bodyFill: '#e7157b', label: 'below' })
  const SIGN = signSeat({ width: 420, depth: 240, height: 0 }, 27)
  const shownAt = (at: number): number => handed().array[at * SLOT_FLOATS + SHOWN_AT + 2]
  const roomAt = (at: number): number => handed().array[at * SLOT_FLOATS + SIZE_AT + 3]

  it('is one more of the one object: the same mesh, the same draw, a cell of its own printed once', () => {
    const state = marks.take()
    marks.seat(state, 'planned', SEAT)
    const before = paintings
    const [one, two] = [marks.take(), marks.take()]
    marks.picture(one, { artwork: 'account', art: art() }, SIGN, false, 0)
    marks.picture(two, { artwork: 'account', art: art() }, SIGN, false, 0)
    expect(paintings).toBe(before + 1)
    expect(geometry().instanceCount).toBe(3)
    expect(geometry().groups).toEqual([])
  })

  it('says to the graphics card that it lies or stands, and a mark of a state says neither', () => {
    const [state, lying, standing] = [marks.take(), marks.take(), marks.take()]
    marks.seat(state, 'planned', SEAT)
    marks.picture(lying, { artwork: 'account', art: art() }, SIGN, false, 0)
    marks.picture(standing, { artwork: 'account', art: art() }, SIGN, true, 0)
    expect([0, 1, 2].map(shownAt)).toEqual([WEAR.mark, WEAR.lying, WEAR.standing])
    expect(geometry().getAttribute('shown').itemSize).toBe(4)
  })

  it('says to the graphics card the letters that a standing picture stands before, and the floor of readable names', () => {
    const [plain, beside] = [marks.take(), marks.take()]
    marks.picture(plain, { artwork: 'account', art: art() }, SIGN, true, 0)
    marks.picture(beside, { artwork: 'account', art: art() }, SIGN, true, 14)
    expect([0, 1].map((at) => handed().array[at * SLOT_FLOATS + SHOWN_AT + 3])).toEqual([0, 14])
    expect(material().uniforms.nameFloor.value).toBe(NAME_FLOOR)
    // Under that floor the square is laid below its seat, and above it otherwise.
    expect(material().vertexShader).toContain('shown.w > 0.0 && shown.w * pixelsPerUnit < min(nameFloor, shown.w) ? -1.0 : 1.0')
  })

  it('hangs by its top once its letters are seen under that floor, and only where it stands before letters', () => {
    const [lying, plain, beside] = [marks.take(), marks.take(), marks.take()]
    marks.picture(lying, { artwork: 'account', art: art() }, SIGN, false, 0)
    marks.picture(plain, { artwork: 'account', art: art() }, SIGN, true, 0)
    marks.picture(beside, { artwork: 'account', art: art() }, SIGN, true, 14)
    for (const slot of [lying, plain, beside]) marks.stand(slot, { x: 0, y: 0, z: 0, turn: 0, growth: 1, solid: 1 })
    const hung = (zoom: number) => marks.seen(above(zoom), 600).map((mark) => mark.hangs)
    expect(hung(1)).toEqual([false, false, false])
    expect(hung(11 / 14)).toEqual([false, false, false])
    expect(hung(10.5 / 14)).toEqual([false, false, true])
    expect(hung(0.3)).toEqual([false, false, true])
  })

  it('keeps the colours it was printed in, where a mark is given the two tones of the stage', () => {
    const { fragmentShader, vertexShader } = material()
    expect(vertexShader).toContain('vOwn = step(0.5, shown.z)')
    expect(fragmentShader).toContain('vOwn > 0.5 ? asLight(texel.rgb / texel.a) : mix(ink, plate, texel.r / texel.a)')
  })

  it('is painted again with the forms when the picture is asked anew', () => {
    marks.picture(marks.take(), { artwork: 'account', art: art() }, SIGN, false, 0)
    const before = paintings
    marks.repaint()
    expect(paintings).toBe(before * 2)
  })

  it('finds no cell once every cell is taken, and then has no room to be drawn in: no form stands in for it', () => {
    for (const name of NAMES) marks.seat(marks.take(), name, SEAT)
    const pictures = ['one', 'two', 'three'].map((artwork) => {
      const slot = marks.take()
      marks.picture(slot, { artwork, art: art() }, SIGN, false, 0)
      return slot.at
    })
    expect(pictures.map(roomAt)).toEqual([SIGN.room, SIGN.room, 0])
  })
})
