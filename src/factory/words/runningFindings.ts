/**
 * The words that count the findings about running a drawing. A file with no import of its own: the store of
 * files, the dock of Build and the browser tests read it alike.
 */

/** So many findings about running the drawing, one or more, thousands with a comma: every sentence that counts them shares it. */
export function findingsAboutRunning(count: number): string {
  return `${count === 1 ? '1 finding' : `${count.toLocaleString('en-US')} findings`} about running this drawing`
}

/**
 * What the opening of a drawing says once where an older copy of the app kept those findings unlisted and they
 * are listed now: how many. A count alone, with no word of the file.
 */
export function listedAgain(count: number): string {
  return `${findingsAboutRunning(count)} ${count === 1 ? 'is' : 'are'} listed again.`
}
