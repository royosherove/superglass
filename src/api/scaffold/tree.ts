import { DOCS } from './pages/docs'
import type { Scaffold, ScaffoldFile } from './types'
import { headLine, leftOutLine, NO_SHAPE_WORKS, NOT_MEANT_TO_RUN, placesSaid, wholeLine } from './words'

/** A folder of the tree: its files and its folders, in the order the list first names them. */
interface Folder {
  folders: Map<string, Folder>
  files: ScaffoldFile[]
}

const folder = (): Folder => ({ folders: new Map(), files: [] })

function treeOf(files: readonly ScaffoldFile[]): Folder {
  const root = folder()
  for (const file of files) {
    let at = root
    for (const part of file.path.split('/').slice(0, -1)) {
      let next = at.folders.get(part)
      if (!next) at.folders.set(part, (next = folder()))
      at = next
    }
    at.files.push(file)
  }
  return root
}

/** The tree as lines: a folder's files first, then its folders, each file with its count of places where it has any. */
function lines(at: Folder, indent: string): string[] {
  const name = (file: ScaffoldFile): string => file.path.slice(file.path.lastIndexOf('/') + 1)
  return [
    ...at.files.map((file) => `${indent}${name(file)}${file.toWrite > 0 ? `  (${placesSaid(file.toWrite)})` : ''}`),
    ...[...at.folders].flatMap(([part, inner]) => [`${indent}${part}/`, ...lines(inner, `${indent}  `)]),
  ]
}

/**
 * THE ONE WRITER of what the command, the route, the tool and the page's dialog show of a starter: the head
 * line; each a line of its own where it holds: no shape works, the drawing is not meant to run, diagrams are
 * left out, what the drawing's file carries as pasted; then the tree of paths, each with its count. It knows no
 * folder: where the files were written is the line of whoever wrote them.
 */
export function scaffoldSays(scaffold: Scaffold): string[] {
  const whole = wholeLine(DOCS.drawing, scaffold.whole)
  return [
    headLine(scaffold),
    ...(scaffold.shapes === 0 ? [NO_SHAPE_WORKS] : []),
    ...(scaffold.notMeantToRun ? [NOT_MEANT_TO_RUN] : []),
    ...(scaffold.leftOut > 0 ? [leftOutLine(scaffold.leftOut)] : []),
    ...(whole === null ? [] : [whole]),
    '',
    ...lines(treeOf(scaffold.files), ''),
  ]
}
