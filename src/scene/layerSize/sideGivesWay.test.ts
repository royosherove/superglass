import * as THREE from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { sideGivesWay } from './sideGivesWay'

/*
 * Who keeps the pointer where a side of a sheet runs, on the real document store. The stage is stood in for by
 * two answers: the loop whose line is under the pointer and the band of a Sankey that is, and how often each
 * was asked.
 */

const loop = vi.hoisted(() => ({ under: null as string | null, asked: 0 }))
const band = vi.hoisted(() => ({ under: null as string | null, asked: 0 }))

vi.mock('../interaction', () => ({
  homeLoopUnderPointer: () => {
    loop.asked++
    return loop.under
  },
  bandUnderPointer: () => {
    band.asked++
    return band.under
  },
}))

/** A line of sight straight down onto that place of the ground. */
const down = (x: number, z: number) => new THREE.Ray(new THREE.Vector3(x, 500, z), new THREE.Vector3(0, -1, 0))
const ON_THE_SHAPE = down(0, 0)
const ON_NOTHING = down(900, 900)

beforeEach(() => {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Ground', 0, 'ground')]
  doc.groundLayerId = 'ground'
  doc.nodes.a = createNode({ id: 'a', layerId: 'ground', x: 0, z: 0 })
  useDoc.getState().setDocument(doc)
  loop.under = null
  loop.asked = 0
  band.under = null
  band.asked = 0
})

describe('a side of a sheet under the pointer', () => {
  it('gives way to the line of a loop that is under the pointer', () => {
    loop.under = 'h1'
    expect(sideGivesWay(ON_NOTHING)).toBe(true)
  })

  it('gives way to a band of a Sankey that is under the pointer', () => {
    band.under = 'e1'
    expect(sideGivesWay(ON_NOTHING)).toBe(true)
  })

  it('gives way to a shape on the line of sight, and asks for no loop and no band there', () => {
    loop.under = 'h1'
    band.under = 'e1'
    expect(sideGivesWay(ON_THE_SHAPE)).toBe(true)
    expect([loop.asked, band.asked]).toEqual([0, 0])
  })

  it('keeps the pointer where no name, no shape, no line of a loop and no band is', () => {
    expect(sideGivesWay(ON_NOTHING)).toBe(false)
  })
})
