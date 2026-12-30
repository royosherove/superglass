import type { BrandType } from '../../look/brandType'
import type { FontVariant } from './fontMetrics'
import { textLines } from './textFit'

/**
 * The words of a label in the font of a brand, with a line break wherever the widths that the drawing keeps break
 * them. The text renderer and a canvas would else measure the letters that they have, and break a name in other
 * places on a computer that lacks the font's file.
 */

export interface BrokenText {
  text: string
  /** Where a letter of the text was moved on by a break that stands in the place of no white space, each as its place in the text before. */
  moved: readonly number[]
}

const WHITE_SPACE = /[^\S\u00A0\n]/

export function brokenText(text: string, fontSize: number, maxWidth: number, variant: FontVariant, type: BrandType): BrokenText {
  const lines = textLines(text, fontSize, maxWidth, variant, type)
  const moved: number[] = []
  let out = ''
  let at = 0
  lines.forEach((line, n) => {
    out += line
    at += line.length
    let blank = ''
    while (at < text.length && WHITE_SPACE.test(text[at])) blank += text[at++]
    if (n === lines.length - 1) out += blank + text.slice(at)
    else if (text[at] === '\n') {
      out += `${blank}\n`
      at++
    } else if (blank !== '') out += `${blank.slice(0, -1)}\n`
    else {
      moved.push(at)
      out += '\n'
    }
  })
  return { text: out, moved }
}

/** The place of a letter of the text in the broken one. */
export const placeIn = ({ moved }: BrokenText, at: number): number => at + moved.filter((one) => one <= at).length
