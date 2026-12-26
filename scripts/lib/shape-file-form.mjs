// The form of the files that the shapes of the app are kept in, `builtin/<pack>/shapes/<id>.json`, and where each
// shape's file stands. Plain functions of what they are handed: nothing is loaded, read or written here.
// scripts/shape-files.mjs hands them the app's shapes and writes what they answer.
import { TECH } from '../../src/name.mjs'

/** The properties of an object inside a shape's file, in the order they are written; a run and its outcomes keep the order they have. */
export const INSIDE = {
  style: ['fill', 'opacity', 'stroke', 'strokeWidth', 'dash', 'font', 'fontSize', 'bold', 'labelMode', 'prompt', 'inks'],
  size: ['width', 'depth', 'height'],
  sim: ['role', 'rate', 'delay', 'routing'],
  aws: ['category', 'short'],
}

/** The folder of a family's pack: its name in small letters, with a hyphen for whatever is no letter or digit. */
const folderOf = (family) => family.toLowerCase().replace(/[^a-z0-9]+/g, '-')

/** A value of a shape's file as its text: an object on one line, anything else as JSON writes it. */
function textOf(key, value) {
  return typeof value === 'object' && value !== null ? oneLine(key, value) : JSON.stringify(value)
}

/** An object of a shape's file on one line, its properties in their written order, and an object inside it likewise. */
function oneLine(key, value) {
  const names = INSIDE[key] ? INSIDE[key].filter((name) => value[name] !== undefined) : Object.keys(value)
  return names.length === 0 ? '{}' : `{ ${names.map((name) => `${JSON.stringify(name)}: ${textOf(name, value[name])}`).join(', ')} }`
}

/** What a shape whose file says `like` takes from the shape that it is like wherever its own file leaves it out. */
const LENT = ['kind', 'group', 'size', 'sim']

/**
 * What the text of a standing shape's file says of the shape that it is like: `like` as the file says it, and
 * which of the lent words the file says itself. Undefined for no file, for a text that is no JSON object and for
 * a file that says no `like`.
 */
export function likeSaid(text) {
  let said
  try {
    said = JSON.parse(text ?? '')
  } catch {
    return undefined
  }
  if (typeof said !== 'object' || said === null || !Object.hasOwn(said, 'like')) return undefined
  return { like: said.like, says: LENT.filter((word) => Object.hasOwn(said, word)) }
}

/**
 * The text of a shape's file: a property a line, in one order; what the shape does not say is left out.
 * `standing` is what its standing file says of the shape that it is like: a word that the shape only borrows
 * from that one is left out, so that the file goes on following it, and `like` is written as the file says it.
 */
export function fileOf(shape, order, standing) {
  const own = (word) => (standing === undefined || standing.says.includes(word) ? shape[word] : undefined)
  const said = {
    name: shape.name,
    label: shape.label === shape.name ? undefined : shape.label,
    hint: shape.hint,
    group: own('group'),
    kind: own('kind'),
    plain: shape.plain,
    like: standing === undefined ? shape.like : standing.like,
    glyph: shape.glyph,
    style: shape.style,
    size: own('size'),
    sim: own('sim'),
    words: shape.words,
    run: shape.run,
    aws: shape.aws,
    order,
  }
  const lines = Object.entries(said)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `  ${JSON.stringify(key)}: ${textOf(key, value)}`)
  return `{\n${lines.join(',\n')}\n}\n`
}

/** The small file of a family's pack. */
function smallFileOf(family) {
  const said = { format: `${TECH.fileMark.written}-pack`, version: 1, name: family, about: `The shapes of the Library's section ${family}.`, release: '1.0.0' }
  const lines = Object.entries(said).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`)
  return `{\n${lines.join(',\n')},\n  "brings": { "shapes": { "contract": 1 } }\n}\n`
}

/**
 * Every file that the shapes are kept in, each with its place under builtin/ (with "/" between its folders) and
 * its text, in the order of the shapes. `standing` answers the text of the file that stands at such a place.
 *
 * - A shape that came from a file stays in its pack, with the `order` its file says.
 * - A shape that came from anywhere else gets a file: in the pack of the product its id begins with where there
 *   is one, else in the pack of its family, whose small file comes before it. Its `order` is ten times its place
 *   among the shapes.
 */
export function shapeFiles({ shapes, groups, packs }, standing) {
  const families = new Map(groups.map((family) => [family, folderOf(family)]))
  const products = packs.filter((pack) => pack.brings.includes('shapes') && ![...families.values()].includes(pack.id)).map((pack) => pack.id)
  const fromFile = new Map(packs.flatMap((pack) => pack.shapes.map((shape) => [shape.id, { pack: pack.id, order: pack.orders.get(shape.id) }])))

  const files = new Map()
  for (const [at, shape] of shapes.entries()) {
    const file = fromFile.get(shape.id)
    const pack = file?.pack ?? products.find((product) => shape.id.startsWith(`${product}-`)) ?? families.get(shape.group)
    if (!file && families.get(shape.group) === pack) files.set(`${pack}/${TECH.packFile.written}`, smallFileOf(shape.group))
    const place = `${pack}/shapes/${shape.id}.json`
    files.set(place, fileOf(shape, file ? file.order : (at + 1) * 10, likeSaid(standing(place))))
  }
  return [...files].map(([file, text]) => ({ file, text }))
}
