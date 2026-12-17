import type { ImportSample } from '../../format'
import { diagramOf } from './text'

/** A tiny PlantUML file: a buyer, and a shop of three shapes, with three links. The shop is a zone, which counts as a shape. */
export const sample: ImportSample = {
  name: 'orders.puml',
  bytes: diagramOf('left to right direction', 'actor Buyer', 'package Shop {', '  [Checkout] --> (Pay)', '  database Orders', '}', 'Buyer --> Checkout', 'Checkout --> Orders : saves'),
  shapes: 5,
  connectors: 3,
  word: 'Checkout',
}
