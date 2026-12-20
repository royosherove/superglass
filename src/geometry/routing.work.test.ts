import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { searchSteps } from './path'
import { getRoutes } from './routing'
import { lengthInside } from './testing/insideShape'
import { MADE_DRAWINGS } from './testing/madeDrawings'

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

/** The drawing as a person opens it: written to the text of a file and read again, so that nothing of it was routed before. */
const asOpened = (drawing: ArchDocument): ArchDocument => parseDocument(JSON.parse(serializeDocument(drawing))).doc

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

/**
 * Routes the drawing once and says what that took. A route passes through a shape when some of its drawn line
 * lies inside the box of a shape that is neither of its ends and stands on the layer of one of them.
 */
function workOf(drawing: ArchDocument): Work {
  const doc = asOpened(drawing)
  const before = searchSteps()
  const routes = getRoutes(doc)
  const steps = searchSteps() - before
  const shapes = Object.values(doc.nodes)
  const through = Object.values(doc.edges).filter((edge) => {
    const route = routes.get(edge.id)
    const [from, to] = [doc.nodes[edge.source.nodeId], doc.nodes[edge.target.nodeId]]
    return route !== undefined && shapes.some((shape) => shape !== from && shape !== to && (shape.layerId === from.layerId || shape.layerId === to.layerId) && lengthInside(route, shape) > 0)
  }).length
  return { shapes: shapes.length, connectors: routes.size, steps, through, mark: sixteenLetters(JSON.stringify([...routes.entries()])) }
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
