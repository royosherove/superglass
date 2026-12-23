import type { ArchDocument, Scenario } from '../model/types'
import { startDiagram } from './builder'
import { layerTint } from './palette'

/**
 * A made-up drawing that only tells, for the rows that hold the kind: three shapes of a data flow diagram that
 * take no part in a run, two flows between them, and one tour of three captions that each stand at a shape.
 * No example is drawn so: the rows ask the kind something also while no example is of it.
 */
export function lendingDesk(theme?: string): ArchDocument {
  const d = startDiagram('A book lent at the desk', { shapeTheme: theme })
  d.layer('library', { name: 'The library', color: layerTint('blue') })
  d.shape('library', 'desk', { concept: 'threat-process', label: 'Front desk', at: [-300, 0] })
  d.shape('library', 'lending', { concept: 'threat-process', label: 'Lending', at: [0, 0] })
  d.shape('library', 'shelves', { concept: 'threat-data-store', label: 'Shelf list', at: [300, 0] })
  d.link('desk', 'lending', { label: 'a card and a title', from: 'e', to: 'w' })
  d.link('lending', 'shelves', { label: 'where it stands', from: 'e', to: 'w' })
  d.scenario('round', {
    name: 'A round of the desk',
    about: 'Three places that a book passes on its way out of the library.',
    steps: [
      { at: 'desk', title: 'The desk', say: 'A reader shows a card here and names a title.' },
      { at: 'lending', title: 'Lending', say: 'Lending notes who takes the book and until when.' },
      { at: 'shelves', title: 'The shelf list', say: 'The shelf list says where the book stands.' },
    ],
  })
  return d.build()
}

/** The one story of the made-up drawing: its tour. */
export function roundOf(doc: ArchDocument): Scenario {
  const [round] = doc.factory?.scenarios ?? []
  if (!round) throw new Error('The made-up drawing has lost its tour')
  return round
}
