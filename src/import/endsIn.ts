/**
 * Whether a path ends in one of the endings, in any case, with a name of the file before the ending. The name is
 * what stands after the last slash, backslash or colon of the path, so a file whose whole name is an ending ends
 * in none of them, in whichever folder it stands. The one rule of every door that is handed a path; it imports
 * nothing.
 */
export function endsIn(path: string, endings: readonly string[]): boolean {
  const name = path.trim().toLowerCase().replace(/^.*[\\/:]/s, '')
  return endings.some((ending) => name.endsWith(ending) && name.length > ending.length)
}
