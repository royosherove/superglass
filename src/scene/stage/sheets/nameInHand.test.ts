import { beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../../../store/uiStore'
import type { GestureKind } from '../../../store/uiStore'
import { keepHang, nameDragged } from './nameInHand'
import type { NameColumn } from './namePlate'

const OTHER_GESTURES: GestureKind[] = ['move', 'marquee', 'connect', 'homeLoop', 'resize', 'rotate', 'lift', 'pan', 'orbit']
const column = (down: number): NameColumn => ({ rect: { minX: 0, minZ: 0, maxX: 400, maxZ: 300 }, widest: 80, down, tall: 58 })

beforeEach(() => useUI.setState({ gesture: null, activeLayerId: 'ground' }))

describe('the layer whose name is being dragged now', () => {
  it('is the layer in hand when a drag of a name begins, stays that layer when a key takes another in hand, and is none once the drag has ended', () => {
    expect(nameDragged()).toBeNull()
    useUI.setState({ activeLayerId: 'services' })
    useUI.setState({ gesture: 'layerRaise' })
    expect(nameDragged()).toBe('services')
    useUI.setState({ activeLayerId: 'experience' })
    expect(nameDragged()).toBe('services')
    useUI.setState({ gesture: null })
    expect(nameDragged()).toBeNull()
  })

  it('is the layer of each drag in its turn', () => {
    useUI.setState({ activeLayerId: 'services', gesture: 'layerRaise' })
    useUI.setState({ gesture: null })
    useUI.setState({ activeLayerId: 'experience', gesture: 'layerRaise' })
    expect(nameDragged()).toBe('experience')
  })

  it('is none while a gesture of another kind holds', () => {
    for (const gesture of OTHER_GESTURES) {
      useUI.setState({ gesture })
      expect(nameDragged(), gesture).toBeNull()
    }
  })
})

describe('where a name hung in its last frame', () => {
  it('is kept in one value: every later frame writes into it and makes no new one', () => {
    const first = keepHang(null, column(0), 0)
    expect(first).toEqual({ column: column(0), slide: 0 })
    const moved = column(29)
    const second = keepHang(first, moved, 120)
    expect(second).toBe(first)
    expect(second.column).toBe(moved)
    expect(second.slide).toBe(120)
  })

  it('keeps the point of the plate that was pressed through the frames that follow', () => {
    const hang = keepHang(null, column(0), 0)
    expect(hang.pressed).toBeUndefined()
    hang.pressed = 31
    expect(keepHang(hang, column(29), 120).pressed).toBe(31)
  })
})
