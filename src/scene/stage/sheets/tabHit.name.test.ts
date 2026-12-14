import type { Raycaster } from 'three'
import { describe, expect, it } from 'vitest'
import { nameOnRay, registerName } from './tabHit'

/**
 * Which name a ray lands on (`nameOnRay`): asked by the stage for a press and for the pointer at rest, of the
 * names that have said where their plates are (`registerName`). A plate is stood in for by a span of x and how
 * far along a ray it lies.
 */
const ray = (x: number) => ({ origin: { x, y: 900, z: 0 }, direction: { x: 0, y: -1, z: 0 } })
const plate = (from: number, to: number, distance: number) => (raycaster: Raycaster) => (raycaster.ray.origin.x >= from && raycaster.ray.origin.x <= to ? distance : null)

describe('the name of a layer that a ray lands on', () => {
  it('is the one whose plate the ray meets, with how far along the ray; none where the ray meets no plate', () => {
    const forget = [registerName('base', plate(0, 40, 900)), registerName('top', plate(100, 140, 500))]
    expect(nameOnRay(ray(20))).toEqual({ layerId: 'base', distance: 900 })
    expect(nameOnRay(ray(120))).toEqual({ layerId: 'top', distance: 500 })
    expect(nameOnRay(ray(60))).toBeNull()
    for (const call of forget) call()
    expect(nameOnRay(ray(20))).toBeNull()
  })

  it('is the nearer of two whose plates lie one behind the other', () => {
    const forget = [registerName('base', plate(0, 40, 900)), registerName('top', plate(30, 70, 500))]
    expect(nameOnRay(ray(35))).toEqual({ layerId: 'top', distance: 500 })
    for (const call of forget) call()
  })

  it('hands the plates the ray as it was asked: where it begins and which way it goes', () => {
    let seen: { origin: number[]; direction: number[] } | null = null
    const forget = registerName('base', (raycaster) => {
      seen = { origin: raycaster.ray.origin.toArray(), direction: raycaster.ray.direction.toArray() }
      return null
    })
    nameOnRay({ origin: { x: 1, y: 2, z: 3 }, direction: { x: 0, y: 0, z: -1 } })
    expect(seen).toEqual({ origin: [1, 2, 3], direction: [0, 0, -1] })
    forget()
  })

  it('forgets a name that has gone, and one that was replaced is not taken back by the old one', () => {
    const forgetBase = registerName('base', plate(0, 40, 900))
    const forgetAgain = registerName('base', plate(100, 140, 900))
    forgetBase()
    expect(nameOnRay(ray(20))).toBeNull()
    expect(nameOnRay(ray(120))).toEqual({ layerId: 'base', distance: 900 })
    forgetAgain()
    expect(nameOnRay(ray(120))).toBeNull()
  })
})
