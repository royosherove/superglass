/**
 * A town of a made-up chain of bakeries, as files of operations: 17 small drawings, each with one diagram inside a
 * shape, and large ones whose shapes each take a copy of one of them.
 */

const THINGS = ['oven', 'dough', 'counter', 'cellar', 'flour-store', 'cold-room', 'mixer', 'pastry', 'coffee', 'deliveries', 'till', 'orders', 'cleaning', 'recipes', 'suppliers', 'training', 'waste'] as const
const STREETS = ['north', 'south', 'east', 'west', 'harbour', 'station', 'market', 'park', 'mill'] as const

const inWords = (id: string): string => `${id[0].toUpperCase()}${id.slice(1).replace('-', ' ')}`

/** The operations of the small drawings, by their ids. */
export const SMALL_DRAWINGS: Readonly<Record<string, readonly object[]>> = Object.fromEntries(
  THINGS.map((id, at) => [
    id,
    [
      { op: 'addShape', id: 'in', concept: 'client', label: 'Arrives' },
      { op: 'addShape', id: 'work', concept: 'step', label: inWords(id) },
      { op: 'addShape', id: 'out', concept: at % 2 === 0 ? 'service' : 'database', label: 'Leaves' },
      { op: 'connect', from: 'in', to: 'work' },
      { op: 'connect', from: 'work', to: 'out', label: 'then' },
      { op: 'createSubDiagram', shape: 'work', id: 'inside', name: `Inside ${inWords(id)}` },
      { op: 'addShape', id: 'first', concept: 'function', label: 'Prepare', diagram: 'inside' },
      { op: 'addShape', id: 'second', concept: 'function', label: 'Finish', diagram: 'inside' },
      { op: 'connect', from: 'first', to: 'second', diagram: 'inside' },
      { op: 'layout', diagram: 'inside' },
      { op: 'layout' },
    ],
  ]),
)

/** The operations of so many large drawings, by their ids: each has so many shapes in two rows of layers, and each shape takes a copy. */
export function largeDrawings(large: number, copies: number): Record<string, object[]> {
  return Object.fromEntries(
    STREETS.slice(0, large).map((street, of) => {
      const places = Array.from({ length: copies }, (_, at) => ({ id: `p${at}`, from: THINGS[(at + of) % THINGS.length] }))
      return [
        `${street}-shop`,
        [
          { op: 'addLayer', id: 'front', name: 'Front of the shop' },
          { op: 'addLayer', id: 'back', name: 'Back rooms', where: 'below' },
          ...places.map(({ id, from }, at) => ({ op: 'addShape', id, concept: 'service', label: `${inWords(from)} ${at + 1}`, layer: at < copies / 2 ? 'front' : 'back' })),
          ...places.slice(1).map(({ id }, at) => ({ op: 'connect', from: places[at].id, to: id })),
          ...places.map(({ id, from }) => ({ op: 'insertDiagram', from, shape: id, id: `in-${id}` })),
          { op: 'layout' },
        ],
      ]
    }),
  )
}
