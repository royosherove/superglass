// @vitest-environment jsdom
import { useFrame } from '@react-three/fiber'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The marks at the corners of the shapes of a stage (`CornerMarks`, `useCornerMark`): what is in the scene for
 * them and what the graphics card is handed, on the stage the tests of a shape's rings are played on
 * (../nodes/ringStage.testkit.tsx), with the same stand-ins for what a shape is told
 * (../nodes/ringLooks.testkit.tsx). A shape here is the least that wears a mark: it asks for its mark and tells
 * it how it stands in every drawing, as a shape of the stage does from its own step.
 */

vi.mock('../../factory/stage', async () => (await import('../nodes/ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('../nodes/ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('../nodes/ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('../nodes/ringLooks.testkit')).drei)

import { marksOf } from '../../cornerMark/worn'
import type { Size3 } from '../../model/types'
import { stageFrame } from '../factory/frame'
import { closeStage, frame, look, node, openStage, show } from '../nodes/ringStage.testkit'
import { noteGraphicsRestored } from '../stageSurface'
import { CornerMarks, useCornerMark } from './CornerMarks'
import { drawn, geometry, handed, objects, seen } from './marks.testkit'
import type { MarkStands } from './markRules'
import { SLOT_FLOATS } from './slots'

const SIZE: Size3 = { width: 160, depth: 80, height: 24 }
/** Where the camera of `look` looks. */
const middle = () => node('person').position
const standing = (east = 0): MarkStands => ({ x: middle().x + east, y: 0, z: middle().z, turn: 0, growth: 1, solid: 1 })

interface ShapeProps {
  state?: string
  stands: MarkStands
  size?: Size3
}

/** The least that wears a mark: it has a state or none, and tells its mark how it stands in every drawing. */
function Shape({ state: word, stands, size = SIZE }: ShapeProps) {
  const tell = useCornerMark(marksOf({ state: word })[0], 'box', size)
  useFrame(() => tell(stands))
  return null
}

/** Puts these shapes on the stage inside the marks and draws a frame. */
function stage(shapes: readonly ShapeProps[]): void {
  show(
    <CornerMarks>
      {shapes.map((shape, at) => (
        <Shape key={at} {...shape} />
      ))}
    </CornerMarks>,
  )
  frame()
}

/** How many canvases were made and how many cells were painted: a painting begins by clearing its cell. */
let canvases = 0
let paintings = 0

beforeEach(async () => {
  await openStage()
  stageFrame.width = 800
  stageFrame.height = 600
  stageFrame.pixelRatio.value = 1
  canvases = 0
  paintings = 0
  const context = { fillStyle: '', clearRect: () => void paintings++, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, closePath() {}, fill() {} }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  const create = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation((tag: string, options?: ElementCreationOptions) => {
    if (tag === 'canvas') canvases++
    return create(tag, options)
  })
})

afterEach(() => {
  closeStage()
  vi.restoreAllMocks()
})

describe('a stage on which no shape has a state', () => {
  it('holds nothing of the marks and makes nothing for them', () => {
    stage([{ stands: standing() }, { stands: standing(300) }])
    frame()
    expect(objects()).toEqual([])
    expect(canvases).toBe(0)
    expect(paintings).toBe(0)
  })

  it('is so again when the last state is taken off, and the picture is let go', () => {
    stage([{ state: 'planned', stands: standing() }])
    const texture = (objects()[0].material as unknown as { uniforms: { map: { value: { dispose: () => void } } } }).uniforms.map.value
    const letGo = vi.spyOn(texture, 'dispose')
    stage([{ stands: standing() }])
    expect(objects()).toEqual([])
    expect(letGo).toHaveBeenCalledTimes(1)
  })
})

describe('the marks of the shapes that have a state', () => {
  it.each([1, 3, 40])('are one object of the scene that draws %i marks', (count) => {
    stage(Array.from({ length: count }, (_, at) => ({ state: 'built', stands: standing(at * 300) })))
    expect(objects()).toHaveLength(1)
    expect(geometry().instanceCount).toBe(count)
    expect(canvases).toBe(1)
  })

  it('a shape with no state among them wears none', () => {
    stage([{ state: 'planned', stands: standing() }, { stands: standing(300) }, { state: 'on hold', stands: standing(600) }])
    expect(geometry().instanceCount).toBe(2)
  })

  it('a mark is where its shape said it stands, as solid as the shape, in the first drawing', () => {
    stage([{ state: 'planned', stands: { ...standing(), solid: 0.25 } }])
    look(1)
    const [mark] = seen()
    expect(mark.x).toBeCloseTo(middle().x - 80 + 2.4 + 10, 3)
    expect(mark.z).toBeCloseTo(middle().z + 40 - 2.4 - 10, 3)
    expect(mark).toMatchObject({ across: 20, strength: 1, solid: 0.25 })
  })

  it('a shape that leaves takes its mark with it and the others keep theirs', () => {
    stage([
      { state: 'planned', stands: standing() },
      { state: 'built', stands: standing(300) },
      { state: 'tested', stands: standing(600) },
    ])
    look(1)
    show(
      <CornerMarks>
        <Shape key={1} state="built" stands={standing(300)} />
        <Shape key={2} state="tested" stands={standing(600)} />
      </CornerMarks>,
    )
    frame()
    expect(geometry().instanceCount).toBe(2)
    expect(
      seen()
        .map((mark) => Math.round(mark.x - middle().x))
        .sort((a, b) => a - b),
    ).toEqual([300 - 68, 600 - 68])
  })

  it('a state that is turned into another shows the other form in the same slot', () => {
    stage([{ state: 'planned', stands: standing() }])
    const cell = () => handed().array[7]
    const planned = cell()
    stage([{ state: 'built', stands: standing() }])
    expect(geometry().instanceCount).toBe(1)
    expect(cell()).not.toBe(planned)
    stage([{ state: ' Planned', stands: standing() }])
    expect(cell()).toBe(planned)
  })

  it('a shape that is made larger keeps its mark in its corner', () => {
    stage([{ state: 'planned', stands: standing() }])
    look(1)
    stage([{ state: 'planned', stands: standing(), size: { width: 320, depth: 80, height: 24 } }])
    expect(seen()[0].x).toBeCloseTo(middle().x - 160 + 2.4 + 10, 3)
  })
})

describe('what the graphics card is handed', () => {
  const three = (): ShapeProps[] => [
    { state: 'planned', stands: standing() },
    { state: 'built', stands: standing(300) },
    { state: 'tested', stands: standing(600) },
  ]

  it('nothing in a drawing in which no shape moved, however the camera moved', () => {
    stage(three())
    drawn()
    const version = handed().version
    frame()
    look(0.4)
    frame()
    look(2, 40)
    frame()
    expect(handed().version).toBe(version)
    expect(handed().updateRanges).toEqual([])
  })

  it('the one slot of the shape that moved', () => {
    const shapes = three()
    stage(shapes)
    drawn()
    const version = handed().version
    shapes[1] = { ...shapes[1], stands: standing(350) }
    stage(shapes)
    expect(handed().version).toBe(version + 1)
    expect(handed().updateRanges).toEqual([{ start: SLOT_FLOATS, count: SLOT_FLOATS }])
  })
})

describe('a mark as the view is zoomed', () => {
  beforeEach(() => stage([{ state: 'closed', stands: standing() }]))

  it('keeps 14 pixels and its corner as the view is zoomed out', () => {
    look(0.5)
    expect(seen()[0]).toMatchObject({ across: 14, strength: 1 })
    expect(seen()[0].x - 14).toBeCloseTo(middle().x - 80 + 2.4, 3)
  })

  it('is not drawn where its corner has no room for 14 pixels, and is back when it has', () => {
    look(0.16)
    expect(seen()[0].strength).toBe(0)
    look(0.19)
    expect(seen()[0].strength).toBe(1)
  })

  it('is as wide on a tilted stage as on a flat one: it is measured along the face it lies on', () => {
    look(1, 40)
    expect(seen()[0]).toMatchObject({ across: 20, strength: 1 })
  })
})

describe('outside the marks of a stage', () => {
  it('a shape with a state wears no mark and nothing is made', () => {
    show(<Shape state="planned" stands={standing()} />)
    frame()
    expect(objects()).toEqual([])
    expect(canvases).toBe(0)
  })
})

describe('when the graphics have come back', () => {
  it('the picture is painted again', () => {
    stage([
      { state: 'planned', stands: standing() },
      { state: 'built', stands: standing(300) },
    ])
    const before = paintings
    act(() => noteGraphicsRestored())
    expect(paintings).toBe(before * 2)
  })
})
