import type { ThreeEvent } from '@react-three/fiber'
import { BoxGeometry, Group, Mesh, Raycaster, Vector3 } from 'three'
import type { Intersection } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const stage = vi.hoisted(() => ({ readers: false }))
vi.mock('../readersStage', () => ({ stageIsAReaders: () => stage.readers }))
vi.mock('../interaction', () => ({ interaction: { takePress: vi.fn(), nodePointerEnter: vi.fn(), nodePointerLeave: vi.fn() } }))
vi.mock('../../ui/linked/goInside', () => ({ goInsideByPress: vi.fn(() => Promise.resolve(true)) }))

import { goInsideByPress } from '../../ui/linked/goInside'
import { IN_FRONT } from '../handles/HitArea'
import { interaction } from '../interaction'
import { CONTROLS_AHEAD } from '../nodes/badgeLayout'
import { NO_RAY_MS, PRESS_FROM } from './measures'
import { createModelPress, rayTaker } from './press'

const box = new Mesh(new BoxGeometry(1, 1, 1))
/** An event of the scene on the unseen box, with what the ray met in front of it. */
function onBox<E extends Event>(native: E, first: object = box): ThreeEvent<E> & { stopPropagation: ReturnType<typeof vi.fn> } {
  return { nativeEvent: native, object: box, intersections: [{ object: first }, { object: box }], stopPropagation: vi.fn() } as never
}
const down = (): PointerEvent => ({ type: 'pointerdown', button: 0 }) as PointerEvent
/** A press as the stage takes it: let go where it went down it is a click; one that travelled is none. */
const stageTakes = (clicked: boolean) =>
  vi.mocked(interaction.takePress).mockImplementation((_e, onClick) => {
    if (clicked) onClick?.({} as never)
    return true
  })

let said: boolean[] = []
const press = () => createModelPress('agent', (on) => said.push(on))

beforeEach(() => {
  said = []
  stage.readers = false
  vi.clearAllMocks()
})
afterEach(() => vi.restoreAllMocks())

describe('a press on the small model', () => {
  it('a click on the model opens the diagram inside by the door of the mark, and makes none', () => {
    stageTakes(true)
    const model = press()
    const event = onBox(down())
    model.handlers.onPointerDown(event)
    expect(goInsideByPress).toHaveBeenCalledExactlyOnceWith('agent', { create: false })
    expect(model.owns(event.nativeEvent)).toBe(true)
  })

  it('on the stage of a reader a click on the model opens nothing; on the stage of the app it opens the diagram once', () => {
    stageTakes(true)
    stage.readers = true
    press().handlers.onPointerDown(onBox(down()))
    expect(goInsideByPress).toHaveBeenCalledTimes(0)
    stage.readers = false
    press().handlers.onPointerDown(onBox(down()))
    expect(goInsideByPress).toHaveBeenCalledTimes(1)
  })

  it('a press that travels opens nothing', () => {
    stageTakes(false)
    const model = press()
    const event = onBox(down())
    model.handlers.onPointerDown(event)
    expect(goInsideByPress).not.toHaveBeenCalled()
    expect(model.owns(event.nativeEvent)).toBe(true)
  })

  it('a press that the stage does not take is not the model’s: it goes on to what is behind', () => {
    vi.mocked(interaction.takePress).mockReturnValue(false)
    const model = press()
    const event = onBox(down())
    model.handlers.onPointerDown(event)
    expect(model.owns(event.nativeEvent)).toBe(false)
    expect(goInsideByPress).not.toHaveBeenCalled()
  })

  it('a click and a double click on the model reach nothing behind it', () => {
    const model = press()
    const click = onBox({ type: 'click' } as MouseEvent)
    const double = onBox({ type: 'dblclick' } as MouseEvent)
    model.handlers.onClick(click)
    model.handlers.onDoubleClick(double)
    expect(click.stopPropagation).toHaveBeenCalledOnce()
    expect(double.stopPropagation).toHaveBeenCalledOnce()
  })
})

describe('the pointer on the small model', () => {
  const move = (): PointerEvent => ({ type: 'pointermove' }) as PointerEvent

  it('on the model its shape stays the one pointed at, and no shape behind is', () => {
    const model = press()
    const event = onBox(move())
    model.handlers.onPointerMove(event)
    expect(event.stopPropagation).toHaveBeenCalledOnce()
    expect(interaction.nodePointerEnter).toHaveBeenCalledWith('agent')
    expect(said).toEqual([true])

    model.handlers.onPointerOut()
    expect(interaction.nodePointerLeave).toHaveBeenCalledExactlyOnceWith('agent')
    expect(said).toEqual([true, false])
  })

  it('behind a handle or a connection dot the pointer is not on the model', () => {
    const model = press()
    const behind = onBox(move(), new Mesh())
    model.handlers.onPointerMove(behind)
    expect(behind.stopPropagation).not.toHaveBeenCalled()
    expect(interaction.nodePointerEnter).not.toHaveBeenCalled()
    expect(said).toEqual([])

    model.handlers.onPointerMove(onBox(move()))
    model.handlers.onPointerMove(onBox(move(), new Mesh()))
    expect(interaction.nodePointerLeave).toHaveBeenCalledExactlyOnceWith('agent')
    expect(said).toEqual([true, false])
  })

  it('a model that goes from under the pointer takes its words back, once', () => {
    const model = press()
    model.handlers.onPointerMove(onBox(move()))
    model.letGo()
    model.letGo()
    expect(interaction.nodePointerLeave).toHaveBeenCalledExactlyOnceWith('agent')
    expect(said).toEqual([true, false])
  })
})

describe('the ray on the small model', () => {
  /** The unseen box in its holder, and what a ray straight at it meets at this moment. */
  function met(now: number, cameAt: number, shown = true, goes = false): Intersection[] {
    const holder = new Group()
    const target = new Mesh(new BoxGeometry(1, 1, 1))
    holder.add(target)
    holder.visible = shown
    holder.updateMatrixWorld(true)
    target.raycast = rayTaker(cameAt, () => goes)
    vi.spyOn(performance, 'now').mockReturnValue(now)
    const hits: Intersection[] = []
    target.raycast(new Raycaster(new Vector3(0, 0, 5), new Vector3(0, 0, -1)), hits)
    return hits
  }

  it('a press on the model in its first 250 ms is not the model’s', () => {
    expect(NO_RAY_MS).toBe(250)
    expect(met(1249, 1000)).toEqual([])
    expect(met(1250, 1000)).toHaveLength(1)
  })

  it('answers from behind the handles and the connection dots and from before every shape and connector', () => {
    expect(PRESS_FROM).toBe(-5e4)
    expect(met(5000, 0)[0].distance).toBe(PRESS_FROM)
    expect(PRESS_FROM).toBeGreaterThan(IN_FRONT + 1e5)
    // Nearer than this an answer is taken for a handle or a dot; a true distance is never under zero.
    expect(PRESS_FROM).toBeGreaterThan(CONTROLS_AHEAD)
    expect(PRESS_FROM).toBeLessThan(0)
  })

  it('a model that has no place in this frame takes no ray', () => {
    expect(met(5000, 0, false)).toEqual([])
  })

  it('a model that goes takes no ray', () => {
    expect(met(5000, 0, true, true)).toEqual([])
    expect(met(5000, 0, true, false)).toHaveLength(1)
  })
})
