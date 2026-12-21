import type * as THREE from 'three'
import { expect } from 'vitest'

/** Holds that a geometry can be drawn: it has corners, every number of them is finite, every normal is one long, and every triangle names corners that are there. */
export function expectSoundGeometry(geometry: THREE.BufferGeometry): void {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const index = geometry.getIndex()
  expect(position.count).toBeGreaterThan(0)
  expect(normal.count).toBe(position.count)
  for (let i = 0; i < position.count; i++) {
    expect(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))).toBe(true)
    expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 3)
  }
  if (index) {
    expect(index.count % 3).toBe(0)
    for (let i = 0; i < index.count; i++) expect(index.getX(i)).toBeLessThan(position.count)
  }
}
