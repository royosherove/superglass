/**
 * Whether the sheet of each layer lies around the shapes of that layer, or every sheet around all the shapes of
 * the drawing. It is a person's own choice (src/ui/settings/sheetFitChoices.ts, its one writer here), held as a
 * plain value so that what reckons a sheet without a window can ask: where nobody says (Node, a picture that the
 * server makes) each sheet fits its own shapes.
 */
let own = true

/** The person's choice from now on. */
export function fitSheetsToOwnShapes(yes: boolean): void {
  own = yes
}

/** Whether each layer sheet fits the shapes of its own layer. Asked by the reckoning of the sheets (./sheetBox.ts) and by the move that gives a layer with no shape the box of its sheet (../../layerMove/drag.ts). */
export function sheetsFitOwnShapes(): boolean {
  return own
}
