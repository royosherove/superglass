import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { aimOverheadLight, AMBIENT_INTENSITY, FILL_DIRECTION, KEY_DIRECTION, MATTE_GAIN, OVERHEAD_DIRECTION, shade } from './lighting'

describe('the light balance', () => {
  it('shows an upward face as exactly its own colour', () => {
    expect(shade(0, 1, 0)).toBeCloseTo(1, 10)
  })

  it('lets a slope that faces the key light catch a highlight, but only a mild one', () => {
    let brightest = 0
    for (let i = 0; i < 2000; i++) {
      const n = new THREE.Vector3().setFromSphericalCoords(1, (i / 2000) * Math.PI, i * 2.399963)
      brightest = Math.max(brightest, shade(n.x, n.y, n.z))
    }
    expect(brightest).toBeGreaterThan(1.05)
    expect(brightest).toBeLessThan(1.12)
  })

  it('shades the four sides differently, so a box reads as a solid from any direction', () => {
    const south = shade(0, 0, 1)
    const west = shade(-1, 0, 0)
    const east = shade(1, 0, 0)
    const north = shade(0, 0, -1)
    // the two faces seen from the default 3D view (south and east) are clearly apart, and both darker than the top
    expect(south).toBeGreaterThan(east + 0.2)
    expect(south).toBeLessThan(0.8)
    const sides = [south, west, east, north].sort((a, b) => a - b)
    for (let i = 1; i < sides.length; i++) expect(sides[i] - sides[i - 1]).toBeGreaterThan(0.08)
    expect(north).toBeGreaterThan(0.3)
    expect(shade(0, -1, 0)).toBeGreaterThan(0.25)
  })

  it('darkens a shadowed top face only gently', () => {
    const shadowed = shade(0, 1, 0, true)
    expect(shadowed).toBeGreaterThan(0.8)
    expect(shadowed).toBeLessThan(0.9)
  })

  it('comes from where it says: key from the south-west, fill from the east, shadows from almost straight above', () => {
    expect(KEY_DIRECTION.length()).toBeCloseTo(1)
    expect(FILL_DIRECTION.length()).toBeCloseTo(1)
    expect(OVERHEAD_DIRECTION.length()).toBeCloseTo(1)
    expect(KEY_DIRECTION.x).toBeLessThan(0)
    expect(KEY_DIRECTION.z).toBeGreaterThan(0)
    expect(KEY_DIRECTION.y).toBeGreaterThan(0.6)
    expect(FILL_DIRECTION.x).toBeGreaterThan(0.7)
    // a shape 240 above a sheet throws its shadow less than 70 units to the side
    expect((240 * Math.hypot(OVERHEAD_DIRECTION.x, OVERHEAD_DIRECTION.z)) / OVERHEAD_DIRECTION.y).toBeLessThan(70)
    expect(AMBIENT_INTENSITY).toBeGreaterThan(0)
    expect(MATTE_GAIN).toBeGreaterThan(1)
    expect(MATTE_GAIN).toBeLessThan(1.05)
  })
})

describe('aiming the overhead light', () => {
  const casters = [new THREE.Vector3(-400, 0, -200), new THREE.Vector3(500, 300, 250)]
  const corners: THREE.Vector3[] = []
  for (const x of [-400, 500]) for (const y of [0, 300]) for (const z of [-200, 250]) corners.push(new THREE.Vector3(x, y, z))

  function aimed(floor = -240) {
    const light = new THREE.DirectionalLight()
    light.shadow.mapSize.set(2048, 2048)
    aimOverheadLight(light, { casters: corners, floor })
    return light
  }

  it('shines along its direction', () => {
    const light = aimed()
    const toLight = light.position.clone().sub(light.target.position).normalize()
    expect(toLight.distanceTo(OVERHEAD_DIRECTION)).toBeLessThan(1e-6)
  })

  it('fits every caster inside the shadow camera, and reaches the floor their shadows land on', () => {
    const light = aimed()
    const camera = light.shadow.camera
    camera.updateMatrixWorld()
    for (const corner of corners) {
      const p = corner.clone().applyMatrix4(camera.matrixWorldInverse)
      expect(p.x).toBeGreaterThan(camera.left)
      expect(p.x).toBeLessThan(camera.right)
      expect(p.y).toBeGreaterThan(camera.bottom)
      expect(p.y).toBeLessThan(camera.top)
      expect(-p.z).toBeGreaterThan(camera.near)
      // the spot on the floor (y = −240) where this corner's shadow lands
      const landing = corner.clone().addScaledVector(OVERHEAD_DIRECTION, -(corner.y + 240) / OVERHEAD_DIRECTION.y)
      expect(landing.y).toBeCloseTo(-240)
      expect(-landing.applyMatrix4(camera.matrixWorldInverse).z).toBeLessThan(camera.far)
    }
    expect(casters.length).toBe(2)
  })

  it('does not move its frame for small changes of the content (no shimmer while dragging)', () => {
    const a = aimed().shadow.camera
    const nudged = corners.map((c) => c.clone().add(new THREE.Vector3(3, 0, -2)))
    const light = new THREE.DirectionalLight()
    light.shadow.mapSize.set(2048, 2048)
    aimOverheadLight(light, { casters: nudged, floor: -240 })
    const b = light.shadow.camera
    expect([b.left, b.right, b.top, b.bottom]).toEqual([a.left, a.right, a.top, a.bottom])
  })

  it('still aims the light when there is nothing to cast a shadow', () => {
    const light = new THREE.DirectionalLight()
    aimOverheadLight(light)
    expect(light.position.clone().sub(light.target.position).normalize().distanceTo(OVERHEAD_DIRECTION)).toBeLessThan(1e-6)
  })
})
