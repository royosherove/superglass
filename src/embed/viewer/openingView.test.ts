import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CameraPose } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { stageView } from '../../scene/stage/viewState'
import { openingViewFollows, poseForSize, sameView, stageWasSent } from './openingView'
import type { StageSize } from './openingView'

const FLAT: CameraPose = { position: [41.3, 977.1, -212.7], target: [41.3, 0, -212.7], projection: 'orthographic', zoom: 0.83 }
const LENS: CameraPose = { position: [612.4, 388.9, 540.2], target: [57.1, 12.5, -33.8], projection: 'perspective', zoom: 1 }
const AT_FIRST = { width: 640, height: 400 }

const offsetOf = (pose: CameraPose): number[] => pose.position.map((at, axis) => at - pose.target[axis])

describe('the opening view on a stage of another size', () => {
  it('a flat view on a stage twice the size has twice the zoom and the same centre', () => {
    const grown = poseForSize(FLAT, AT_FIRST, { width: 1280, height: 800 })
    expect(grown.zoom).toBe(FLAT.zoom * 2)
    expect([grown.target, grown.position, grown.projection]).toEqual([FLAT.target, FLAT.position, FLAT.projection])
  })

  it.each([
    ['half the size', { width: 320, height: 200 }, 0.5],
    ['only wider', { width: 1280, height: 400 }, 1],
    ['only taller', { width: 640, height: 1200 }, 1],
    ['three times as wide and twice as tall', { width: 1920, height: 800 }, 2],
    ['a quarter as wide and half as tall', { width: 160, height: 200 }, 0.25],
  ])('a flat view goes by the smaller of the two ratios, so nothing that was seen leaves the frame: %s', (_, size, ratio) => {
    expect(poseForSize(FLAT, AT_FIRST, size).zoom).toBe(FLAT.zoom * ratio)
  })

  it.each([
    ['a flat view', FLAT],
    ['a view through the lens', LENS],
  ])('back at the first size it is the opening view to the last digit: %s', (_, opening) => {
    expect(poseForSize(opening, AT_FIRST, { ...AT_FIRST })).toEqual(opening)
    expect(poseForSize(opening, { width: 1037, height: 613 }, { width: 1037, height: 613 })).toEqual(opening)
  })

  it('a view through the lens stands where it stood while the width grows as the height does: the lens shows the same part on a taller stage', () => {
    expect(poseForSize(LENS, AT_FIRST, { width: 1280, height: 800 })).toEqual(LENS)
    expect(poseForSize(LENS, AT_FIRST, { width: 1920, height: 800 })).toEqual(LENS)
  })

  it('a view through the lens backs off along its own line where the width grows less than the height', () => {
    const backed = poseForSize(LENS, AT_FIRST, { width: 640, height: 1200 })
    expect(backed.target).toEqual(LENS.target)
    const [was, is] = [offsetOf(LENS), offsetOf(backed)]
    for (const axis of [0, 1, 2]) expect(is[axis]).toBeCloseTo(was[axis] * 3, 9)
  })

  it.each([
    ['no width', { width: 0, height: 400 }],
    ['no height', { width: 640, height: 0 }],
    ['less than nothing', { width: -640, height: -400 }],
    ['a width that is no number', { width: Number.NaN, height: 400 }],
    ['a height without end', { width: 640, height: Number.POSITIVE_INFINITY }],
  ])('a size of nothing and numbers that are no numbers change nothing: %s', (_, size) => {
    for (const opening of [FLAT, LENS]) {
      expect(poseForSize(opening, AT_FIRST, size)).toBe(opening)
      expect(poseForSize(opening, size, AT_FIRST)).toBe(opening)
    }
  })
})

describe('whether the stage still shows a view', () => {
  it('a view is itself, and a copy of it with the last digits astray', () => {
    for (const pose of [FLAT, LENS]) {
      expect(sameView(pose, pose)).toBe(true)
      expect(sameView(pose, { ...pose, target: [pose.target[0] * (1 + 1e-12), pose.target[1], pose.target[2] - 1e-11] })).toBe(true)
    }
  })

  it('a flat view read on a stage of another height is the same view: its camera stands farther along the same line', () => {
    expect(sameView(FLAT, { ...FLAT, position: [41.3, 2931.3, -212.7] })).toBe(true)
  })

  it.each([
    ['zoomed', { ...FLAT, zoom: FLAT.zoom * 1.25 }],
    ['moved by a hundredth of a unit', { ...FLAT, target: [41.31, 0, -212.7], position: [41.31, 977.1, -212.7] }],
    ['turned', { ...FLAT, position: [141.3, 977.1, -212.7] }],
    ['seen through the lens', { ...FLAT, projection: 'perspective' }],
  ] as [string, CameraPose][])('a flat view that was %s is another view', (_, moved) => {
    expect(sameView(FLAT, moved)).toBe(false)
  })

  it.each([
    ['brought nearer', { ...LENS, position: [501.34, 313.62, 425.4] }],
    ['moved', { ...LENS, target: [58.1, 12.5, -33.8], position: [613.4, 388.9, 540.2] }],
    ['turned', { ...LENS, position: [540.2, 388.9, 612.4] }],
    ['made parallel', { ...LENS, projection: 'orthographic' }],
  ] as [string, CameraPose][])('a view through the lens that was %s is another view', (_, moved) => {
    expect(sameView(LENS, moved)).toBe(false)
  })
})

