import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import type { ContentBuilder } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { background, layerTint } from '../palette'
import { boxed, CAST } from './cast'
import { INSIDES, uses } from './insides'

/**
 * "A bike share in three levels": a C4 model of a city's bike share, one level inside the other.
 *
 * The main diagram is the system context: the rider and the mechanic who use the bike share, the bike share as
 * one software system, and the two systems outside it that it leans on. The diagram inside the bike share shows
 * its containers: the rider's app, the workshop page and the dock, the gateway they all reach, the rentals
 * service behind it with its database, the queue that holds what the docks report, and the payments service
 * that the rentals service asks for each charge. The diagram inside the rentals service shows its components.
 *
 * Every shape is one of the pack "C4 model", but a container that the cast draws as the shape of its kind and a
 * message on the queue, drawn as the shape of a message, and each is worded as C4 words a box: its name, and
 * under it its kind in square brackets, with the technology after a colon on a container. A line says what goes over it, and between two containers a second line says
 * how. What a thing does is its explanation, and the explanation of a shape that opens ends with what is inside
 * it.
 *
 * The diagrams inside are the rows of a list: each row names the shapes that open its diagram, and this
 * drawing says on which of its sheets such a shape stands.
 *
 * Each level is a few shapes on one sheet, but the containers, which stand on two layers, and every line has
 * its words on its longest straight stretch. The lines of the context meet the bike share by its north and its
 * south side: one level down the app names each of them on that side of the containers, where the names stand
 * one over the other.
 *
 * The drawing is marked as a picture: it shows how the bike share is built, and is no factory to run.
 */

/** The words on a C4 box, as the cast of the bike share writes them: handed on to the drawings that read them from here. */
export { boxed }

/** The containers of the bike share by their keys, as the cast has them: handed on to the deployment diagram, which reads them from here. */
export { CAST as CONTAINERS }

/**
 * The system context: the people west of the bike share, the systems outside it east of it, each on a line that
 * turns once. The rider's line and the map service's meet the north side of the bike share, the mechanic's and
 * the payment provider's its south side: one level down the app draws each of them on that side of the
 * container it ends at, and that side of the container is free.
 */
function addContext(d: ContentBuilder): void {
  d.layer('context', { name: 'System context', color: layerTint('blue') })
  d.shape('context', 'rider', { concept: 'c4-person', label: boxed('Rider', 'Person'), at: [-460, -180] })
  d.shape('context', 'mechanic', { concept: 'c4-person', label: boxed('Mechanic', 'Person'), at: [-460, 180] })
  d.shape('context', 'bike_share', { concept: 'c4-software-system', label: boxed('Bike share', 'Software system'), at: [0, 0] })
  d.shape('context', 'payment_provider', { concept: 'c4-external-system', label: boxed('Payment provider', 'Software system'), at: [440, 180] })
  d.shape('context', 'maps', { concept: 'c4-external-system', label: boxed('Map service', 'Software system'), at: [440, -180] })

  d.link('rider', 'bike_share', { ...uses, label: 'Rents and returns bikes', from: 'e', to: 'n', toOffset: -0.5, toInside: 'riders_app' })
  d.link('mechanic', 'bike_share', { ...uses, label: 'Finds bikes to repair', from: 'e', to: 's', toOffset: -0.5, toInside: 'workshop_page' })
  d.link('bike_share', 'payment_provider', { ...uses, label: 'Charges each ride', from: 's', fromOffset: 0.5, to: 'w', fromInside: 'payments', toInside: 'payments' })
  d.link('bike_share', 'maps', { ...uses, label: 'Gets the street map', from: 'n', fromOffset: 0.5, to: 'w', fromInside: 'riders_app' })
}

/** What each shape of the context does: what a person reads who asks about it. */
const CONTEXT: readonly Explained[] = [
  { shapes: ['rider'], says: ['Rents a bike with the app, rides it and leaves it at a dock.'] },
  { shapes: ['mechanic'], says: ['Repairs the bikes that riders report as broken.'] },
  { shapes: ['bike_share'], says: ["Rents out the city's bikes, which stand in docks in the street."] },
  { shapes: ['payment_provider'], says: ["A company outside the bike share that takes a rider's card on its own form and charges it for each ride."] },
  { shapes: ['maps'], says: ['A service outside the bike share that draws the street map in the app.'] },
]

/**
 * Where a shape that opens a diagram stands in this drawing, by its key: a container in the diagram of the
 * containers, and any other shape on the main diagram, which has no key.
 */
const standsIn = (shape: string): string | undefined => (Object.hasOwn(CAST, shape) ? 'containers' : undefined)

/** The explanation with one more sentence at its end: on the line of its last sentence, or after its list. */
function endingWith(one: Explained, sentence: string): Explained {
  const last = one.says.at(-1)
  return { ...one, says: typeof last === 'string' ? [...one.says.slice(0, -1), `${last} ${sentence}`] : [...one.says, sentence] }
}

/** The explanation as a person reads it: where its shape opens a diagram, it ends with the sentence of that diagram's row. */
function withWhatOpens(one: Explained): Explained {
  const row = INSIDES.find(({ opens }) => opens.some((shape) => standsIn(shape) === one.in && one.shapes?.includes(shape)))
  return row ? endingWith(one, row.opensWith) : one
}

export function c4Model(theme?: string): ArchDocument {
  const d = startDiagram('A bike share in three levels', { background: background('blueprint'), shapeTheme: theme, picture: true })
  addContext(d)
  // One level inside the other: each row of the list is a diagram inside, opened by the shapes that the row names.
  const sheets = new Map<string | undefined, ContentBuilder>([[undefined, d]])
  for (const row of INSIDES) {
    const sheet = d.diagram(row.key, row.name)
    row.add(sheet)
    sheets.set(row.key, sheet)
    for (const shape of row.opens) sheets.get(standsIn(shape))?.explode(shape, row.key)
  }
  const said = [...CONTEXT, ...INSIDES.flatMap((row) => row.explained.map((one): Explained => ({ ...one, in: row.key })))]
  return explain(d.build(), said.map(withWhatOpens))
}
