import { expect, it, vi } from 'vitest'
import { convexHull } from '../art/flatten'
import { exactRoutes } from '../geometry/routing'
import { loadSample } from '../samples'
import type { layOutNames } from '../scene/names/nameRules'
import { boxMeetsQuad, NAME_CLEAR } from '../scene/names/nameRules'
import { hiddenIn3d, USUAL } from './hiddenIn3d'
import { opened, PICTURE_SIZE } from './pictureNames'

/* Where a picture of the 3D view has the titles of zones: what it lays out is read from the rule that the page asks as well. */

type Laid = { asks: Parameters<typeof layOutNames>[0]; stage: Parameters<typeof layOutNames>[1]; names: ReturnType<typeof layOutNames>['names'] }
const laid = vi.hoisted(() => [] as unknown[])
vi.mock('../scene/names/nameRules', async (actual) => {
  const rules = await actual<{ layOutNames: typeof layOutNames }>()
  return { ...rules, layOutNames: (...given: Parameters<typeof layOutNames>) => {
    const layout = rules.layOutNames(...given)
    laid.push({ asks: given[0], stage: given[1], names: layout.names })
    return layout
  } }
})

/** The titles of a picture from so far round of the usual side: whether each is shown, and the shapes outside its zone that it stands at. */
function titles(id: string, round: number): Array<{ shown: boolean; at: string[] }> {
  const view = opened(loadSample(id)!, null)!
  laid.length = 0
  hiddenIn3d(view, exactRoutes(view), PICTURE_SIZE, { ...USUAL, round: USUAL.round + round })
  const [{ asks, stage, names }] = laid as Laid[]
  return asks.filter(({ lies }) => lies === 'corner').map((ask) => {
    const put = names.get(ask.id)
    return { shown: put !== undefined, at: put ? stage.shapes.flatMap(({ id: shape, body }) => (body && !stage.standsIn!(shape, ask.id) && boxMeetsQuad(put.box, convexHull(body), NAME_CLEAR) ? [view.nodes[shape].label] : [])) : [] }
  })
}

it.each(['layered-system', 'agent-platform-2027', 'abstract-factory'])('no title stands at a shape outside its zone in %s, from any side', (id) => {
  const seen = [0, 45, 90, 135, 180, 225, 270, 315].flatMap((round) => titles(id, round))
  expect(seen.length).toBeGreaterThan(5)
  expect(seen.flatMap(({ at }) => at)).toEqual([])
})

it.each([
  ['layered-system', 2, 0],
  // Five zones of the catalogue of shapes are smaller than their titles and stand close between others: there is no room round them that is clear of the other names.
  ['factory-pack', 3, 5],
  ['data-flows', 8, 0],
  ['abstract-factory', 3, 0],
])('%s opens with %s small titles shown, and %s left out', (id, shown, left) => {
  const seen = titles(id, 0)
  expect([seen.filter((one) => one.shown).length, seen.filter((one) => !one.shown).length]).toEqual([shown, left])
})
