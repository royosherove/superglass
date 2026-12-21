// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore, ThreeEvent } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { Object3D, WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { goInsideByPress } from '../../ui/linked/goInside'
import { clicksInsideAreAnsweredBy } from '../clickGoesInside'
import { NodeBadge } from './NodeBadge'

/** What the chip tells the stage of the pointer and its shape: watched, not run. */
const told = vi.hoisted(() => ({ nodePointerEnter: vi.fn(), nodePointerLeave: vi.fn() }))
vi.mock('../interaction', () => ({ interaction: told }))
// Going inside is watched, not run: the rows of the click read what it was handed.
vi.mock('../../ui/linked/goInside', () => ({ goInsideByPress: vi.fn(() => Promise.resolve(true)) }))

/*
 * The chip of a shape with a diagram inside, in a react-three-fiber scene with no graphics card behind it: what
 * it does to the canvas while the pointer is on it. What it says is said by the card of its shape (src/ui/whatIs).
 */

// What the app's canvas does when it mounts: every three.js class can be written as an element.
extend(THREE as unknown as Parameters<typeof extend>[0])

type Handled = Object3D & {
  __r3f?: {
    handlers: {
      onPointerMove?: (event: ThreeEvent<PointerEvent>) => void
      onPointerOut?: () => void
      onPointerDown?: (event: ThreeEvent<PointerEvent>) => void
      onClick?: (event: ThreeEvent<MouseEvent>) => void
    }
  }
}

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let canvas: HTMLCanvasElement

/** The part of the chip that takes the pointer. */
function target(): Handled {
  let found: Handled | undefined
  store.getState().scene.traverse((object: Handled) => {
    if (object.__r3f?.handlers.onPointerMove) found = object
  })
  if (!found) throw new Error('The chip takes no pointer')
  return found
}

/**
 * The pointer comes onto the chip, with nothing in front of it unless `inFront` names what its ray meets first.
 * Answers whether the chip kept the move from what lies behind it.
 */
function pointAtTheChip(inFront: Object3D[] = []): boolean {
  const chip = target()
  let kept = false
  const move = { object: chip, intersections: [...inFront, chip].map((object) => ({ object })), distance: Infinity, stopPropagation: () => void (kept = true) }
  act(() => chip.__r3f?.handlers.onPointerMove?.(move as unknown as ThreeEvent<PointerEvent>))
  return kept
}

beforeEach(() => {
  vi.clearAllMocks()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ tool: 'select', exporting: false, gesture: null })
  canvas = document.createElement('canvas')
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: canvas,
    shadowMap: { enabled: true, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  root = createRoot(canvas)
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 } })
  act(() => {
    store = root.render(
      <NodeBadge nodeId="ci" kind="box" size={{ width: 160, depth: 80, height: 20 }} fill="#336699" background="#0f2440" onBackground={false} opacity={1} pickable front={false} />,
    )
  })
})

afterEach(() => {
  act(() => root.unmount())
})

describe('the chip of a shape with a diagram inside, while it is pointed at', () => {
  it('shows the hand of a button', () => {
    pointAtTheChip()

    expect(canvas.style.cursor).toBe('pointer')
  })

  it('writes no title on the canvas: the browser’s own tooltip would say what the card of its shape says', () => {
    pointAtTheChip()

    expect(canvas.hasAttribute('title')).toBe(false)
  })

  it('counts as pointing at its shape: it says so to the stage, so that the shape’s card comes on the chip as on the body', () => {
    pointAtTheChip()

    expect(told.nodePointerEnter).toHaveBeenLastCalledWith('ci')
  })

  it('keeps the pointer from what lies behind it: a connector whose reach passes the chip does not take the hover from the shape', () => {
    expect(pointAtTheChip()).toBe(true)
  })

  it('takes its word back when the pointer has left it: the shape says for itself whether the pointer went on to it', () => {
    pointAtTheChip()
    act(() => target().__r3f?.handlers.onPointerOut?.())

    expect(told.nodePointerLeave).toHaveBeenCalledExactlyOnceWith('ci')
  })

  it('says nothing for its shape and keeps nothing from what lies behind while something in front of it would take the press', () => {
    expect(pointAtTheChip([new THREE.Object3D()])).toBe(false)

    expect(told.nodePointerEnter).not.toHaveBeenCalled()
    expect(canvas.style.cursor).toBe('')
  })

  it('hands the cursor back when the pointer has left it', () => {
    pointAtTheChip()
    act(() => target().__r3f?.handlers.onPointerOut?.())

    expect(canvas.style.cursor).toBe('')
  })
})

describe('a click on the chip of a shape with a diagram inside', () => {
  const went = vi.mocked(goInsideByPress)
  /** Whoever the app says answers a click that goes inside a shape: watched. */
  const answers = vi.fn<(click: MouseEvent | undefined, nodeId: string, plain: () => void) => void>()

  beforeEach(() => clicksInsideAreAnsweredBy(answers))

  /** A press on the chip and the click that follows it, `moved` pixels from where the press began. Answers the click. */
  function click({ button = 0, moved = 0, ctrlKey = false }: { button?: number; moved?: number; ctrlKey?: boolean } = {}): MouseEvent {
    const chip = target()
    const released = new MouseEvent('click', { button, ctrlKey })
    act(() => {
      chip.__r3f?.handlers.onPointerDown?.({ nativeEvent: new MouseEvent('pointerdown', { button, ctrlKey }) } as unknown as ThreeEvent<PointerEvent>)
      chip.__r3f?.handlers.onClick?.({ nativeEvent: released, delta: moved, stopPropagation: () => {} } as unknown as ThreeEvent<MouseEvent>)
    })
    return released
  }

  it('is handed, with the Select tool, to whoever answers clicks that go inside, and its plain click goes inside as it always did', () => {
    const released = click()
    expect(answers.mock.calls).toEqual([[released, 'ci', expect.any(Function)]])
    expect(went.mock.calls).toEqual([])
    answers.mock.calls[0][2]()
    expect(went.mock.calls).toEqual([['ci']])
  })

  it('goes inside as it always did under the Hand tool, whatever key is held: nobody is asked', () => {
    act(() => useUI.setState({ tool: 'hand' }))
    click({ ctrlKey: true })
    expect([answers.mock.calls, went.mock.calls]).toEqual([[], [['ci']]])
  })

  it.each<[string, () => void]>([
    ['a press that turned into a drag', () => void click({ moved: 9, ctrlKey: true })],
    ['a press of another button', () => void click({ button: 2, ctrlKey: true })],
    [
      'a press that ended the typing of a label',
      () => {
        useUI.setState({ editing: { type: 'node', id: 'ci' } as never })
        click({ ctrlKey: true })
        useUI.setState({ editing: null })
      },
    ],
  ])('is no click of the chip after %s: nobody is asked and nothing goes inside', (_after, press) => {
    press()
    expect([answers.mock.calls, went.mock.calls]).toEqual([[], []])
  })
})
