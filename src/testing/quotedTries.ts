import { createDocument } from '../model/defaults'

/**
 * A drawing as its file may hold it, with marks of quotation inside a text that the reader of a file quotes,
 * and the sentence of the reader about it: the text stands between one pair of marks, and every run of marks
 * of quotation inside it is one apostrophe.
 */
export interface QuotedTry {
  what: string
  drawing: Written
  said: string
}

/** The object of a drawing file, which may hold what no drawing has. */
interface Written {
  layers: Record<string, unknown>[]
  [key: string]: unknown
}

const written = (): Written => JSON.parse(JSON.stringify(createDocument('Quoted')))

function valueOfAProperty(): QuotedTry {
  const drawing = written()
  drawing.layers[0].sheetGlow = 'north" was read. Then "south'
  return { what: 'the value of a property', drawing, said: `Layer "${String(drawing.layers[0].id)}": "sheetGlow" was "north' was read. Then 'south", not a usable number; ignored.` }
}

function nameOfAProperty(): QuotedTry {
  const drawing = written()
  drawing.layers[0]['east" on a layer. And "west'] = 1
  return { what: 'the name of a property', drawing, said: `Ignored the unknown property "east' on a layer. And 'west" on a layer.` }
}

function nameOfAPhase(): QuotedTry {
  const drawing = written()
  const name = 'one". Then two. "'
  drawing.phases = [{ id: 'p1', name }, { id: 'p2', name }]
  return { what: 'the name that a phase got', drawing, said: `Phase "p2": "name" was not a name of 1 to 40 characters that no earlier phase has; named it "one'. Then two. ' 2".` }
}

export const QUOTED_TRIES: readonly QuotedTry[] = [valueOfAProperty(), nameOfAProperty(), nameOfAPhase()]
