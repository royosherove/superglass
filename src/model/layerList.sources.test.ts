import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'

/**
 * One file writes the list of layers of a drawing: `src/model/layerList.ts`. These rows read every source file
 * that is no test and hold that no other file adds to such a list, takes from it, moves in it or lays it anew.
 *
 * A write is found by how it is spelled, not by its type: a property named `layers`, a name `layers`, a name
 * that is given such a list (`const list = diagram.layers`, `{ layers: list }`, a parameter `list: Layer[]`) or
 * the name of such a name, followed by a call that changes a list in place, by a place or a length that is
 * set, or (a property) by a list laid in its place. A list that a function makes under a name of its own is
 * no drawing's until it is laid, and the laying is found.
 *
 * What the rows cannot see: a list handed to a function that changes what it is handed under a type that does
 * not say `Layer[]`; a write through `Object.assign`, `Reflect.set` or a key that is worked out; a name given a
 * list by a call (`const list = same(diagram.layers)`); a new diagram made as an object with a key `layers`;
 * a test, a helper of tests (by its name: `HELPS_TESTS`) and a file of the browser tests.
 */
const DOOR = 'src/model/layerList.ts'

/**
 * The files that write a list called `layers` and are no writer of a drawing that stands, each with the number
 * of its lines that do: a file that makes a new drawing whole, and a file whose `layers` are another thing.
 */
const ELSEWHERE: Record<string, { lines: number; is: string }> = {
  'src/model/validate.ts': { lines: 2, is: 'makes a drawing from what a file says' },
  'src/import/laid/index.ts': { lines: 1, is: 'makes a drawing from an imported file' },
  'src/import/placed/document.ts': { lines: 1, is: 'makes a drawing from an imported file' },
  'src/drawio/draw.ts': { lines: 1, is: 'makes a drawing from a draw.io file' },
  'src/drawio/shapes.ts': { lines: 2, is: 'the layers that a draw.io file names, before a drawing is made' },
  'src/samples/builder.ts': { lines: 2, is: 'makes the drawing of an example' },
  'src/model/phasesFixture.ts': { lines: 1, is: 'makes a drawing for tests' },
  'src/export/flat/testDiagrams.ts': { lines: 4, is: 'makes drawings for tests' },
  'src/art/relief.ts': { lines: 1, is: 'the layers of a picture' },
  'src/hereMarker/picture.ts': { lines: 2, is: 'the layers of a picture' },
  'src/scene/layerMotion/changes.ts': { lines: 1, is: 'a copy of the list for the motion of the stage' },
  'src/api/view.ts': { lines: 1, is: 'the names of layers in an action of the view' },
  'cli/commands/view.ts': { lines: 1, is: 'the names of layers in an action of the view' },
  'mcp/viewTools.ts': { lines: 1, is: 'the names of layers in an action of the view' },
}

/** A file that only tests read, by its name: it makes the drawings that they try. */
const HELPS_TESTS = /(?:^|\/)testing(?:\/|\.ts$)|testkit\.ts$/

/** The calls that change a list in place. */
const CHANGES = 'push|pop|shift|unshift|splice|sort|reverse|fill|copyWithin'
/** After the name of a list: a change in place, a place of it that is set, its length that is set. */
const IN_PLACE = String.raw`\s*!?\s*(?:\??\.\s*(?:${CHANGES})\s*\(|\.\s*length\s*[-+*/]?=(?!=)|\[[^\]\n]*\]\s*=(?!=))`
/** After a property: the same, or a list laid in its place. */
const LAID = String.raw`(?:${IN_PLACE}|\s*(?:\?\?|\|\||&&)?=(?![=>]))`
/** A property named `layers`, however it is asked for. */
const PROPERTY = String.raw`(?:\??\.\s*layers\b|\[\s*['"\x60]layers['"\x60]\s*\])`
/** A name declared as what stands after it. */
const declaredAs = (value: string) => new RegExp(String.raw`\b(?:const|let|var)\s+(\w+)\b[^=\n]*=\s*${value}\s*!?\s*;?\s*$`, 'gm')
/** How a name is given a list of layers: declared as one, handed one under the key, or a parameter typed as one. */
const GIVEN = [declaredAs(String.raw`[^\n;]*${PROPERTY}`), /\blayers\s*:\s*(\w+)\s*[,}]/g, /[(,]\s*(\w+)\s*\??\s*:\s*(?:Layer\[\]|Array<Layer>)/g]

