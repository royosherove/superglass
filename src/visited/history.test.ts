import { describe, expect, it } from 'vitest'
import { drawingRenamed, KEPT_PLACES, landed, NOWHERE, standsOn, step, visit } from './history'
import type { Place, Standing, Visited } from './history'

/** A seeded chance, so that a walk that fails can be walked again. */
function chance(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state % below
  }
}

const WAYS: readonly (readonly string[])[] = [[], ['n_door'], ['n_door', 'n_inner']]
const all = (): boolean => true
const there = (): Standing => 'there'

function place(way: readonly string[], nodeIds: readonly string[], edgeIds: readonly string[] = []): Place {
  return { drawing: 'd_one', way, nodeIds, edgeIds, said: nodeIds.join('+') }
}

/** A place of one, two or three shapes of a diagram, by chance. */
function anyPlace(pick: (below: number) => number): Place {
  const way = WAYS[pick(WAYS.length)]
  const first = pick(6)
  const ids = Array.from({ length: 1 + pick(3) }, (_, index) => `n_${way.length}_${first + index}`)
  return place(way, ids)
}

/** A list made by a walk of visits and presses, each press landed where it lands. */
function walked(pick: (below: number) => number, steps: number): Visited {
  let visited = NOWHERE
  for (let index = 0; index < steps; index++) {
    const move = pick(4)
    if (move < 2) visited = visit(visited, anyPlace(pick), all)
    else {
      const to = step(visited, move === 2 ? 'back' : 'forward', there, 'on').to
      if (to !== null) visited = landed(visited, to)
    }
  }
  return visited
}

const SEEDS = Array.from({ length: 200 }, (_, index) => index + 1)

describe('the places a person visited: the rule, held by generated walks', () => {
  it('back then forward is where one stood', () => {
    for (const seed of SEEDS) {
      const visited = walked(chance(seed), 40)
      const back = step(visited, 'back', there, 'on').to
      if (back === null) continue
      expect(step(landed(visited, back), 'forward', there, 'on').to, `seed ${seed}`).toBe(visited.at)
    }
  })

  it('nothing is forward after a visit of another place', () => {
    for (const seed of SEEDS) {
      const pick = chance(seed)
      const visited = walked(pick, 40)
      const after = visit(visited, place(['n_elsewhere'], [`n_new_${seed}`]), all)
      expect(after.at, `seed ${seed}`).toBe(after.places.length - 1)
      expect(step(after, 'forward', there, 'on').to, `seed ${seed}`).toBeNull()
    }
  })

  it('what is forward stays after the present place again, after one that grows it and after one that only lost ids', () => {
    for (const seed of SEEDS) {
      const visited = walked(chance(seed), 40)
      const present = visited.places[visited.at]
      if (!present) continue
      const forward = visited.places.slice(visited.at + 1)
      const again = visit(visited, { ...present, nodeIds: [...present.nodeIds].reverse() }, all)
      expect(again, `seed ${seed}: again`).toBe(visited)
      const grown = visit(visited, { ...present, nodeIds: [...present.nodeIds, 'n_more'] }, all)
      expect(grown.places.slice(grown.at + 1), `seed ${seed}: grown`).toEqual(forward)
      expect(grown.places[grown.at].nodeIds, `seed ${seed}: grown`).toContain('n_more')
      expect(grown.places.length, `seed ${seed}: grown`).toBe(visited.places.length)
      if (present.nodeIds.length < 2) continue
      const [lost, ...kept] = present.nodeIds
      expect(visit(visited, { ...present, nodeIds: kept }, (id) => id !== lost), `seed ${seed}: lost`).toBe(visited)
    }
  })

  it('off the present place "Go back" lands on it and the list is as it was', () => {
    for (const seed of SEEDS) {
      const visited = walked(chance(seed), 40)
      if (visited.at < 0) continue
      const to = step(visited, 'back', there, 'off').to
      expect(to, `seed ${seed}`).toBe(visited.at)
      expect(landed(visited, visited.at), `seed ${seed}`).toBe(visited)
      expect(step(visited, 'forward', there, 'off').to, `seed ${seed}`).toBe(step(visited, 'forward', there, 'on').to)
    }
  })

  it('never a landing on a place that is gone, and every place between is named as passed over', () => {
    for (const seed of SEEDS) {
      const pick = chance(seed)
      const visited = walked(pick, 40)
      const gone = new Set(visited.places.filter(() => pick(3) === 0))
      const standing = (at: Place): Standing => (gone.has(at) ? 'gone' : 'there')
      for (const by of ['back', 'forward'] as const) {
        for (const stage of ['on', 'off'] as const) {
          const { to, passed } = step(visited, by, standing, stage)
          if (to !== null) expect(gone.has(visited.places[to]), `seed ${seed}`).toBe(false)
          expect(passed.every((at) => gone.has(at)), `seed ${seed}`).toBe(true)
          const from = by === 'back' && stage === 'off' ? visited.at : visited.at + (by === 'back' ? -1 : 1)
          if (to !== null) expect(passed.length, `seed ${seed}`).toBe(Math.abs(to - from))
        }
      }
    }
  })

  it(`keeps ${KEPT_PLACES} places and no more: the oldest give way`, () => {
    let visited = NOWHERE
    for (let index = 0; index < KEPT_PLACES + 20; index++) visited = visit(visited, place([], [`n_${index}`]), all)
    expect(visited.places).toHaveLength(KEPT_PLACES)
    expect(visited.at).toBe(KEPT_PLACES - 1)
    expect(visited.places[0].nodeIds).toEqual(['n_20'])
  })
})

