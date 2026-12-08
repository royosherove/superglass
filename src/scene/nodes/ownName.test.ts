import { Group, Mesh, Object3D } from 'three'
import type { Material } from 'three'
import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { WORK_NAME_OUTLINE_PX } from './constants'
import { holdsAnotherName, ownName } from './ownName'

/**
 * The outline round the readable name of a shape with work in hand, far zoomed out (ownName.ts):
 * what the one rule asks about the name (onShape.test.ts holds the rule): whether another
 * name stands inside the outline, and where the ring reads the name from.
 */

describe('another name inside the outline', () => {
  const name: Box = { x: 100, y: 50, width: 60, height: 16 }
  const reach = WORK_NAME_OUTLINE_PX.gap

  it('is one whose whole box lies within the line; the name itself is none, nor a name that only meets it', () => {
    expect(holdsAnotherName(name, [[name], []])).toBe(false)
    expect(holdsAnotherName(name, [[{ ...name }], []])).toBe(false)
    expect(holdsAnotherName(name, [[name], [{ x: 110, y: 52, width: 30, height: 12 }]])).toBe(true)
    expect(holdsAnotherName(name, [[{ x: 100 - reach, y: 50 - reach, width: 60 + 2 * reach, height: 16 + 2 * reach }], [name]])).toBe(true)
    // It reaches out of the line on one side: the line gives way to it there (the graphics card leaves it out).
    expect(holdsAnotherName(name, [[name], [{ x: 110, y: 40, width: 30, height: 20 }]])).toBe(false)
    expect(holdsAnotherName(name, [[name], [{ x: 90, y: 30, width: 90, height: 60 }]])).toBe(false)
    expect(holdsAnotherName(name, [[], []])).toBe(false)
  })
})

describe('where the ring reads its shape’s name from', () => {
  const box: Box = { x: 10, y: 20, width: 40, height: 16 }
  /** A drawing: a shape's group with its ring, and the names' group with a plate for each of `named`. */
  function drawing(id: string, named: readonly string[], opacity = 1) {
    const scene = new Group()
    const shape = new Group()
    shape.name = `node:${id}`
    const ring = new Object3D()
    shape.add(ring)
    scene.add(shape)
    const names = new Group()
    names.name = 'shape-names'
    const plates = named.map((other) => {
      const plate = new Mesh()
      plate.name = `name:${other}`
      plate.material = { uniforms: { opacity: { value: opacity } } } as unknown as Material
      plate.userData = { box: other === id ? box : { x: 0, y: 0, width: 1, height: 1 } }
      names.add(plate)
      return plate
    })
    scene.add(names)
    return { scene, shape, ring, names, plates }
  }

  it('is the object the names leave in the scene for that shape, and no other shape’s whose id ends as its own does', () => {
    expect(ownName(drawing('b', ['a', 'ab', 'b']).ring)).toBe(box)
    expect(ownName(drawing('b', ['a', 'ab']).ring)).toBeNull()
    expect(ownName(drawing('ab', ['b', 'ab']).ring)).toBe(box)
  })

  it('is no name while the name is not shown: not in the drawing, or less than half there', () => {
    const { ring, plates } = drawing('a', ['a'])
    expect(ownName(ring)).toBe(box)
    plates[0].visible = false
    expect(ownName(ring)).toBeNull()
    expect(ownName(drawing('a', ['a'], 0.49).ring)).toBeNull()
    expect(ownName(drawing('a', ['a'], 0.5).ring)).toBe(box)
    expect(ownName(drawing('a', ['a'], 0).ring)).toBeNull()
  })

  it('is asked of the drawing the ring is in: a ring in no shape, a shape that is leaving and a drawing with no names have none; names made anew are found', () => {
    expect(ownName(new Object3D())).toBeNull()
    const leaving = drawing('a', ['a'])
    leaving.shape.name = 'node-leaving:a'
    expect(ownName(leaving.ring)).toBeNull()
    const one = drawing('a', ['a'])
    expect(ownName(one.ring)).toBe(box)
    one.scene.remove(one.names)
    expect(ownName(one.ring)).toBeNull()
    const anew = drawing('a', ['a'])
    one.scene.add(anew.names)
    expect(ownName(one.ring)).toBe(box)
  })
})
