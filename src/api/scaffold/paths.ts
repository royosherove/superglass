/**
 * THE CHECK OF A STARTER'S PATHS, whole (docs/scaffold.md, "Names"): the maker asks it of its own list, and
 * whoever writes the list into a folder asks it again before the first file. It reads the paths' text alone.
 */

/** The longest path, in characters. */
const LONGEST = 200

/** A backslash, a colon or a control character: a separator or a drive somewhere, or nothing a file's name holds. */
// oxlint-disable-next-line no-control-regex -- control characters are exactly what a path must not hold
const FORBIDDEN = /[\\:\u0000-\u001f\u007f]/

function whyNot(path: string): string | null {
  if (path.length > LONGEST) return `is longer than ${LONGEST} characters`
  if (FORBIDDEN.test(path)) return 'holds a backslash, a colon or a control character'
  const parts = path.split('/')
  if (parts.some((part) => part === '')) return 'has an empty part, so it is not a path inside the folder'
  if (parts.some((part) => part === '.' || part === '..')) return 'has a part "." or "..", so it could leave the folder'
  return null
}

/** The first thing wrong with a list of paths, as one sentence; null when every path stays inside its folder and no two are one file. */
export function pathsRefused(files: ReadonlyArray<{ path: string }>): string | null {
  const seen = new Map<string, string>()
  for (const { path } of files) {
    const why = whyNot(path)
    if (why !== null) return `The path "${path}" ${why}.`
    const folded = path.toLowerCase()
    const twin = seen.get(folded)
    if (twin !== undefined) return `The paths "${twin}" and "${path}" are one file where capitals do not count.`
    seen.set(folded, path)
  }
  return null
}