describe("a worked example", () => {
  const webhook = place([], ['n_webhook'])
  const staging = place([], ['n_staging'])

  it('a new session lands nowhere either way; one place visited: still nowhere', () => {
    expect(step(NOWHERE, 'back', there, 'off').to).toBeNull()
    expect(step(NOWHERE, 'forward', there, 'off').to).toBeNull()
    const one = visit(NOWHERE, webhook, all)
    expect(step(one, 'back', there, 'on').to).toBeNull()
    expect(step(one, 'forward', there, 'on').to).toBeNull()
  })

  it('a second place lights "Go back"; back lights "Go forward"; a new place after going back drops what was forward', () => {
    const two = visit(visit(NOWHERE, webhook, all), staging, all)
    expect(step(two, 'back', there, 'on').to).toBe(0)
    expect(step(two, 'forward', there, 'on').to).toBeNull()
    const back = landed(two, 0)
    expect(step(back, 'back', there, 'on').to).toBeNull()
    expect(step(back, 'forward', there, 'on').to).toBe(1)
    const product = visit(back, place([], ['n_product']), all)
    expect(product.places.map((at) => at.nodeIds[0])).toEqual(['n_webhook', 'n_product'])
    expect(step(product, 'forward', there, 'on').to).toBeNull()
  })

  it('beyond the letter: with one place visited and nothing highlighted "Go back" goes to that place', () => {
    expect(step(visit(NOWHERE, webhook, all), 'back', there, 'off').to).toBe(0)
  })
})

describe('a place of another drawing', () => {
  const far = { ...place([], ['n_far']), drawing: 'd_two' }
  const near = place([], ['n_near'])
  const visited = visit(visit(NOWHERE, far, all), near, all)

  it('is landed on where its drawing can be opened again, and passed over where it cannot', () => {
    const standing = (how: Standing) => (at: Place): Standing => (at.drawing === 'd_one' ? 'there' : how)
    expect(step(visited, 'back', standing('elsewhere'), 'on')).toEqual({ to: 0, passed: [] })
    expect(step(visited, 'back', standing('lost'), 'on')).toEqual({ to: null, passed: [far] })
  })

  it('with another drawing on the stage (off the present place) "Go back" lands on the present place itself', () => {
    const standing = (at: Place): Standing => (at.drawing === 'd_one' ? 'elsewhere' : 'there')
    expect(step(visited, 'back', standing, 'off').to).toBe(1)
  })

  it('an example opened anew: the places of the copy that left are the new copy\'s', () => {
    const renamed = drawingRenamed(visited, 'd_two', 'd_three')
    expect(renamed.places.map((at) => at.drawing)).toEqual(['d_three', 'd_one'])
    expect(renamed.at).toBe(visited.at)
    expect(drawingRenamed(visited, 'd_nine', 'd_three')).toBe(visited)
  })
})

describe('whether what is highlighted is the place', () => {
  const pair = place(['n_door'], ['n_a', 'n_b'], ['e_ab'])

  it('the same items in any order are; fewer, more or another diagram are not', () => {
    expect(standsOn(pair, { ...pair, nodeIds: ['n_b', 'n_a'] }, all)).toBe(true)
    expect(standsOn(pair, { ...pair, nodeIds: ['n_a'] }, all)).toBe(false)
    expect(standsOn(pair, { ...pair, nodeIds: ['n_a', 'n_b', 'n_c'] }, all)).toBe(false)
    expect(standsOn(pair, { ...pair, way: [] }, all)).toBe(false)
  })

  it('an item no hand reaches does not count; a place with none left is never stood on', () => {
    expect(standsOn(pair, { ...pair, nodeIds: ['n_a'] }, (id) => id !== 'n_b')).toBe(true)
    expect(standsOn(pair, { ...pair, nodeIds: [], edgeIds: [] }, () => false)).toBe(false)
  })
})