/** The text without its comments, each line where it was. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, (comment) => comment.replace(/[^\n]/g, ' '))
}

/** The names of a text that hold a list of layers: `layers`, a name given one, and a name declared as such a name. */
function listNames(text: string): string[] {
  const names = new Set(['layers'])
  for (const given of GIVEN) for (const found of text.matchAll(given)) names.add(found[1])
  for (let before = 0; before < names.size; ) {
    before = names.size
    for (const found of text.matchAll(declaredAs(String.raw`(\w+)`))) if (names.has(found[2])) names.add(found[1])
  }
  return [...names]
}

/** The lines of a source text that write a list of layers, counted from 1. */
function writesIn(source: string): number[] {
  const text = code(source)
  const written = [new RegExp(PROPERTY + LAID, 'g'), ...listNames(text).map((name) => new RegExp(String.raw`(?<![.\w$])${name}\b${IN_PLACE}`, 'g'))]
  const lines = written.flatMap((write) => [...text.matchAll(write)].map((found) => text.slice(0, found.index).split('\n').length))
  return [...new Set(lines)].sort((a, b) => a - b)
}

/** Every write of a list of layers outside the door, as `file:line`. */
function writesOutside(): string[] {
  return ['src', 'server', 'cli', 'mcp']
    .flatMap(sourcesOf)
    .filter((file) => file !== DOOR && !HELPS_TESTS.test(file))
    .flatMap((file) => writesIn(readFileSync(file, 'utf8')).map((line) => `${file}:${line}`))
}

const fileOf = (write: string) => write.slice(0, write.lastIndexOf(':'))

describe('the list of layers of a drawing is written by one file', () => {
  const outside = writesOutside()

  it('no file but the door adds to a list of layers, takes from it, moves in it or lays it anew', () => {
    expect(outside.filter((write) => !(fileOf(write) in ELSEWHERE))).toEqual([])
  })

  it('a file that makes a new drawing, or whose layers are another thing, writes as many lines as the table says', () => {
    const counted = Object.fromEntries(Object.keys(ELSEWHERE).map((file) => [file, outside.filter((write) => fileOf(write) === file).length]))
    expect(counted).toEqual(Object.fromEntries(Object.entries(ELSEWHERE).map(([file, row]) => [file, row.lines])))
  })

  it('the door itself is read as a writer', () => {
    expect(writesIn(readFileSync(DOOR, 'utf8'))).not.toEqual([])
  })
})

describe('a write of a list of layers is found however it is spelled', () => {
  it.each([
    'd.layers.splice(1, 0, layer)',
    'd.layers?.push(layer)',
    'd.layers!.pop()',
    'd.layers\n  .sort(byName)',
    "d['layers'].unshift(layer)",
    'd.layers = []',
    'd.layers ??= []',
    'd.layers[0] = layer',
    'd.layers.length = 0',
    'layers.reverse()',
    'const list = d.layers\nlist.splice(0, 1)',
    'const list = open ? inner.layers : d.layers;\nlist.shift()',
    'const list = d.layers\nconst same = list\nsame.fill(layer)',
    'const { layers: list } = d\nlist.pop()',
    'function clear(list: Layer[]) {\n  list.length = 0\n}',
    'const clear = (at: number, list: Array<Layer>) => list.splice(at)',
  ])('%s', (text) => {
    expect(writesIn(text)).not.toEqual([])
  })

  it('says the line of each write', () => {
    expect(writesIn('const list = d.layers\n\nlist.push(a)\nd.layers = list\n')).toEqual([3, 4])
  })

  it.each([
    'const names = d.layers.map((layer) => layer.name)',
    'if (d.layers.length === 0) return',
    'const layers = d.layers.filter((layer) => layer.visible)',
    'if (d.layers == other.layers) return',
    'const count = (layers: readonly Layer[]) => layers.length',
    'const top = d.layers[d.layers.length - 1]',
    '// d.layers.push(layer)',
    '/* d.layers = [] */',
    'const list = d.layers.slice()\nlist.sort(byName)',
    'const shapes = d.nodes\nshapes.push(shape)',
    'const picked: Layer[] = []\npicked.push(layer)',
  ])('a reading, and a list that no diagram holds, is no write: %s', (text) => {
    expect(writesIn(text)).toEqual([])
  })
})
