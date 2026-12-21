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

/**
 * The lines of a C4 file that sets tags and styles before it draws: thirteen such lines, six shapes of which four
 * give tags, five relations of which two give one.
 */
export const TAGGED_C4: readonly string[] = [
  'AddElementTag("v2", $bgColor="teal")',
  'AddElementTag("old", $fontColor="grey")',
  'AddPersonTag("staff", $borderColor="navy")',
  'AddExternalSystemTag("theirs", $bgColor="silver")',
  'AddContainerTag("store", $shape="rounded")',
  'AddRelTag("late", $lineColor="red")',
  'AddRelTag("soon", $lineStyle="dashed")',
  'AddBoundaryTag("ours", $bgColor="ivory")',
  'UpdateElementStyle("person", $bgColor="navy")',
  'UpdateRelStyle("black", "black")',
  'UpdateBoundaryStyle($bgColor="white")',
  'UpdateSystemBoundaryStyle($borderColor="teal")',
  'UpdateContainerBoundaryStyle($borderColor="grey")',
  'Person(rider, "Rider", $tags="staff")',
  'System(share, "Bike share")',
  'Container(app, "Rider app", "Flutter", $tags="v2")',
  'ContainerDb(rides, "Rides", "MySQL", $tags="v2+store")',
  'Container(web, "Web")',
  'System_Ext(bank, "Bank", $tags="theirs")',
  'Rel(rider, app, "opens", $tags="late")',
  'Rel(app, rides, "saves")',
  'Rel(web, app, "asks", $tags="soon")',
  'Rel(app, bank, "pays")',
  'Rel(rider, web, "reads")',
]
