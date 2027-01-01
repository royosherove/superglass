import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { heightOfPicture } from '../api/heightOfPicture'
import { smallNames } from '../api/pictureNames'
import { FIT_MARGIN } from '../geometry/fitMargin'
import { settledInto } from '../geometry/testing/sankeys'
import { createDocument, createNode } from '../model/defaults'
import { sankeysOf } from '../model/sankey'
import { withSankeyOf } from '../model/testing/sankeys'
import type { Link } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { barWords } from '../scene/sankey/labelPlace'
import { keepLayerNames } from '../scene/stage/sheets/nameTabs'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { stillFit } from './capture'

/** The words beside the bars of a Sankey lie past its outer bars: a fitted picture holds them whole, and what is reckoned of it counts them. */

const STAGE = { width: 1600, height: 1000 }

const LINKS: Record<string, readonly Link[]> = {
  'one source': [['Flour from the mill by the river', 'Bread', 60], ['Flour from the mill by the river', 'Cakes for the weekend market', 30]],
  'one end': [['Rye', 'Everything that the bakery sells in a week', 20], ['Wheat of the northern fields', 'Everything that the bakery sells in a week', 70]],
  'three columns': [['Sales in the shop', 'Till', 80], ['Orders by telephone', 'Till', 20], ['Till', 'Wages of the bakers', 55], ['Till', 'Rent of the house', 45]],
  'four columns': [['Milk from the farm', 'Dairy', 9], ['Dairy', 'Butter', 6], ['Dairy', 'Cream', 3], ['Butter', 'Croissants and brioches', 6], ['Cream', 'Cakes with strawberries', 3]],
  'small amounts': [['Salt and seeds of all kinds', 'Dough', 0.4], ['Dough', 'Loaves with a dark crust', 0.4]],
  'large amounts': [['Visitors of the town fair', 'Stall', 1_250_000], ['Stall', 'Those who bought a pretzel', 1_250_000]],
  'a slim bar': [['Yeast', 'Dough in the cellar', 1], ['Flour of the last harvest', 'Dough in the cellar', 99]],
  'a name that is cut': [['The names of the suppliers of the bakery are as long as the street that it stands on', 'Store', 5], ['Store', 'The names of its customers are longer still, and nobody reads them to the end', 5]],
  'many ends': Array.from({ length: 8 }, (_, at): Link => ['Oven of the old bakery', `Shelf number ${at + 1} on the left wall`, 10 + at]),
  'many sources': Array.from({ length: 8 }, (_, at): Link => [`Field number ${at + 1} behind the mill`, 'Mill at the end of the valley', 10 + at]),
}
const drawn = (links: readonly Link[]): ArchDocument => settledInto(withSankeyOf(createDocument('Bakery'), links))

/** A camera over the drawing: straight from above without perspective, as the flat view has it, or from the corner of the tilted view. */
function cameraOver(flat: boolean): THREE.Camera {
  const camera = flat ? new THREE.OrthographicCamera(-800, 800, 500, -500, 1, 100_000) : new THREE.PerspectiveCamera(35, STAGE.width / STAGE.height, 1, 100_000)
  if (flat) camera.up.set(0, 0, -1)
  camera.position.set(...((flat ? [0, 9000, 0] : [4000, 4900, 5700]) as [number, number, number]))
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  return camera
}

/** How far out of the middle of the fitted picture the words that reach furthest end, as a part of half the picture. */
function reachOfWords(doc: ArchDocument, flat: boolean): number {
  useDoc.getState().setDocument(doc)
  useUI.setState({ viewMode: flat ? '2d' : '3d' })
  const camera = cameraOver(flat)
  const fit = stillFit(camera, STAGE)!
  const words = sankeysOf(doc).flatMap(({ id }) => barWords(doc, id)).filter(({ fits }) => fits)
  expect(words.length).toBeGreaterThan(1)
  return Math.max(
    ...words.flatMap(({ box: { min, max } }) =>
      [min.x, max.x].flatMap((x) =>
        [min.z, max.z].map((z) => {
          const at = new THREE.Vector3(x, min.y, z).project(camera)
          return Math.max(Math.abs(at.x * fit.zoom + fit.x), Math.abs(at.y * fit.zoom + fit.y))
        }),
      ),
    ),
  )
}

describe('the words beside the bars of a Sankey', () => {
  afterEach(() => {
    keepLayerNames(true)
    useDoc.getState().setDocument(createDocument())
    useUI.setState({ viewMode: '3d', shownNodeIds: null })
  })

  it.each(Object.keys(LINKS))('are whole inside the margin of a fitted flat picture: %s', (name) => {
    expect(reachOfWords(drawn(LINKS[name]), true)).toBeLessThanOrEqual(1 - FIT_MARGIN + 1e-9)
  })

  it.each(['household-budget', 'energy-balance', 'shop-funnel', 'agent-run-tokens'])('are whole in the flat and in the tilted picture of the example %s', (id) => {
    for (const flat of [true, false]) expect(reachOfWords(loadSample(id)!, flat)).toBeLessThanOrEqual(1 - FIT_MARGIN + 1e-9)
  })

  it('are whole in a tilted picture with no sheets under them', () => {
    keepLayerNames(false)
    const doc = drawn(LINKS['a name that is cut'])
    expect(reachOfWords({ ...doc, settings: { ...doc.settings, showLayerPlanes: false } }, false)).toBeLessThanOrEqual(1 - FIT_MARGIN + 1e-9)
  })

  it('of bars that are out of sight take no room', () => {
    const doc = drawn(LINKS['three columns'])
    useDoc.getState().setDocument(doc)
    useUI.setState({ viewMode: '2d' })
    const camera = cameraOver(true)
    const whole = stillFit(camera, STAGE)!
    useUI.setState({ shownNodeIds: Object.values(doc.nodes).filter(({ label }) => label === 'Till').map(({ id }) => id) })
    expect(stillFit(camera, STAGE)!.zoom).toBeGreaterThan(whole.zoom * 1.2)
  })

  it('make the height that fits a flat picture smaller, as the drawing is wider by them', () => {
    const named = (from: string, to: string): number => heightOfPicture(drawn([[from, to, 5]]), null, 1600, { flat: true })!
    expect(named('Flour from the mill by the river', 'Cakes for the weekend market')).toBeLessThan(named('Rye', 'Bun'))
  })

  it('count in the size at which the names of a flat picture are reckoned', () => {
    const named = (from: string, to: string): number => {
      const doc = drawn([[from, to, 5]])
      const shop = createNode({ id: 'shop', layerId: doc.layers[0].id, x: 0, z: 900, label: 'The shop of the bakery in the old town' })
      return smallNames({ ...doc, nodes: { ...doc.nodes, shop } }, null, { width: 520, height: 4000 }).filter(({ id }) => id === 'shop').length
    }
    expect([named('Rye', 'Bun'), named('Flour from the mill by the river', 'Cakes for the weekend market')]).toEqual([0, 1])
  })
})
