/**
 * For tests alone: the words that the rows of gradients write a picture with, and ten texts made of gradients,
 * each about as long as it is asked to be: the texts that hold the reader of a picture to the length of its text.
 */

export const svg = (inner: string): string => `<svg viewBox="0 0 100 40">${inner}</svg>`
export const stop = (offset: string, colour: string): string => `<stop offset="${offset}" stop-color="${colour}"/>`
export const RED_TO_BLUE = stop('0', '#ff0000') + stop('1', '#0000ff')
export const ALONG = 'gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0"'
export const gradient = (id: string, says = ALONG, stops = RED_TO_BLUE): string => `<linearGradient id="${id}" ${says}>${stops}</linearGradient>`
export const rect = (fill: string, rest = ''): string => `<rect width="100" height="40" fill="${fill}"${rest}/>`

const open = `<linearGradient id="a" ${ALONG}>`

/** Ten texts of about `length` letters each, by what they are made of. */
export const textsOfGradients = (length: number): Record<string, string> => {
  const room = length - 200
  const times = (piece: string): string => piece.repeat(Math.floor(room / piece.length))
  return {
    'gradients that are never closed': svg(`${times(open)}`),
    'gradients of one name': svg(`${times(gradient('a'))}${rect('url(#a)')}`),
    'stops of one gradient': svg(`${open}${times(stop('0.5', '#123456'))}</linearGradient>${rect('url(#a)')}`),
    'stops outside every gradient': svg(`${times(stop('0.5', '#123456'))}${rect('#00ff00')}`),
    'ends with nothing open': svg(`${times('</linearGradient></defs>')}${rect('#00ff00')}`),
    'defs that are never closed': svg(times('<defs>')),
    'a name as long as the text': svg(`${gradient('n'.repeat(room / 2 - 200))}${rect(`url(#${'n'.repeat(room / 2 - 200)})`)}`),
    'a url that is never closed': svg(rect(`url(#${'n'.repeat(room)}`)),
    'a url of blanks': svg(rect(`url(${' '.repeat(room)}`)),
    'a ring of borrowing': svg(`${times('<linearGradient id="a" href="#a"/>')}${rect('url(#a)')}`),
  }
}

/**
 * The three of the ten that are one long stretch: the reader asks a handful of patterns of them, as often at any
 * length, and each ask reads the whole stretch. What that costs is work of the pattern engine inside one ask.
 */
export const ONE_STRETCH = ['a name as long as the text', 'a url that is never closed', 'a url of blanks'] as const
