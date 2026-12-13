import { describe, expect, it } from 'vitest'
import { layoutHomeLoops, shownSpans } from '../geometry/homeLoopLayout'
import type { LoopTrip } from '../geometry/homeLoopArch'
import { createHomeLoop, putHomeLoop } from '../model/homeLoop'
import type { ArchDocument, ID } from '../model/types'
import type { HeadPlacement } from '../scene/edges/layout'
import { lapSecondsOf, travellerAt } from '../scene/homeLoops/drawn'
import { drawLoop, loopsToDraw } from '../scene/homeLoops/sheaves'
import { loadSample, SAMPLES } from './index'

/**
 * Every loop between two shapes on the examples, as it is laid and drawn: held to the number against the file
 * beside this one. A change that is meant to move such a loop writes the file anew (`vitest run -u` on this file).
 */

/** The examples that this row walks: those the file was written from. An example that is added later is held by its own rows. */
const WALKED = (
  'agent-platform-2027 ticket-to-pull-request review-bottleneck emails-filtered alarm-at-night agentcore-on-aws ticket-in-three-phases ' +
  'built-the-old-way built-the-fast-lane workflow-3d dev-workflow factory-pack ai-software-factory abstract-one-station abstract-factory ' +
  'open-factory-ticket-line open-factory-page-line whiteboard-workflow layered-system event-pipeline when-an-event-fails release-in-steps ' +
  'threats-and-fixes threats-in-layers c4-three-levels c4-deployment c4-in-layers five-loops inner-loop failed-run review-by-risk ' +
  'from-production line-to-finish tiny kitchen art-test loops loops-nested loops-play'
).split(' ')

/** The example with a loop from each shape to the next shape of the document, wherever the rules of a loop allow one, beside its own. */
function withMoreLoops(doc: ArchDocument): ArchDocument {
  const shapes = Object.keys(doc.nodes)
  shapes.forEach((home, at) => {
    const end: ID | undefined = shapes[at + 1]
    const loop = end ? createHomeLoop(doc, { id: `walked_${at}`, home, end }, doc) : null
    if (loop) putHomeLoop(doc, loop)
  })
  return doc
}

/** A text as sixteen letters: two sums that each mix every letter of it in. */
function digest(text: string): string {
  let [first, second] = [0x811c9dc5, 0x9747b28c]
  for (let at = 0; at < text.length; at++) {
    const letter = text.charCodeAt(at)
    first = Math.imul(first ^ letter, 0x01000193)
    second = Math.imul(second ^ letter, 0x85ebca6b) ^ (second >>> 13)
  }
  return [first, second].map((sum) => (sum >>> 0).toString(16).padStart(8, '0')).join('')
}

const TRIPS: readonly LoopTrip[] = ['wayOut', 'wayBack']
const PLACES = [0, 1, 2, 3, 4, 5, 6, 7].map((eighth) => eighth / 8 + 1 / 16)

/** One line for each loop of the example, `example/loop digest`: the digest of every number that is laid and drawn of it. */
function loopsOf(id: string): string[] {
  const doc = withMoreLoops(loadSample(id) as ArchDocument)
  const laid = layoutHomeLoops(doc)
  const flat = new Map(loopsToDraw(doc, laid, 1).map((loop) => [loop.id, loop]))
  const arched = new Map(loopsToDraw(doc, laid, 1, true).map((loop) => [loop.id, loop]))
  return [...laid.values()].map((entry) => {
    const said: unknown[] = [entry]
    const lying = flat.get(entry.id)
    if (lying) {
      const head: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }
      const traveller = (drawn: ReturnType<typeof drawLoop>) => PLACES.map((place) => (travellerAt(entry, drawn.shown, place, drawn.height, head, drawn.arch) ? structuredClone(head) : null))
      const drawn = drawLoop(lying)
      said.push(shownSpans(entry, lying.home, lying.end), drawn, lapSecondsOf(entry), traveller(drawn))
      const standing = arched.get(entry.id)
      for (const trip of TRIPS) {
        const stood = standing && drawLoop(standing, trip)
        said.push(stood, stood && traveller(stood))
      }
    }
    return `${id}/${entry.id} ${digest(JSON.stringify(said))}`
  })
}

describe('the loops between two shapes on the examples', () => {
  it('every loop is laid and drawn to the number as the file beside this row says: in the flat view, in the 3D view with either trip as the arch, its lap and its small arrowheads', async () => {
    const known = new Set(SAMPLES.map(({ id }) => id))
    const lines = WALKED.filter((id) => known.has(id)).flatMap(loopsOf)
    expect(lines.length).toBeGreaterThan(WALKED.length)
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./loopsAsTheyWere.txt')
  })
})