/** A frame and a stage made up for a row: the frame hears and draws by hand, the stage is on the bridge as the still stage is. */
function madeUp(view: CameraPose, { framedByItself = false, drawn = 1 } = {}) {
  const heard = new Map<string, Array<() => void>>()
  const owed: Array<() => void> = []
  const stage = { size: { ...AT_FIRST }, gl: { info: { render: { frame: drawn } } }, invalidate: vi.fn() }
  const given: CameraPose[] = []
  let shows = view
  bridge.store = { getState: () => stage } as unknown as typeof bridge.store
  bridge.camera = {
    getPose: () => shows,
    setPose: (pose: CameraPose) => {
      given.push(pose)
      shows = pose
      return Promise.resolve()
    },
    framingIsAutomatic: () => framedByItself,
  } as unknown as typeof bridge.camera
  Object.assign(stageView, AT_FIRST)
  const frame = {
    addEventListener: (name: string, hears: () => void) => void heard.set(name, [...(heard.get(name) ?? []), hears]),
    removeEventListener: (name: string, hears: () => void) => void heard.set(name, (heard.get(name) ?? []).filter((one) => one !== hears)),
    requestAnimationFrame: (draws: () => void) => owed.push(draws),
  } as unknown as Window
  openingViewFollows(frame)
  const said = (name: string): void => heard.get(name)?.forEach((hears) => hears())
  /** The pictures that are owed are drawn, one after another, until none is owed. */
  const pictures = (): void => {
    for (let draws = owed.shift(); draws; draws = owed.shift()) draws()
  }
  return {
    given,
    said,
    pictures,
    /** The reader moves the view: the frame hears the press first, then the stage shows another view. */
    readerMakes: (pose: CameraPose): void => {
      said('pointerdown')
      shows = pose
    },
    /** The frame comes to a size: its window says so, then the stage has it, and at a later picture the camera. */
    comesTo: (size: StageSize): void => {
      said('resize')
      stage.size = { ...size }
      Object.assign(stageView, size)
      pictures()
    },
    stage,
    frame,
  }
}

describe('a still stage whose frame changes its size', () => {
  afterEach(() => {
    bridge.store = null
    bridge.camera = null
  })
  const TWICE = { width: 1280, height: 800 }
  const twice = { ...FLAT, zoom: FLAT.zoom * 2 }

  it('shows its opening view for the new size, and the opening view again when the frame is back', () => {
    const { given, comesTo, stage } = madeUp(FLAT)
    comesTo(TWICE)
    expect(given).toEqual([twice])
    comesTo(AT_FIRST)
    expect(given).toEqual([twice, FLAT])
    expect(stage.invalidate).toHaveBeenCalledTimes(2)
  })

  it('waits until the camera has the new size', () => {
    const { given, said, pictures, stage } = madeUp(FLAT)
    said('resize')
    pictures()
    expect(given).toEqual([])
    said('resize')
    stage.size = { ...TWICE }
    pictures()
    expect(given).toEqual([])
    said('resize')
    Object.assign(stageView, TWICE)
    pictures()
    expect(given).toEqual([twice])
  })

  it('moved once, a change of size is left to the app, also when the reader puts the view back', () => {
    const { given, comesTo, readerMakes } = madeUp(FLAT)
    readerMakes({ ...FLAT, zoom: FLAT.zoom * 1.25 })
    comesTo(TWICE)
    readerMakes(FLAT)
    comesTo(AT_FIRST)
    expect(given).toEqual([])
  })

  it('a view that the reader moves after the frame grew is theirs from then on', () => {
    const { given, comesTo, readerMakes } = madeUp(FLAT)
    comesTo(TWICE)
    readerMakes({ ...twice, target: [90, 0, -212.7], position: [90, 977.1, -212.7] })
    comesTo(AT_FIRST)
    expect(given).toEqual([twice])
  })

  it('a view that the viewer went to for its reader is not of the reader’s placing: the frame is followed through its next change of size and after it; a view that the reader moves themselves is theirs as before', () => {
    const { given, comesTo, readerMakes, frame } = madeUp(FLAT)
    comesTo(TWICE)
    stageWasSent(frame, true)
    readerMakes({ ...twice, target: [90, 0, -212.7], position: [90, 977.1, -212.7] })
    comesTo(AT_FIRST)
    stageWasSent(frame, false)
    comesTo(TWICE)
    const followed = [...given]
    readerMakes({ ...twice, zoom: twice.zoom * 1.25 })
    comesTo(AT_FIRST)
    expect([followed, given]).toEqual([[twice, FLAT, twice], [twice, FLAT, twice]])
  })

  it('a press that moves nothing leaves the opening view in place', () => {
    const { given, comesTo, said } = madeUp(FLAT)
    said('pointerdown')
    said('keydown')
    comesTo(TWICE)
    expect(given).toEqual([twice])
  })

  it('a drawing that the stage frames by itself is left to the stage', () => {
    const { given, comesTo } = madeUp(FLAT, { framedByItself: true })
    comesTo(TWICE)
    comesTo(AT_FIRST)
    expect(given).toEqual([])
  })

  it('nothing moves before the first picture, and the size at the first picture is the opening size', () => {
    const { given, comesTo, stage } = madeUp(FLAT, { drawn: 0 })
    comesTo({ width: 640, height: 250 })
    expect(given).toEqual([])
    stage.gl.info.render.frame = 1
    comesTo({ width: 1280, height: 500 })
    expect(given).toEqual([twice])
  })

  it('a size of nothing moves nothing, and the view is as it was when the frame is back', () => {
    const { given, comesTo } = madeUp(FLAT)
    comesTo({ width: 0, height: 0 })
    comesTo(AT_FIRST)
    expect(given).toEqual([])
    comesTo(TWICE)
    expect(given).toEqual([twice])
  })

  it('a frame whose stage never comes hears its window and does nothing', () => {
    const { given, said, pictures } = madeUp(FLAT)
    bridge.store = null
    bridge.camera = null
    said('resize')
    said('wheel')
    pictures()
    expect(given).toEqual([])
  })
})
