import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { HIT_SLOP } from '../stage/sheets/tabHit'
import { sideMet } from './sideHit'

/*
 * A camera that looks straight down on the plane of a sheet from 1,000 units up, on a stage of 800 by 800 px
 * that shows 800 by 800 units: a unit of the plane is a px of the page, x across it and z down it.
 */
const VIEW = { width: 800, height: 800 }

function cameraFrom(position: [number, number, number]): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-400, 400, 400, -400, 1, 5000)
  camera.position.set(...position)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  return camera
}

/** The ray of a pointer over that point of the plane. */
function rayOver(camera: THREE.Camera, x: number, z: number): THREE.Ray {
  const direction = camera.getWorldDirection(new THREE.Vector3())
  return new THREE.Ray(new THREE.Vector3(x, 0, z).addScaledVector(direction, -1000), direction)
}

const FROM = new THREE.Vector3(200, 0, -100)
const TO = new THREE.Vector3(200, 0, 100)

describe('a side of a sheet under the ray of the pointer', () => {
  const above = cameraFrom([0, 1000, 0])

  it('is met within the px that a name tab forgives, on either side of it and along its whole length', () => {
    for (const [x, z] of [[200, 0], [200 - HIT_SLOP + 1, 60], [200 + HIT_SLOP - 1, -60], [200, 100 + HIT_SLOP - 1]]) {
      expect(sideMet(rayOver(above, x, z), above, VIEW, FROM, TO, 'x'), `${x}, ${z}`).not.toBeNull()
    }
  })

  it('is not met further off: well inside the sheet, outside it and past its ends the press is not the side’s', () => {
    for (const [x, z] of [[200 - HIT_SLOP - 2, 0], [200 + HIT_SLOP + 2, 0], [0, 0], [200, 100 + HIT_SLOP + 2]]) {
      expect(sideMet(rayOver(above, x, z), above, VIEW, FROM, TO, 'x'), `${x}, ${z}`).toBeNull()
    }
  })

  it('says the point of the side nearest the ray, and is taken before the plane that it lies on', () => {
    const met = sideMet(rayOver(above, 203, 40), above, VIEW, FROM, TO, 'x')!
    expect(met.point.toArray().map(Math.round)).toEqual([200, 0, 40])
    expect(met.distance).toBeLessThan(1000)
    expect(met.distance).toBeGreaterThan(1000 - 2 * HIT_SLOP)
  })

  it('shows the two-way arrow of the way it moves on the screen', () => {
    expect(sideMet(rayOver(above, 200, 0), above, VIEW, FROM, TO, 'x')?.cursor).toBe('ew-resize')
    expect(sideMet(rayOver(above, 0, 200), above, VIEW, new THREE.Vector3(-100, 0, 200), new THREE.Vector3(100, 0, 200), 'z')?.cursor).toBe('ns-resize')
  })

  it('is not met where the plane of the sheet is seen edge-on', () => {
    const level = cameraFrom([0, 20, 1000])
    expect(sideMet(rayOver(level, 200, 0), level, VIEW, FROM, TO, 'x')).toBeNull()
  })
})
