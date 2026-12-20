import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../model/types'
import type { RoutedEdge } from './routeTypes'
import { ROUTE_METRICS } from './routing'
import { bySearchAlone } from './testing/bySearchAlone'
import { MADE_DRAWINGS } from './testing/madeDrawings'
import { routingOf } from './testing/routedOnce'

/**
 * The work of the router, counted. Each made drawing (./testing/madeDrawings.ts) is routed once, on a copy read
 * from the text of its file, and the file beside this row (routing.work.txt) holds a line for it: its shapes and
 * connectors, the search steps that routing it took (`searchSteps` of ./path.ts), how many of its routes pass
 * through a shape, and sixteen letters that change with any number of any of its routes.
 *
 * THE RULE: the search steps and the routes through a shape are pins. A change lowers a pin or leaves it. None
 * raises one, but a change that is meant to and says by how much. So the row first refuses a count over its pin,
 * and only then holds every line to the letter: `vitest run src/geometry/routing.work.test.ts -u` writes a lower
 * pin, a new mark and the line of a new drawing, and never a higher pin. A higher pin is typed into the file.
 *
 * A row here counts steps and reads no clock: the same search costs the same steps on every machine, busy or not.
 */

const FILE = './routing.work.txt'

/** What routing one drawing took and gave. */
interface Work {
  shapes: number
  connectors: number
  steps: number
  through: number
  mark: string
}

/** A text as sixteen letters: two sums that each mix every letter of it in. */
function sixteenLetters(text: string): string {
  let [first, second] = [0x811c9dc5, 0x9747b28c]
  for (let at = 0; at < text.length; at++) {
    const letter = text.charCodeAt(at)
    first = Math.imul(first ^ letter, 0x01000193)
    second = Math.imul(second ^ letter, 0x85ebca6b) ^ (second >>> 13)
  }
  return [first, second].map((sum) => (sum >>> 0).toString(16).padStart(8, '0')).join('')
}

/** Routes the drawing once and says what that took. */
function workOf(drawing: ArchDocument): Work {
  const { doc, routes, steps, through } = routingOf(drawing)
  return { shapes: Object.keys(doc.nodes).length, connectors: routes.size, steps, through: through.size, mark: sixteenLetters(JSON.stringify([...routes.entries()])) }
}

const lineOf = (name: string, work: Work): string =>
  `${name}: ${work.shapes} shapes, ${work.connectors} connectors, ${work.steps} search steps, ${work.through} routes through a shape, all routes ${work.mark}`

/** The pins of the file as it stands, by the name of their drawing. A drawing with no line yet has none. */
function pinsOfTheFile(): Map<string, Pick<Work, 'steps' | 'through'>> {
  let text = ''
  try {
    text = readFileSync(fileURLToPath(new URL(FILE, import.meta.url)), 'utf8')
  } catch {
    // No file yet: every line is new.
  }
  const pins = new Map<string, Pick<Work, 'steps' | 'through'>>()
  for (const [, name, steps, through] of text.matchAll(/^(\S+): .* (\d+) search steps, (\d+) routes through a shape,/gm)) pins.set(name, { steps: Number(steps), through: Number(through) })
  return pins
}

describe('the work of the router on the made drawings', () => {
  // One row for both, in this order: a count over its pin is refused before the file is asked, so that writing the file anew cannot raise a pin.
  it('takes no more search steps and sends no more routes through a shape than the file beside this row says, and gives every route as the file marks it', async () => {
    const pins = pinsOfTheFile()
    const lines = MADE_DRAWINGS.map(({ name, make }) => {
      const work = workOf(make())
      const pin = pins.get(name)
      if (pin) {
        expect(work.steps, `${name}: search steps over the pin`).toBeLessThanOrEqual(pin.steps)
        expect(work.through, `${name}: routes through a shape over the pin`).toBeLessThanOrEqual(pin.through)
      }
      return lineOf(name, work)
    })
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot(FILE)
  })

  it.each(MADE_DRAWINGS)('takes the same search steps and gives the same routes when $name is opened and routed a second time', ({ make }) => {
    expect(workOf(make())).toEqual(workOf(make()))
  })
})

/**
 * What the walk (./wayRound.ts) changes on a made drawing, held against the same drawing routed by the search
 * alone. `through`: the routes through a shape by the search alone, and with the walk. `steps`: the search steps
 * that the walk takes on top: the search still runs whole for the connectors that ask it. `stepped`: the
 * connectors that are clear either way and lie a lane aside of where the search alone lays them, because a line
 * that now goes round runs beside them.
 */
interface WithTheWalk {
  through: [alone: number, walked: number]
  steps: number
  stepped: ID[]
}

const WITH_THE_WALK: Record<string, WithTheWalk> = {
  'open-rows': { through: [4, 4], steps: 0, stepped: [] },
  'rows-with-fat-shapes': { through: [11, 11], steps: 0, stepped: [] },
  'strewn-close': { through: [55, 55], steps: 0, stepped: [] },
  'persons-in-close-rows': { through: [1, 1], steps: 0, stepped: [] },
  // Five connectors between the layers ask; the walk finds no way for any, and the routes of the search stand.
  'two-layers': { through: [13, 13], steps: 22_302, stepped: [] },
  // Three lines from the closed side of the yard go round to its gate; a curved one and one with a side said do not ask.
  'yard-with-one-gate': { through: [5, 2], steps: 35_781, stepped: ['c4', 'c9'] },
}

/** True where the second route has the sides of the first and every corner within a lane of the first's. */
function aLaneAside(alone: RoutedEdge, walked: RoutedEdge): boolean {
  const lane = ROUTE_METRICS.laneSpacing
  return (
    alone.sourceSide === walked.sourceSide &&
    alone.targetSide === walked.targetSide &&
    alone.points.length === walked.points.length &&
    alone.points.every((point, at) => Math.abs(point.x - walked.points[at].x) <= lane && Math.abs(point.z - walked.points[at].z) <= lane)
  )
}

describe('the made drawings with the walk, connector by connector against the search alone', () => {
  it.each(MADE_DRAWINGS)('$name: no route is newly through a shape, every clear route keeps its way to the number or steps a lane aside, and the walk costs the steps that this row says', ({ name, make }) => {
    const alone = bySearchAlone(() => routingOf(make()))
    const walked = routingOf(make())
    const ids = [...alone.routes.keys()]

    expect(ids.filter((id) => walked.through.has(id) && !alone.through.has(id))).toEqual([])
    const clearEitherWay = ids.filter((id) => !alone.through.has(id) && !walked.through.has(id))
    const elsewhere = clearEitherWay.filter((id) => JSON.stringify(alone.routes.get(id)) !== JSON.stringify(walked.routes.get(id)))
    expect(elsewhere.filter((id) => !aLaneAside(alone.routes.get(id)!, walked.routes.get(id)!))).toEqual([])

    expect({ through: [alone.through.size, walked.through.size], steps: walked.steps - alone.steps, stepped: elsewhere }).toEqual(WITH_THE_WALK[name])
  })
})
