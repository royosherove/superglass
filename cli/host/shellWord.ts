/**
 * A folder or a file as a shell takes it for one word that it leaves as written: bare where nothing in it
 * means anything to a shell, else in single quotes (in double quotes on Windows, whose shell knows no single ones).
 */
export function quoted(word: string, windows: boolean): string {
  if (/^[\w./~:\\-]+$/.test(word)) return word
  return windows ? `"${word}"` : `'${word.replaceAll("'", "'\\''")}'`
}
