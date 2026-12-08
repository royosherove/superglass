/** What a PDF's file holds, read from its bytes as a text of one letter a byte. */

import { inflateSync } from 'node:zlib'

export const timesIn = (text: string, word: string): number => text.split(word).length - 1

/** How many pictures a PDF keeps as images: its image objects, less those that are the see-through part of another. */
export const imagesIn = (text: string): number => timesIn(text, '/Subtype /Image') - timesIn(text, '/SMask')

/** What the pages of a PDF draw, unpacked: the text of each page's own stream that draws an image. */
export function pagesThatDrawImages(text: string): string[] {
  const pages: string[] = []
  for (let at = text.indexOf('stream\n'); at >= 0; at = text.indexOf('stream\n', at + 1)) {
    const says = text.slice(text.lastIndexOf('obj', at), at)
    if (says.includes('/Subtype /Image') || !says.includes('FlateDecode')) continue
    try {
      const body = inflateSync(Buffer.from(text.slice(at + 7, text.indexOf('endstream', at)).replace(/\n$/, ''), 'latin1')).toString('latin1')
      if (body.includes(' Do')) pages.push(body)
    } catch {
      // A stream that is no packed text of a page.
    }
  }
  return pages
}

/** The images that the pages of a PDF draw, in the order of the drawing, each with the matrix that places it. */
export const imagesDrawn = (text: string): { image: string; at: string }[] =>
  pagesThatDrawImages(text).flatMap((page) => [...page.matchAll(/([^\n]+ cm)\n\/(I\d+) Do/g)].map(([, at, image]) => ({ image, at })))
