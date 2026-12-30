/**
 * What is said while files are held over the stage that are not all pictures, SVG or JSON. Before files are let
 * go a browser gives the type of each and nothing else (no name, no bytes), so a held file is judged by its type:
 * what letting go will make of it is said before it is let go. A type is the system's word for the ending of the
 * file's name: many systems have none for a 3D model's ending, and some have a word that means something else,
 * so a file of no type is said to be all it may be, a 3D model first. A file of another 3D program whose type
 * names it is said to be added as a file, with what to export instead. Pure.
 */
import type { ImportFormat } from '../import/format'
import { FORMATS } from '../import/formats'
import { saysYes } from './tell'
import { CAD_NOT_DRAWN, heldNotRead } from './words'
import type { OtherProgram } from './words'

/**
 * What a held file is whose type names it: a 3D model, a CAD file, a file of another 3D program, a diagram of
 * another tool, or another file. A CAD file, a file of another 3D program and another file are added as files; a
 * diagram is opened.
 */
type Named = 'model' | 'cad' | 'other' | 'diagram' | 'file'

/** How the types a browser gives a CAD file begin: STEP and IGES, whatever follows the word (`model/step+zip`). */
const CAD_TYPES = ['model/step', 'model/iges', 'application/step', 'application/iges'] as const

/**
 * The types some systems give a 3D model's file that do not begin `model/`: Windows knows the ending `.stl` as a
 * list of certificates, a Linux desktop knows `.obj` as a drawing of the program Tgif, and `.3mf` has an older
 * word. Such a file is read as a model once it is let go, whatever its type.
 */
const MODEL_TYPES: readonly string[] = ['application/vnd.ms-pki.stl', 'application/x-tgif', 'application/vnd.ms-3mfdocument']

/**
 * The types that systems give a file of another 3D program, each with its form: these and no other, each whole (a
 * type is a stranger's word: it is held against them and never shown).
 */
const OTHER_PROGRAM_TYPES: ReadonlyMap<string, OtherProgram> = new Map([
  ['model/vnd.collada+xml', 'collada'],
  ['model/vnd.usda', 'usd'],
  ['model/vnd.usdz+zip', 'usd'],
  ['application/x-blender', 'blender'],
])

/**
 * What a held file of this type is named as. Undefined where a shape may be drawn from it (a picture, an SVG, a
 * JSON, which may hold parts) and where the browser gives no type: what such a file is, is told once it is let
 * go. A format of the list is asked only of a type that names no 3D model and no CAD file.
 */
function namedBy(type: string, formats: readonly ImportFormat[]): Named | undefined {
  if (type === '' || type.startsWith('image/') || type === 'application/json') return undefined
  if (CAD_TYPES.some((cad) => type.startsWith(cad))) return 'cad'
  if (OTHER_PROGRAM_TYPES.has(type)) return 'other'
  if (type.startsWith('model/') || MODEL_TYPES.includes(type)) return 'model'
  return formats.some((row) => saysYes(() => row.heldAs?.(type))) ? 'diagram' : 'file'
}

const NAMED: Record<Exclude<Named, 'other'>, { one: string; several: string }> = {
  model: { one: 'Drop to add this 3D model', several: 'Drop to add these 3D models' },
  cad: { one: `Drop to add this CAD file as a file. ${CAD_NOT_DRAWN}`, several: `Drop to add these CAD files as files. ${CAD_NOT_DRAWN}` },
  // A type is the system's word for an ending, so the file may still be another: what becomes of it then is said too.
  diagram: { one: 'Drop to open this diagram, or to add any other file as a file', several: 'Drop to open a diagram, or to add any other files as files' },
  file: { one: 'Drop to add this file as a shape that holds it', several: 'Drop to add these files as shapes that hold them' },
}

/** What is said of held files of which more than one is a diagram by its type: each of them opens. */
const SEVERAL_DIAGRAMS = 'Drop to open diagrams, or to add any other files as files'

/** What a shape is drawn from. */
const DRAWN = ['pictures', 'SVG drawings', '3D models', 'shapes written as parts'] as const

/** What letting go adds where a shape may be drawn from a held file: the kinds that are drawn, and what becomes of the rest. */
const ADD_AS_SHAPES = `Drop to add as shapes (${DRAWN.join(', ')}; any other file as a file)`

/**
 * What letting go makes of held files of no type: all that such a file may turn out to be once it is let go. A 3D
 * model stands first, since few systems have a type for one. `traces`: the AI factory interface, where a file of
 * no type may be a recorded run.
 */
function untypedHint(count: number, traces: boolean): string {
  return `Drop to add ${count === 1 ? 'this 3D model or file, or to open a diagram' : 'these 3D models or files, or to open diagrams'}${traces ? ' or a recorded run' : ''}`
}

/**
 * The hint for held files of these types: what letting go makes of them. `traces`: the AI factory interface.
 * `formats`: the formats of other diagram tools, each of which says the types that its files are given.
 */
export function heldHint(types: readonly string[], traces = false, formats: readonly ImportFormat[] = FORMATS): string {
  if (types.length > 0 && types.every((type) => type === '')) return untypedHint(types.length, traces)
  const files = types.flatMap((type) => namedBy(type, formats) ?? [])
  if (files.length === 0 || files.length < types.length) return ADD_AS_SHAPES
  // Where one of them may open as a diagram, that is said. Else files of one kind are said by their kind; a model beside a PDF is two files.
  if (files.filter((as) => as === 'diagram').length > 1) return SEVERAL_DIAGRAMS
  const kind = files.includes('diagram') ? 'diagram' : files.every((as) => as === files[0]) ? files[0] : 'file'
  // One file of another 3D program is said by its form; several are said by none.
  if (kind === 'other') return heldNotRead(files.length === 1 ? OTHER_PROGRAM_TYPES.get(types[0]) : undefined)
  return NAMED[kind][files.length === 1 ? 'one' : 'several']
}
