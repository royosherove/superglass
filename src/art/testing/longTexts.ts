/**
 * Texts that a browser draws in no time and that cost a careless reckoning the square of their length: for the
 * cases of the work that reckoning a picture takes (../paintCount.ts). Each is a handful of shapes; `count` is
 * how often its one costly thing is written.
 */

import { TEXT_BOUNDS } from '../textCount'
import { svgAddress } from './madePictures'

const svg = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${inside}</svg>`

/**
 * A picture that carries one long `text` in each place where the count reads a text for variables and labels:
 * a label, an outline, a fill, a style and a sheet. Each is one shape.
 */
export const CARRIES_A_TEXT: Readonly<Record<string, (text: string) => string>> = {
  'a label': (text) => svg(`<rect aria-label="${text}"/>`),
  'an outline': (text) => svg(`<path d="${text}"/>`),
  'a fill': (text) => svg(`<rect fill="${text}"/>`),
  'a style': (text) => svg(`<rect style="fill:${text}"/>`),
  'a sheet': (text) => svg(`<style>rect{fill:${text}}</style><rect/>`),
}

/** A label that names an outline `count` times, each name before 123 letters, and writes none: nothing ends the look from a name. */
export const outlinesNamed = (count: number): string => CARRIES_A_TEXT['a label'](`path(${'x'.repeat(123)}`.repeat(count))

/** An animation that writes `count` dash patterns, with twice as many blanks behind the last. */
export const dashPatternsBeforeBlanks = (count: number): string => svg(`<rect stroke="red"><animate attributeName="stroke-dasharray" values="${'1;'.repeat(count)}${' '.repeat(2 * count)}"/></rect>`)

/**
 * A DOCTYPE that begins `count` names in a comment between its brackets, each before 120 letters: no blank and no
 * quotation mark ends one. Written bare between the brackets the names declare, and no door takes the text.
 */
export const namesWithoutEnd = (count: number): string => `<!DOCTYPE svg [<!--${`<!ENTITY${'x'.repeat(120)}`.repeat(count)}-->]>${svg('<rect/>')}`

/** A label that names an outline once and writes it, before `units` letters. */
export const outlineNamedOnce = (units: number): string => CARRIES_A_TEXT['a label'](`path('M0 0')${'x'.repeat(units)}`)

/** A dash for an outline's stroke. */
export const DASHED = 'stroke="#000" stroke-dasharray="5 5" '

/** A path of small lines, `units` long, under `dash` or under none: the count reads every number of its outline. */
export const linesOfAPath = (units: number, dash = ''): string => svg(`<path ${dash}d="M5 5${'l1 0l0 1l-1 0l0-1'.repeat(units / 16)}"/>`)

/** A line through points, `units` long. */
export const pointsOfALine = (units: number): string => svg(`<polyline points="${'5 5 6 5 6 6 5 6 '.repeat(units / 16)}"/>`)

/** A style of `count` colons, each behind three letters of an address's scheme with an escaped tab before each letter. */
export const colonsBehindEscapes = (count: number): string => svg(`<rect style="${'\\9 a\\9 t\\9 a:'.repeat(count)}"/>`)

/** A style of `count` escaped tabs before its one colon. */
export const escapesBeforeOneColon = (count: number): string => svg(`<rect style="${'\\9 '.repeat(count)}:"/>`)

/** One attribute that names a part `count` times, with no colon anywhere after it. */
export const addressesWithoutColon = (count: number): string => svg(`<rect fill="${';url(#a)'.repeat(count)}"/>`)

/** One class written `count` times on a shape, and a rule that names `count` parts for that class. */
export const classTimesRule = (count: number): string => svg(`<style>.c{${'fill:url(#a);'.repeat(count)}}</style><rect class="${'c '.repeat(count)}"/>`)

/** An animation that names one id `count` times, and `count` parts that carry the id. */
export const namesTimesTwins = (count: number): string => svg(`<x filter="${';url(#x):'.repeat(count)}" to="#y"/>${'<a id="x"/>'.repeat(count)}`)

/** A rule that names `count` parts for every element, and groups as deep as elements may stand. */
export function allTimesDepth(count: number): string {
  const deep = TEXT_BOUNDS.around - 1
  return svg(`<style>@media all{a{${'fill:url(#a);'.repeat(count)}}}</style>${'<g>'.repeat(deep)}${'</g>'.repeat(deep)}`)
}

/** A rule of `count` selectors that names `count` parts. */
export const selectorsTimesAddresses = (count: number): string => svg(`<style>${'a,'.repeat(count)}a{${'x:url(#i);'.repeat(count)}}</style><a/>`)

/** `count` pictures inside one, each of 200 shapes for which a rule names `names` parts: 200 times `names` steps a picture. */
export function picturesInside(count: number, names: number): string {
  const inside = svgAddress(svg(`<style>.c{${'x:url(#none);'.repeat(names)}}</style>${'<g class="c"/>'.repeat(200)}`))
  return svg(`<image href="${inside}"/>`.repeat(count))
}
