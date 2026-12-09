import { transform } from 'lightningcss'
import { describe, expect, it } from 'vitest'
import { blocks, declarations, rules, sheet } from '../../styles/testing/sheet'
import { lettersFor, usualPx } from './testing/usualSize'

/*
 * A larger interface text is a narrower bar: the top bar and the view bar give way by
 * their own letters, so each step of theirs is written as the bar's width in px at the usual size over the
 * bar's usual letter, in em of the bar (./testing/usualSize.ts says in which form, and why). Held from the text
 * of the sheet: at the usual size every step is at the px it was at before the text had a size, every line whose
 * height was written in px is as high, and the build writes each of those numbers as the sheet does. What a
 * window paints is measured in the running app (e2e/text-size-fit.spec.ts). The status bar's four steps are held
 * in ./statusSteps.test.ts, by the same form.
 */

const SHEET = sheet('ui/chrome/chrome.css')
const LIST = sheet('commands/palette/palette.css')
const TOKENS = declarations(sheet('styles/tokens.css'), ':root')

/** A token's size in px at the usual size, as tokens.css writes it. */
const px = (token: string): number => Number(/^(\d+)px$/.exec(TOKENS.get(token) ?? '')![1])

/** The size the page's words have where no rule gives them another: the body's. */
const BODY = /^var\((--text-\w+)\)$/.exec(declarations(sheet('styles/base.css'), 'body').get('font-size') ?? '')![1]

/** The widths, in px at the usual size, at which a bar's steps stand, in the order written; NaN for a step written any other way. */
function stepsOf(container: string, letter: number): number[] {
  const written = new RegExp(`^@container ${container} \\(max-width: ([\\d.]+)em\\)$`)
  return blocks(SHEET)
    .map(({ head }) => head)
    .filter((head) => head.startsWith(`@container ${container} `))
    .map((head) => usualPx(written.exec(head)?.[1] ?? '', letter))
}

/** A line's height in px at the usual size: what the rule writes as a number of its own letters, times those letters. */
function lineOf(selector: string): number {
  const rule = declarations(SHEET, selector)
  return usualPx(rule.get('line-height') ?? '', px(/^var\((--text-\w+)\)$/.exec(rule.get('font-size') ?? '')![1]))
}

/** Every length a sheet writes in letters: the bars' steps, the heights in em and the lines' heights, each once. */
const inLetters = (css: string): number[] =>
  [...new Set([...css.matchAll(/(?:max-width: ?|width ?<= ?|height: ?)([\d.]+)em\b|line-height: ?([\d.]+)(?=[;}\s])/g)].map(([, length, line]) => Number(length ?? line)))].sort((a, b) => a - b)

/** A sheet as the build writes it: by the minifier the build itself calls. */
const built = (css: string): string => new TextDecoder().decode(transform({ filename: 'sheet.css', code: new TextEncoder().encode(css), minify: true }).code)

describe('the bars give way by their own letters, and at the usual size as they always did', () => {
  it('the top bar’s letter is the page’s, and the view bar’s too: neither sets a size of its own', () => {
    expect(declarations(SHEET, '.chrome-top').get('font-size')).toBeUndefined()
    expect(declarations(SHEET, '.chrome-viewbar.chrome-viewbar').get('font-size')).toBeUndefined()
    expect(px(BODY)).toBe(13)
  })

  it('the top bar’s ten steps stand at 1790 and 1630 px, where the word of the app’s name goes, at 1360, 1250, 1110 and 1094 px, with a warning at 1380, 1210 and 1194, and at 600', () => {
    expect(stepsOf('chrome-top', px(BODY))).toEqual([1790, 1630, 1360, 1250, 1110, 1094, 1380, 1210, 1194, 600])
  })

  it('the first two steps take the word of the app’s name away, in AI factory in the wider bar, and leave the mark: no rule of the sheet hides the mark, and no other hides the word', () => {
    const hidden = (letters: string) => rules(blocks(SHEET).find(({ head }) => head === `@container chrome-top (max-width: ${letters}em)`)?.body ?? '').map(({ head, body }) => [head, body.trim()])
    expect(hidden(lettersFor(1790, px(BODY)))).toEqual([[".chrome-top[data-interface='factory'] .chrome-app__name", 'display: none;']])
    expect(hidden(lettersFor(1630, px(BODY)))).toEqual([['.chrome-app__name', 'display: none;']])
    const hiding = rules(SHEET).filter(({ body }) => /display:\s*none/.test(body)).map(({ head }) => head)
    expect(hiding.filter((selector) => /\.chrome-(app|mark)/.test(selector))).toEqual([".chrome-top[data-interface='factory'] .chrome-app__name", '.chrome-app__name'])
  })

  it('the view bar’s two steps stand at 500 and 420 px', () => {
    expect(stepsOf('chrome-viewbar', px(BODY))).toEqual([500, 420])
  })

  it('no step of the three bars is written in px: a larger text would then hide the diagram’s name', () => {
    const heads = blocks(SHEET).map(({ head }) => head)
    expect(heads.filter((head) => /^@container chrome-(top|viewbar|status) /.test(head) && /\dpx/.test(head))).toEqual([])
  })

  it('the status bar’s line is 16 px high at the usual size, and a message’s lines 18', () => {
    expect(lineOf('.chrome-status')).toBe(16)
    expect(lineOf('.chrome-toast')).toBe(18)
    expect(lineOf('.chrome-toast-copy')).toBe(18)
  })

  it('the second line of a row of the list of commands is 20 px high at the usual size, its box and its line by one length', () => {
    const second = declarations(LIST, '.palette__rest')
    expect(second.get('line-height')).toBe(second.get('height'))
    expect(usualPx(/^([\d.]+)em$/.exec(second.get('height') ?? '')?.[1] ?? '', px(BODY))).toBe(20)
  })

  it('the words in that line are as high as the line: the explanation and the group’s name, smaller of letter, write no line of their own and inherit a length', () => {
    expect(declarations(LIST, '.palette__rest').get('line-height')).toMatch(/^[\d.]+em$/)
    expect(['.palette__hint', '.palette__group'].map((words) => declarations(LIST, words).get('line-height'))).toEqual([undefined, undefined])
  })

  it('no line of the sheet has a height in px: such a line is lower than its letters at a larger text', () => {
    expect(rules(SHEET).filter(({ body }) => /line-height:\s*[\d.]+px/.test(body)).map(({ head }) => head)).toEqual([])
  })

  it('the build writes every one of those numbers as the sheet does: the built page is the development page to the px', () => {
    expect(inLetters(built(SHEET))).toEqual(inLetters(SHEET))
    expect(inLetters(built(LIST))).toEqual(inLetters(LIST))
  })

  it('no length is left to the build to work out: it rounds a sum of letters to the nearest, a hair under the px', () => {
    const sums = (css: string): string[] => css.match(/calc\(\s*[\d.]+(?:em)?\s*\/\s*[\d.]+\s*\)/g) ?? []
    expect([...sums(SHEET), ...sums(LIST)]).toEqual([])
  })
})
