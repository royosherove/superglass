import type { ArchDocument } from '../../model/types'

/**
 * A drawing on a white canvas with four colours that a person chose and that do not read on a dark canvas: red
 * words on a white box, a line on a stock box, a line on a box in a fill of its own, and a navy connector. Beside
 * them stand colours that read there and stay: an orange line, and dark green words on the fill of their own.
 * As a plain list of operations, for the rows of the rule, of the operation, of the store and of the commands.
 */
export const OWN_COLOURS: readonly unknown[] = [
  { op: 'setSettings', background: '#ffffff' },
  { op: 'addShape', id: 'redwords', kind: 'box', label: 'Red words', style: { fill: '#ffffff', textColor: '#d00000' } },
  { op: 'addShape', id: 'ownline', kind: 'box', label: 'Own line', style: { fill: '#dfe5ee', stroke: '#333333' } },
  { op: 'addShape', id: 'brightline', kind: 'box', label: 'Bright line', style: { fill: '#ffffff', stroke: '#ff9a3d' } },
  { op: 'addShape', id: 'mine', kind: 'box', label: 'Mine', style: { fill: '#c0ffee', textColor: '#003300', stroke: '#002200' } },
  { op: 'addShape', id: 'plain', kind: 'box', label: 'Plain' },
  { op: 'connect', id: 'navy', from: 'redwords', to: 'ownline', style: { color: '#101060' } },
  { op: 'connect', id: 'auto', from: 'ownline', to: 'mine' },
]

/** The four colours that do not read on a dark canvas, as a drawing has them now: the words, the two lines, the connector. */
export const fourOf = (doc: ArchDocument): string[] => [doc.nodes.redwords.style.textColor, doc.nodes.ownline.style.stroke, doc.nodes.mine.style.stroke, doc.edges.navy.style.color]

/** The four as they were chosen, and as they are once a look took them as automatic. */
export const FOUR_CHOSEN = ['#d00000', '#333333', '#002200', '#101060']
export const FOUR_AUTOMATIC = ['auto', 'auto', 'auto', 'auto']
