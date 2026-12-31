import { afterEach, describe, expect, it } from 'vitest'
import { useUI } from '../../../store/uiStore'
import { DOT_SIDES } from '../dots'
import { useVisuals } from '../visuals'
import { sayHeldBack, zoomForDotsNow } from './dotsHeldBack'

/**
 * What the status line says while the pointer rests on a shape that holds a connection dot back.
 * The dots say which of them are held back (`sayHeldBack`; the real dots do in dotText.test.tsx); here the
 * sentence that follows from what they said and from where the pointer rests.
 */
const SOME = 'Zoom in to connect from the other sides.'
const ALL = 'Zoom in to connect from this shape.'

function restOn(nodeId: string | null): void {
  useVisuals.setState({ dotHostId: nodeId })
  useUI.setState({ hoveredNodeId: nodeId })
}

afterEach(() => {
  for (const nodeId of ['a', 'b']) for (const side of DOT_SIDES) sayHeldBack(nodeId, side, false)
  useVisuals.setState({ dotHostId: null, carriedTo: null, hotDot: null })
  useUI.setState({ hoveredNodeId: null })
})

describe('the sentence of a shape that holds a connection dot back', () => {
  it('says that zooming in brings the other sides while one side’s dot is held back, and while three are', () => {
    restOn('a')
    sayHeldBack('a', 'e', true)
    expect(zoomForDotsNow()).toBe(SOME)
    sayHeldBack('a', 'w', true)
    sayHeldBack('a', 's', true)
    expect(zoomForDotsNow()).toBe(SOME)
  })

  it('says that zooming in brings the shape its dots where every side’s dot is held back', () => {
    restOn('a')
    for (const side of DOT_SIDES) sayHeldBack('a', side, true)
    expect(zoomForDotsNow()).toBe(ALL)
  })

  it('counts a dot that lies under a name only where the shape offers no dot at all', () => {
    restOn('a')
    sayHeldBack('a', 'e', 'under a name')
    expect(zoomForDotsNow()).toBeNull()
    sayHeldBack('a', 'w', true)
    expect(zoomForDotsNow()).toBe(SOME)
    for (const side of ['n', 's'] as const) sayHeldBack('a', side, 'under a name')
    expect(zoomForDotsNow()).toBe(ALL)
    sayHeldBack('a', 'w', false)
    expect(zoomForDotsNow()).toBeNull()
  })

  it('is not said where every dot of the shape is offered, and leaves as the dots come back', () => {
    restOn('a')
    expect(zoomForDotsNow()).toBeNull()
    sayHeldBack('a', 'e', true)
    sayHeldBack('a', 'e', false)
    expect(zoomForDotsNow()).toBeNull()
  })

  it('is not said while a connector’s end is carried', () => {
    restOn('a')
    sayHeldBack('a', 'e', true)
    useVisuals.setState({ carriedTo: { nodeId: 'a', dot: null } })
    expect(zoomForDotsNow()).toBeNull()
    useVisuals.setState({ carriedTo: null })
    expect(zoomForDotsNow()).toBe(SOME)
  })

  it('is of the shape the pointer rests on: it leaves with the pointer, and another shape’s dots do not speak for it', () => {
    sayHeldBack('a', 'e', true)
    expect(zoomForDotsNow()).toBeNull()
    restOn('b')
    expect(zoomForDotsNow()).toBeNull()
    restOn('a')
    expect(zoomForDotsNow()).toBe(SOME)
    restOn(null)
    expect(zoomForDotsNow()).toBeNull()
  })

  it('leaves when the pointer leaves the shape’s face while its dots still stand, and is back on one of its dots', () => {
    restOn('a')
    sayHeldBack('a', 'e', true)
    useUI.setState({ hoveredNodeId: null })
    expect(zoomForDotsNow()).toBeNull()
    useVisuals.setState({ hotDot: { nodeId: 'a', side: 'n' } })
    expect(zoomForDotsNow()).toBe(SOME)
  })
})
