import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { stackOf } from '../model/testing/storeyStack'
import { ISO_POLAR } from '../scene/stage/constants'
import { frameContent } from '../scene/stage/rig/framing'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { MORE_NAMES } from '../scene/stage/sheets/namePlate'
import { TAB } from '../scene/stage/sheets/tabSlide'
import { hideCutNames, stagePoints } from './capture'

/**
 * A column of layer names that leaves names out ends with a plate that counts them
 * (scene/stage/sheets/namePlate.ts, `platesOf`). The frame of a picture and the fit of the stage count the four
 * corners of that plate with those of the names, and nothing more for a column that is drawn whole. Where the
 * frame of a picture cuts that plate, the picture leaves it out as it leaves out a name that it cuts.
 */

/** The plates that the fit and the frame were handed, each list as `platesOf` answered it. */
const handed = vi.hoisted(() => ({ plates: [] as { width: number; down: number }[][] }))
vi.mock('../scene/stage/sheets/namePlate', async (original) => {
  const real = await original<typeof import('../scene/stage/sheets/namePlate')>()
  return {
    ...real,
    platesOf: (...asked: Parameters<typeof real.platesOf>) => {
      const plates = real.platesOf(...asked)
      handed.plates.push(plates)
      return plates
    },
  }
})

const STAGE = { width: 1600, height: 900 }
const SOUTH_EAST = Math.PI / 4

/** A plaza under so many stalls of one storey, on the stage in the 3D view. */
function stalls(count: number): void {
  useDoc.getState().setDocument(stackOf(['plaza', ...[...Array(count).keys()].map((at) => (at === 0 ? 'stall0' : `stall${at}+`))], [['plaza', 60]]))
  useUI.setState({ viewMode: '3d' })
  handed.plates.length = 0
}

function camera(): THREE.PerspectiveCamera {
  const lens = new THREE.PerspectiveCamera(35, STAGE.width / STAGE.height, 1, 100000)
  lens.position.set(3000, 2600, 3000)
  lens.lookAt(0, 120, 0)
  lens.updateMatrixWorld()
  return lens
}

/** How many points the names of the layers bring into the frame of a picture. */
const pointsOfNames = (): number => stagePoints({ camera: camera(), stage: STAGE }).length - stagePoints().length

describe('the plate that counts the names left out of a column', () => {
  afterEach(() => useDoc.getState().setDocument(createDocument()))

  it.each([
    [200, 14],
    [13, 14],
    [12, 13],
    [3, 4],
  ])('is in the frame of a picture by its four corners: with %d layers on one storey over a ground layer, %d plates', (count, plates) => {
    stalls(count)
    expect(pointsOfNames()).toBe(plates * 4)
  })

  it.each([
    [200, 14],
    [13, 14],
    [12, 13],
    [3, 4],
  ])('is in the fit of the stage: with %d layers on one storey over a ground layer, each look at the names counts %d plates', (count, plates) => {
    stalls(count)
    expect(frameContent('all', SOUTH_EAST, ISO_POLAR, STAGE, { spatial: true, lens: false })).not.toBeNull()
    const names = Math.min(count, 12) + 1
    expect(handed.plates.length).toBeGreaterThan(0)
    expect(handed.plates.length % names).toBe(0)
    expect(handed.plates.flat()).toHaveLength((handed.plates.length / names) * plates)
  })

  it('is left out of a picture whose frame cuts it, alone where the name above it is whole in the frame', () => {
    /** A plate as the stage draws one, 40 wide, its lower left corner at `x`, `y` of the group that holds it. */
    const plateAt = (name: string, x: number, y: number): THREE.Group => {
      const plate = new THREE.Group()
      plate.name = name
      plate.userData = { width: 40, height: TAB.height }
      plate.position.set(x, y, 0)
      return plate
    }
    const scene = new THREE.Scene()
    const name = plateAt('sheet-tab', -20, -90)
    const cut = plateAt(MORE_NAMES, 0, -(TAB.height + TAB.gap))
    const above = plateAt('sheet-tab', -20, 20)
    const whole = plateAt(MORE_NAMES, 0, -(TAB.height + TAB.gap))
    name.add(cut)
    above.add(whole)
    scene.add(name, above)
    scene.updateMatrixWorld(true)
    const square = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 1000)
    square.position.set(0, 0, 500)
    square.updateMatrixWorld()
    expect(hideCutNames(scene, square)).toEqual([cut])
    expect([name, cut, above, whole].map((plate) => plate.visible)).toEqual([true, false, true, true])
  })
})
