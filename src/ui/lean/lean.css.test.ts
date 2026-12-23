import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { usualPx } from '../chrome/testing/usualSize'
import { TEXT_STEPS } from '../settings/textSizeChoice'
import { FOOT_FORMS, PLACE_FORMS } from './lineFit'

/*
 * The sheet of the simple UI's (UI-v2's) two lines rides with their folder and stays in the page after the
 * switch back to the classic UI: so no rule of it may reach a part of the classic UI by that part's own class,
 * a cell of the window or the root. It sets sizes inside the two cells and writes no grid; the cells have
 * their heights from the shell. Held from the sheet's text.
 */

/** A sheet's text without its comments. */
const sheetAt = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const text = sheetAt('./lean.css')
/** The page's letter at the usual text size, in px: the steps of a line are written in it (../chrome/chromeGivesWay.css.test.ts holds the letter). */
const USUAL_LETTER = 13
/** Every selector of the sheet, a rule inside a container's step among them. */
const selectors = [...text.matchAll(/(?:^|[{}])\s*([^{}@]+?)\s*\{/g)].flatMap((rule) => rule[1].split(',').map((one) => one.trim()))
/** What the sheet declares for one selector, over all its rules: the property's last value. `sheet`: another sheet's text, where the folder's is held against it. */
function declared(selector: string, sheet = text): Record<string, string> {
  const found: Record<string, string> = {}
  for (const rule of sheet.matchAll(/(?:^|})\s*([^{}@]+?)\s*\{([^{}]*)(?=\})/g)) {
    if (!rule[1].split(',').some((one) => one.trim() === selector)) continue
    for (const line of rule[2].split(';')) {
      const at = line.indexOf(':')
      if (at > 0) found[line.slice(0, at).trim()] = line.slice(at + 1).trim()
    }
  }
  return found
}

describe('the sheet of the simple UI’s two lines', () => {
  it('begins every selector with a class of the folder’s own and names no class of the classic UI, no cell of the window and no root but to ask whether a larger text is in force; it writes no grid but the saying’s plate’s own and no height of a cell, and no step of it is in px (a guard)', () => {
    expect(selectors.length).toBeGreaterThan(10)
    for (const whole of selectors) {
      // The one thing a rule may ask of the root: whether a larger text is in force, or which (the mark that ../settings/textSizeChoices.ts lays there).
      const selector = whole.replace(/^:root\[data-text-size(?:='(?:130|150)')?\] /, '')
      expect(selector, selector).toMatch(/^\.lean-/)
      const classes = [...selector.matchAll(/\.([\w-]+)/g)].map((found) => found[1])
      expect(classes.filter((name) => !name.startsWith('lean-')), selector).toEqual([])
      expect(selector, selector).not.toMatch(/:root|\bhtml\b|\bbody\b|#root/)
    }
    expect(text).not.toMatch(/--topbar-h|--strip-h/)
    // The one grid the sheet writes is the plate's of what was last said, inside the place line's cell.
    for (const rule of text.matchAll(/(?:^|})\s*([^{}@]+?)\s*\{[^{}]*grid-template[^{}]*(?=\})/g)) for (const selector of rule[1].split(',')) expect(selector.trim(), selector).toMatch(/ \.lean-said$/)
    for (const step of text.matchAll(/@container[^{]*/g)) expect(step[0], step[0]).not.toMatch(/\dpx/)
    expect([...text.matchAll(/@media[^{]*/g)].filter((step) => /\dpx/.test(step[0]))).toEqual([])
  })

  it('draws nothing of the chat’s head until the first answer is in, and keeps its place: in the state “unknown” what the holder holds is unseen, and takes its room all the same (a browser case watches the frames)', () => {
    expect(declared(".lean-connects[data-state='unknown'] > *")).toEqual({ visibility: 'hidden' })
  })

  it('draws the chat’s status in the sheet’s head by its room’s form: the long words in “long” alone, the short ones in “short” alone, none in “picture”; and the room takes what the name and “Close” leave, whatever stands in it (a guard)', () => {
    const words = selectors.filter((one) => /\.lean-connects__/.test(one))
    expect(words).toEqual([".lean-connects:not([data-form='long']) .lean-connects__label", ".lean-connects:not([data-form='short']) .lean-connects__short"])
    for (const hidden of words) expect(declared(hidden), hidden).toEqual({ display: 'none' })
    expect([declared('.lean-connects').flex, declared('.lean-connects')['min-width'], declared('.lean-connects > *').flex]).toEqual(['1 1 0', '0', 'none'])
  })

  it('draws every form of the place line’s list: a rule of the sheet names each by the room’s `data-form`, but the first, in which nothing is given up', () => {
    for (const form of PLACE_FORMS.slice(1)) expect(selectors.filter((selector) => selector.startsWith('.lean-place') && selector.includes(`[data-form='${form}']`)).length, form).toBeGreaterThan(0)
    // No form is named that the list does not hold.
    const named = new Set(selectors.flatMap((selector) => (selector.startsWith('.lean-place') ? [...selector.matchAll(/\[data-form='([\w-]+)'\]/g)].map((found) => found[1]) : [])))
    expect([...named].filter((form) => !(PLACE_FORMS as readonly string[]).includes(form))).toEqual([])
  })

  it('lets no part of the place line lie on another in the last form: there the run’s row gives first and is cut at its own edge, then the voice, which keeps a least of its own, then the open diagram’s name, then the place’s name, and a chip’s first sentence only after all of them: each weight at least a million times the next; a chip’s second sentence leaves, its press cannot shrink, and what gives way is cut inside its own box', () => {
    const LAST = ".lean-place[data-form='least']"
    expect([declared('.lean-chip > button').flex, declared(`${LAST} .lean-chip__more`).display]).toEqual(['none', 'none'])
    /** The weight of `flex-shrink`: the second word of `flex`, or the value of `flex-shrink` itself. */
    const shrink = (value: string | undefined): number => Number((value ?? '').split(/\s+/).length >= 3 ? (value ?? '').split(/\s+/)[1] : value)
    const weights = [shrink(declared(`${LAST} .lean-place__run`)['flex-shrink']), shrink(declared(`${LAST} .lean-place__voice`).flex), shrink(declared('.lean-place__inside').flex), shrink(declared('.lean-place__says').flex), shrink(declared('.lean-chip').flex)]
    expect(weights.every((weight) => Number.isFinite(weight) && weight > 0), String(weights)).toBe(true)
    for (let at = 1; at < weights.length; at += 1) expect(weights[at - 1] / weights[at], `${weights[at - 1]} before ${weights[at]}`).toBeGreaterThanOrEqual(1_000_000)
    // What gives is cut in its own box, and what does not keeps its least.
    expect([declared(`${LAST} .lean-place__run`)['overflow-x'], declared(`${LAST} .lean-place__voice`)['min-width'], declared(`${LAST} .lean-said`)['min-width'], declared('.lean-place__says').overflow]).toEqual(['clip', 'auto', 'auto', 'hidden'])
    expect([declared('.lean-chip__says').overflow, declared('.lean-chip__words')['text-overflow'], declared(`${LAST} .lean-chip`)['overflow-x']]).toEqual(['hidden', 'ellipsis', 'clip'])
    // The classic chip's last words leave there, reached by their attribute; the voice begins at the saying's claim (its words count for nothing: the claim is measured in their cell) and the saying keeps 12 em, ending in "…".
    expect([declared(`${LAST} [data-testid='run-chip-after']`).display, declared(`${LAST} .lean-place__voice`).flex]).toEqual(['none', '0 1e18 auto'])
    const words = declared(`${LAST} .lean-said__words`)
    expect([words.contain, words.overflow, words['text-overflow'], declared(`${LAST} .lean-said`)['grid-template-columns']]).toEqual(['inline-size', 'hidden', 'ellipsis', 'auto minmax(12em, 1fr)'])
    // The classic chip stands with room for its "…" or not at all.
    expect([declared(`${LAST} [data-testid='run-chip']`)['max-width']?.startsWith('clamp(0px, calc((100% - 8.62em'), declared(`${LAST} [data-testid='run-chip']`).overflow]).toEqual([true, 'hidden'])
  })

  it('gives up in every later form what an earlier form gave up: the line of what work waited for, the counts, the scenario’s name at its least and a chip’s second sentence are each named for the form that first gives them up and for every form after it, and for none before', () => {
    const GIVEN: [(typeof PLACE_FORMS)[number], string][] = [['no-waits', "[data-testid='run-chip-waits']"], ['no-counts', '.lean-place__counts'], ['short-scenario', "[data-testid='scenario-picker']"], ['no-more', '.lean-chip__more']]
    for (const [first, part] of GIVEN) expect(PLACE_FORMS.filter((form) => selectors.includes(`.lean-place[data-form='${form}'] ${part}`)), part).toEqual(PLACE_FORMS.slice(PLACE_FORMS.indexOf(first)))
  })

  it('keeps “More” whole in every form: the line’s end and “More” cannot shrink and no form’s rule names them; no rule of the sheet draws a door before it; and “Said earlier” is off the line by one class of its own', () => {
    expect([declared('.lean-place__end').flex, declared('.lean-more').flex]).toEqual(['none', 'none'])
    expect(selectors.filter((selector) => selector.includes('[data-form=') && /\.lean-(place__end|more)\b/.test(selector))).toEqual([])
    // The panel under the drawing is a row of "More" alone: nothing of a door is in the sheet, and no form is named for one.
    expect(selectors.filter((selector) => selector.includes('lean-door'))).toEqual([])
    expect(PLACE_FORMS.filter((form) => form.includes('door'))).toEqual([])
    // The end stands at the line's right by itself, and directly after the app's voice where that stands.
    expect([declared('.lean-place__end')['margin-left'], declared('.lean-place__voice ~ .lean-place__end')['margin-left']]).toEqual(['auto', '0'])
    expect(declared('.lean-said-earlier--away')).toEqual({ display: 'none' })
    expect(selectors.filter((selector) => selector.includes('lean-said-earlier--away'))).toEqual(['.lean-said-earlier--away'])
  })

  it('draws “More” as the button it is: the frame of the kit’s buttons by the kit’s own tokens, its sides one px less each so that the frame costs the line no width, and after the word a “v” of two strokes in the text’s own measure', () => {
    const button = declared('.lean-more > button')
    expect([button.border, button.background, button.padding, button['font-weight']]).toEqual(['1px solid var(--line-strong)', 'var(--bg-raised)', '0 5px', '500'])
    const v = declared('.lean-more > button::after')
    expect([v.content, v.border, v.transform, v.flex]).toEqual(["''", 'solid currentColor', 'rotate(45deg)', 'none'])
    // Nothing of the "v" is in px: it is as large beside the word at every size of the text.
    for (const measure of ['width', 'height', 'margin', 'border-width']) expect(v[measure], measure).toMatch(/^[-\d.em ]+$/)
  })

  it('keeps the saying’s first eighty letters before the place’s sentence keeps more than its name: from the form in which the saying is held on, its plate is a grid whose words’ cell holds the claim, unseen and of no height, and the words count for nothing when the row is measured; held, the saying takes what the line leaves; then the place’s sentence gives way beside it, counting for its name and “…” and taking what is spare, while the saying stands at its claim', () => {
    const held = PLACE_FORMS.indexOf('held')
    for (const form of PLACE_FORMS.slice(held)) {
      const of = (part: string): Record<string, string> => declared(`.lean-place[data-form='${form}'] ${part}`)
      const claim = of('.lean-said::after')
      // The claim is the generated words of a part that is not seen: nothing a screen reader reads, a selection copies or the browser's find finds.
      expect([of('.lean-said').display, claim.content, claim['grid-area'], claim.height, claim.visibility, claim['white-space'], of('.lean-said__words')['grid-area'], of('.lean-said__words').contain], form).toEqual(['grid', 'attr(data-claim)', '1 / 2', '0', 'hidden', 'nowrap', '1 / 2', 'inline-size'])
    }
    for (const form of PLACE_FORMS.slice(0, held)) expect([declared(`.lean-place[data-form='${form}'] .lean-said`), declared(`.lean-place[data-form='${form}'] .lean-place__says`)], form).toEqual([{}, {}])
    // Held: the saying grows into what the line leaves; the run's row does not, and the place's sentence is not touched.
    const HELD = ".lean-place[data-form='held']"
    expect([declared(`${HELD} .lean-said`).flex, declared(`${HELD} .lean-place__voice`).flex, declared(`${HELD} .lean-place__run`)['flex-grow'], declared(`${HELD} .lean-place__says`)]).toEqual(['1 1 auto', '1 1 auto', '0', {}])
    // Then the sentence: it grows from its least, its name is not cut, what the place is for ends in "…"; the saying has no rule to grow by.
    const SHORT = ".lean-place[data-form='short-place']"
    expect([declared(`${SHORT} .lean-place__says`).display, declared(`${SHORT} .lean-place__says`).flex, declared(`${SHORT} .lean-place__name`).flex, declared(`${SHORT} .lean-place__what`).flex, declared(`${SHORT} .lean-place__what`)['text-overflow'], declared(`${SHORT} .lean-place__run`)['flex-grow']]).toEqual(['flex', '1 1 auto', 'none', '1 1 1.2em', 'ellipsis', '0'])
    expect([declared(`${SHORT} .lean-said`).flex, declared(`${SHORT} .lean-place__voice`).flex]).toEqual([undefined, undefined])
  })

  it('lets a saying that is longer than its cell go onto a second line and no further: from the form in which the saying is held on, its words wrap and are cut after two lines, and the plate grows with them from its usual height; before that form the saying is one line', () => {
    for (const form of PLACE_FORMS.slice(PLACE_FORMS.indexOf('held'))) {
      const words = declared(`.lean-place[data-form='${form}'] .lean-said__words`)
      const plate = declared(`.lean-place[data-form='${form}'] .lean-said`)
      expect([words['white-space'], words.display, words['-webkit-box-orient'], words['-webkit-line-clamp'], words.overflow, plate.height, plate['min-height']], form).toEqual(['normal', '-webkit-box', 'vertical', '2', 'hidden', 'auto', 'var(--control-h-sm)'])
    }
    expect([declared('.lean-said__words')['white-space'], declared('.lean-said').height]).toEqual(['nowrap', 'var(--control-h-sm)'])
  })

  it('keeps the picture’s cell of a row of “Said earlier” as wide as the picture is drawn, and gives the gap of the empty cell back at the plate’s edge where a saying with no picture is a grid', () => {
    const drawn = /size=\{(\d+)\}/.exec(readFileSync(new URL('../Toasts.tsx', import.meta.url), 'utf8').split('export function ToneIcon')[1])?.[1]
    expect([declared('.lean-said-list__tone').flex, declared('.lean-said-list__tone').width]).toEqual(['none', `${drawn}px`])
    // The grid keeps its gap after the picture's cell, empty or not: the plate's own padding, less that gap.
    expect([declared('.lean-said').gap, declared('.lean-said').padding]).toEqual(['var(--sp-1)', '0 var(--sp-2)'])
    for (const form of PLACE_FORMS.slice(PLACE_FORMS.indexOf('held'))) expect(declared(`.lean-place[data-form='${form}'] .lean-said:not(:has(> svg))`), form).toEqual({ 'padding-left': 'calc(var(--sp-2) - var(--sp-1))' })
  })

  it('draws nothing of the place’s name where the last form has no room for it whole: the sentence is one line of its two parts after an empty part that keeps the line, and a part that does not fit leaves that line; where the row has room to spare there, the run’s row takes it', () => {
    const LAST = ".lean-place[data-form='least']"
    const says = declared(`${LAST} .lean-place__says`)
    const keeps = declared(`${LAST} .lean-place__says::before`)
    expect([says.display, says['flex-wrap'], says['align-content'], says.height, keeps.content, keeps.height, declared(`${LAST} .lean-place__name`).flex, declared(`${LAST} .lean-place__what`).flex, declared('.lean-place__says').overflow]).toEqual(['flex', 'wrap', 'flex-start', '1lh', "''", '1lh', 'none', 'none', 'hidden'])
    expect([declared(`${LAST} .lean-place__run`)['flex-grow'], declared('.lean-place .lean-place__run').flex]).toEqual([undefined, '1 1000000 auto'])
  })

  it('says the picker’s least in the text’s own measure, so that three letters of the scenario’s name, its “…” and the arrow stand at every size of the text; and from the form in which the name is cut the picker counts for that least and takes what the row has spare, up to its whole name', () => {
    const PICKER = "[data-testid='scenario-picker']"
    expect(text).not.toMatch(/112px/)
    // The row keeps the picker's least and the strip's own gap after it, so that the picker has its least whole where the chip does not stand.
    expect(declared('.lean-place .lean-place__run')['min-width']).toBe('calc(8.62em + var(--sp-3))')
    for (const form of ['short-scenario', 'no-more', 'held', 'short-place', 'least']) {
      const picker = declared(`.lean-place[data-form='${form}'] ${PICKER}`)
      expect([picker.flex, picker.width, picker['max-width']], form).toEqual(['1000000 100000 8.62em', '8.62em', 'max-content'])
    }
    // No earlier form touches the picker: its name is whole there.
    for (const form of ['whole', 'no-waits', 'no-counts']) expect(declared(`.lean-place[data-form='${form}'] ${PICKER}`), form).toEqual({})
  })

  it('draws every form of the foot line’s list but the first, and each gives up what the forms before it gave up; no rule of the sheet takes the layer’s button, the way back, the pair, “Fit”, “3D” or the kept words off the line: what a rule of the foot line hides is the dimmed layers’ words, the rest of the layer’s name after its first letters, the key printed on “Find”, the mode’s name, the whole words of the way back where its short ones are drawn, and, from the form in which the sentence may be cut on, the key printed on the mode’s button; then, so that the sentence keeps its first clause, the layer’s name with its colon and, a form later, the figure after “Fit”; in those three forms the sentence’s claim is drawn unseen and of no height and its words count for nothing in the measure; in the last form alone the sentence counts for nothing; and a step of a container, where the foot line has one, is under the classic bar’s name, the top line’s two are under the line’s own, and each is in the line’s letters', () => {
    for (const form of FOOT_FORMS.slice(1)) expect(selectors.filter((selector) => selector.startsWith('.lean-foot') && selector.includes(`[data-form='${form}']`)).length, form).toBeGreaterThan(0)
    // The closing brace is looked at and not taken: of two rules that hide and follow each other the second is read too.
    const hiding = [...text.matchAll(/(?:^|})\s*([^{}@]+?)\s*\{([^{}]*display:\s*none[^{}]*)(?=\})/g)].flatMap((rule) => rule[1].split(',').map((one) => one.trim()))
    const ofTheFoot = hiding.filter((selector) => selector.includes('.lean-foot'))
    expect(ofTheFoot.length).toBeGreaterThan(20)
    for (const selector of ofTheFoot) expect(selector, selector).toMatch(/(\.lean-foot__dimmed|\.lean-foot__layer-rest|\.lean-foot__layer-name|\.lean-foot__layer-colon|\.lean-foot__find kbd|\.lean-foot__zoom|\.lean-foot__mode > span > span:first-child|\.lean-foot__mode kbd|\.lean-foot__gives:empty\)?|\[data-short\] > span)$/)
    const hides = (part: string) => FOOT_FORMS.filter((form) => declared(`.lean-foot[data-form='${form}'] ${part}`).display === 'none')
    const from = (form: (typeof FOOT_FORMS)[number]) => FOOT_FORMS.slice(FOOT_FORMS.indexOf(form))
    // What gives while the sentence stands whole, each from its own form on; the layer's name goes to its least, and "…" stands for the rest there.
    expect([hides('.lean-foot__dimmed'), hides('.lean-foot__layer-rest'), hides('.lean-foot__find kbd'), hides('.lean-foot__mode > span > span:first-child')]).toEqual([from('no-dimmed'), from('short-layer'), from('short-find'), from('no-mode-name')])
    expect(FOOT_FORMS.filter((form) => declared(`.lean-foot[data-form='${form}'] .lean-foot__layer-head[data-cut]::after`).content === "'…'")).toEqual(from('short-layer'))
    // The way back reads its short words from its own form on: its whole words leave the drawing, and the short ones, which the span around them carries, are drawn in their place.
    expect([hides('[data-short] > span'), FOOT_FORMS.filter((form) => declared(`.lean-foot[data-form='${form}'] [data-short]::after`).content === 'attr(data-short)')]).toEqual([from('short-switch'), from('short-switch')])
    // Then the sentence may be cut, after its first clause: the claim stands under the words, a line of no height that is not seen, and the words are a box of their own that counts for nothing, so that the row measures everything else whole and that clause. The key printed on the mode's button leaves from there on: its words stay.
    const KEEPS = FOOT_FORMS.slice(FOOT_FORMS.indexOf('short-says'), -1)
    expect([[...KEEPS], hides('.lean-foot__mode kbd')]).toEqual([['short-says', 'layer-alone', 'no-zoom'], from('short-says')])
    for (const form of FOOT_FORMS) {
      const of = (part: string): Record<string, string> => declared(`.lean-foot[data-form='${form}'] ${part}`)
      const [claim, words] = [of('.lean-foot__says::after'), of('.lean-foot__words')]
      const laid = [claim.content, claim.display, claim.height, claim.visibility, claim['white-space'], words.display, words.contain, words.overflow, words['text-overflow']]
      expect(laid, form).toEqual((KEEPS as readonly string[]).includes(form) ? ['attr(data-claim)', 'block', '0', 'hidden', 'nowrap', 'block', 'inline-size', 'hidden', 'ellipsis'] : laid.map(() => undefined))
    }
    // To keep that clause the layer's button reads its word alone, and a group of facts that holds none takes no room; a form later the figure after "Fit" leaves. The button itself leaves in no form.
    expect([hides('.lean-foot__layer-name'), hides('.lean-foot__layer-colon'), hides('.lean-foot__may-give:has(> .lean-foot__gives:empty)'), hides('.lean-foot__zoom'), hides('.lean-foot__layer')]).toEqual([from('layer-alone'), from('layer-alone'), from('layer-alone'), from('no-zoom'), []])
    // Only in the last form the sentence counts for nothing in the row's own width, and the row may be narrower than its parts.
    expect(FOOT_FORMS.filter((form) => declared(`.lean-foot[data-form='${form}'] .lean-foot__says`).width === '0')).toEqual(['least'])
    expect(FOOT_FORMS.filter((form) => declared(`.lean-foot[data-form='${form}'] > .lean-foot__row`)['min-width'] === '0')).toEqual(['least'])
    // The top line's own two steps are held by the row of the app's name; every other step is the foot line's.
    for (const step of text.matchAll(/@container\s+([\w-]+)[^{]*/g)) {
      expect(step[0], step[0]).toMatch(/\dem\)/)
      if (step[1] !== 'lean-top') expect(step[1], step[0]).toBe('chrome-status')
    }
  })

  it('takes the room of “Sheets” out of the sentence alone: while the button stands in the row the sentence’s words are a box of their own that ends in “…”, and they and the sentence’s claim count in the row for their width less the button’s and the row’s gap, but for a sentence that stands for a longer hint, which counts whole, its words and its claim; no rule hides the button or lays any other part by it', () => {
    const WITH_SHEETS = '.lean-foot__row:has(> .lean-foot__sheets)'
    const LESS = 'calc(-1 * (var(--lean-foot-sheets, 0px) + var(--sp-4)))'
    expect(declared('.lean-foot__row').gap).toBe('var(--sp-4)')
    expect(declared(`${WITH_SHEETS} .lean-foot__words`)).toEqual({ display: 'block', width: '100%', 'margin-right': LESS, overflow: 'hidden', 'text-overflow': 'ellipsis' })
    expect(declared(`${WITH_SHEETS} .lean-foot__says::after`)).toEqual({ width: 'max-content', 'margin-right': LESS })
    const WHOLE = `${WITH_SHEETS} .lean-foot__says[data-whole]`
    expect([declared(`${WHOLE} .lean-foot__words`), declared(`${WHOLE}::after`)]).toEqual([{ 'margin-right': '0' }, { 'margin-right': '0' }])
    expect([...new Set(selectors.filter((selector) => selector.includes('lean-foot__sheets')))]).toEqual([`${WITH_SHEETS} .lean-foot__words`, `${WITH_SHEETS} .lean-foot__says::after`, `${WHOLE} .lean-foot__words`, `${WHOLE}::after`, `${WITH_SHEETS} .lean-foot__says--way-out::after`])
  })

  it('lays a sentence that ends in a way out as two parts in the box of its words: what stands before the way out gives and ends in “…”, the way out never gives and keeps the space before it, and beside “Sheets” its claim keeps its whole width', () => {
    expect(declared('.lean-foot .lean-foot__says .lean-foot__words--way-out')).toEqual({ display: 'flex' })
    expect(declared('.lean-foot__before')).toEqual({ flex: '0 1 auto', 'min-width': '0', overflow: 'hidden', 'text-overflow': 'ellipsis' })
    expect(declared('.lean-foot__way')).toEqual({ flex: 'none', 'white-space': 'pre' })
    expect(declared('.lean-foot__row:has(> .lean-foot__sheets) .lean-foot__says--way-out::after')).toEqual({ 'margin-right': '0' })
  })

  it('lays the panel that a word of what is pressed opens as wide as the page at the right is at rest, by the shell’s `--panel-w` and no width of its own, and never taller than the drawing, by the one bound that the list of shapes has too: its fields roll inside it; and after such a word stands the “v” of “More”', () => {
    const [panel, body, list] = [declared('.lean-part'), declared('.lean-part__body'), declared('.lean-shapes')]
    expect([panel.width, panel['max-height'], panel.padding, body['overflow-y'], body['min-height']]).toEqual(['var(--panel-w)', 'var(--lean-drawing-h)', undefined, 'auto', '0'])
    expect([list.height, panel['--lean-drawing-h'], list['--lean-drawing-h']]).toEqual(['min(41em, var(--lean-drawing-h))', 'calc(100vh - 13rem)', 'calc(100vh - 13rem)'])
    expect(declared('.lean-pressed__opens::after')).toEqual(declared('.lean-more > button::after'))
  })

  it('lays the fields of a part in that panel as the page Properties lays them in a section: in a column, at the kit’s own gap of a section; and each keeps its height, so that the body rolls where the part is taller than the panel', () => {
    const [body, section] = [declared('.lean-part__body'), declared('.k-section__body', sheetAt('../../styles/kit.css'))]
    expect([body.display, body['flex-direction'], body.gap]).toEqual(['flex', 'column', 'var(--sp-2)'])
    expect([section.display, section['flex-direction'], section.gap]).toEqual([body.display, body['flex-direction'], body.gap])
    expect(declared('.lean-part__body > [data-part] > *')).toEqual({ flex: 'none' })
  })

  it('takes the app’s mark and name off the top line together, as the first thing to go where the line is short: the line is a container of its own, and its two steps hide the holder whole, in AI factory in a line of 1016 px or less at the usual text and in Basic of 692 px or less; no other rule of the sheet hides the holder', () => {
    expect([declared('.lean-top').container, declared('.lean-top__app').flex]).toEqual(['lean-top / inline-size', 'none'])
    const steps = [...text.matchAll(/@container lean-top \(max-width: ([\d.]+)em\)\s*\{\s*([^{}]+?)\s*\{\s*([^{}]*?)\s*\}\s*\}/g)].map(([, letters, selector, body]) => [usualPx(letters, USUAL_LETTER), selector, body])
    expect(steps).toEqual([
      [1016, ".lean-top[data-interface='factory'] .lean-top__app", 'display: none;'],
      [692, '.lean-top__app', 'display: none;'],
    ])
    expect([...text.matchAll(/@container lean-top /g)].length).toBe(steps.length)
    expect(selectors.filter((selector) => selector.includes('.lean-top__app'))).toEqual(['.lean-top__app', ...steps.map(([, selector]) => selector)])
  })

  it('gives the tool line its own height, the shell’s `--toolline-h`, and nothing to the foot line under it: the cell lays its two rows itself, and the sheet writes no height of the cell', () => {
    expect([declared('.lean-tools').height, declared('.lean-tools')['box-sizing']]).toEqual(['var(--toolline-h)', 'border-box'])
    expect(selectors.filter((selector) => selector.includes('.lean-tools') && selector.includes('.lean-foot'))).toEqual([])
    expect(text).not.toMatch(/--statusbar-h|--footline-h/)
  })

  it('draws the soft edge of the names’ column in the list of shapes as paint alone: a wash of the panel’s own colour that stays at the edge while the names roll, lets the pointer through and takes no room, its height taken back by a margin of the same measure; and a name that the keys bring into sight stops clear of it by that measure', () => {
    expect(declared('.lean-shapes__names')['--lean-edge']).toMatch(/^[\d.]+em$/)
    const panel = declared('.k-popover', sheetAt('../../styles/kit.css')).background
    const paint = { content: "''", position: 'sticky', 'z-index': '1', display: 'block', height: 'var(--lean-edge)', 'pointer-events': 'none' }
    expect(declared('.lean-shapes__groups[data-more-above]::before')).toEqual({ ...paint, top: '0', 'margin-bottom': 'calc(-1 * var(--lean-edge))', background: `linear-gradient(to bottom, ${panel}, transparent)` })
    expect(declared('.lean-shapes__groups[data-more-below]::after')).toEqual({ ...paint, bottom: '0', 'margin-top': 'calc(-1 * var(--lean-edge))', background: `linear-gradient(to top, ${panel}, transparent)` })
    expect([declared('.lean-shapes__groups[data-more-above]'), declared('.lean-shapes__groups[data-more-below]')]).toEqual([{ 'scroll-padding-top': 'var(--lean-edge)' }, { 'scroll-padding-bottom': 'var(--lean-edge)' }])
  })

  it('stands the area of cloud makers at the foot of the names’ column, never shrunk, set off from the names that roll above it by one line, with its words in the quiet ink of the counts; AWS’s door is a name under a line of its own with square corners, in the area as where it stands alone under the names; the makers’ names are a list with no marks', () => {
    expect(declared('.lean-shapes__cloud')).toEqual({ flex: 'none', 'margin-top': 'var(--sp-1)', 'border-top': '1px solid var(--line)' })
    const words = declared('.lean-shapes__area')
    expect([words.color, words.margin, words['border-top']]).toEqual([declared('.lean-shapes__count').color, '0', undefined])
    expect(declared('.lean-shapes__door')).toEqual({ flex: 'none', 'margin-top': 'var(--sp-1)', 'border-top': declared('.lean-shapes__cloud')['border-top'], 'border-radius': '0' })
    expect(selectors.filter((selector) => selector.includes('.lean-shapes__door'))).toEqual(['.lean-shapes__door'])
    expect(declared('.lean-shapes__makers')).toEqual({ margin: '0', padding: '0', 'list-style': 'none' })
  })

  it('keeps one pixel of room under the last of the names that roll, and stops a name that the keys bring into sight that far from the foot: the heights of the names need not add up to whole pixels, and the last name is whole in sight all the same', () => {
    const roll = declared('.lean-shapes__groups')
    expect([roll.padding, roll['scroll-padding-bottom']]).toEqual(['0 0 1px', '1px'])
    // While names go on below, the soft edge keeps its own, larger stop.
    expect(declared('.lean-shapes__groups[data-more-below]')['scroll-padding-bottom']).toBe('var(--lean-edge)')
  })

  it('keeps room for three names above the area of cloud makers: the height of a name and the floor of three names are each declared once, on the names’ column, in the letter that a name is set in; a name is that high and the names that roll are never lower than the floor. Where the column has no room for the floor and the area, the column itself rolls: the names stand in it at their whole height and the area ends what rolls, by no rule of its own; the soft edge is then the column’s, by the same paint and the same measure', () => {
    const column = declared('.lean-shapes__names')
    expect([column['--lean-name'], column['--lean-names-floor'], column['overflow-y']]).toEqual(['calc(1.6 * var(--text-sm))', 'calc(3 * var(--lean-name))', undefined])
    expect(declared('.k-btn--sm', sheetAt('../../styles/kit.css'))['font-size']).toBe('var(--text-sm)')
    expect([[...text.matchAll(/--lean-name:/g)].length, [...text.matchAll(/--lean-names-floor:/g)].length, [...text.matchAll(/--lean-edge:/g)].length]).toEqual([1, 1, 1])
    expect([declared('.lean-shapes__group').height, declared('.lean-shapes__groups')['min-height']]).toEqual(['var(--lean-name)', 'var(--lean-names-floor)'])
    // Under the floor: two rules, and none that names the area.
    expect(selectors.filter((selector) => selector.includes('[data-area-rolls]'))).toEqual(['.lean-shapes__names[data-area-rolls]', '.lean-shapes__names[data-area-rolls] > .lean-shapes__groups'])
    expect([declared('.lean-shapes__names[data-area-rolls]'), declared('.lean-shapes__names[data-area-rolls] > .lean-shapes__groups')]).toEqual([{ 'overflow-y': 'auto' }, { flex: 'none', 'overflow-y': 'visible' }])
    // The wash of whichever box rolls: one set of declarations for both; in the column, which lays its rows as a flex column, the wash also keeps its height.
    for (const [edge, more] of [['[data-more-above]', {}], ['[data-more-below]', {}], ['[data-more-above]::before', { flex: 'none' }], ['[data-more-below]::after', { flex: 'none' }]] as const) {
      expect(Object.keys(declared(`.lean-shapes__groups${edge}`)).length, edge).toBeGreaterThan(0)
      expect(declared(`.lean-shapes__names${edge}`), edge).toEqual({ ...declared(`.lean-shapes__groups${edge}`), ...more })
    }
  })

  it('draws the dots of a row that opens a list of its own right after the row’s name and never cut: the mark takes back the gap that parts the name from what follows it, and leaves the count at the row’s right', () => {
    expect([declared('.lean-shapes__group-parts').gap, declared('.lean-shapes__opens')]).toEqual(['var(--sp-2)', { flex: 'none', margin: '0 auto 0 calc(-1 * var(--sp-2))' }])
    expect(selectors.filter((selector) => selector.includes('.lean-shapes__opens'))).toEqual(['.lean-shapes__opens'])
  })

  it('lays the line of shapes of one’s own right under the sentence of a list that finds no kind: the rows are then no taller than their sentence; at the largest text the line is its button alone, so that the sentence keeps its room in a low window', () => {
    expect([declared('.lean-shapes__rows:has(> .lean-shapes__none)'), declared('.lean-shapes__own')]).toEqual([{ flex: '0 1 auto' }, { flex: 'none', padding: 'var(--sp-2) var(--sp-2) 0' }])
    expect([declared(":root[data-text-size='150'] .lean-shapes__own > span"), declared('.lean-shapes__own > span')]).toEqual([{ display: 'none' }, {}])
  })

  it('keeps each line of the strip of the list of shapes on one line while a larger text is in force, cut where it has no room: the list is then narrower than its sentences, and a line more would be sliced at the strip’s foot; at the usual text the lines are as they were', () => {
    expect(declared(':root[data-text-size] .lean-shapes__strip > *')).toEqual({ flex: 'none', overflow: 'hidden', 'text-overflow': 'ellipsis', 'white-space': 'nowrap' })
    expect(declared('.lean-shapes__strip > *')).toEqual({})
  })

  it('keeps a saying on one line at the two largest sizes of the text: from the form in which it is held on its words are cut after one line there, since two lines of that text would reach past the line’s edge; at the other sizes they go onto a second line', () => {
    const shell = sheetAt('../../styles/shell.css')
    // The line's cell is the shell's strip less the strip's edge, and the drawing begins under that edge.
    const edge = parseFloat(declared('.app__strip', shell)['border-bottom'])
    const cell = parseFloat(declared('.app--factory', shell)['--strip-h']) - edge
    const lineHeight = Number(declared(".lean-place[data-form='held'] .lean-said__words")['line-height'])
    // Two lines stand in the middle of the cell: what they are taller by is out half above and half below.
    const oneLine = TEXT_STEPS.filter(({ sizes }) => (2 * lineHeight * sizes.md - cell) / 2 > edge).map(({ step }) => step as string)
    expect(oneLine).toEqual(TEXT_STEPS.slice(-2).map(({ step }) => step))
    for (const { step } of TEXT_STEPS) {
      for (const form of PLACE_FORMS.slice(PLACE_FORMS.indexOf('held'))) {
        expect(declared(`:root[data-text-size='${step}'] .lean-place[data-form='${form}'] .lean-said__words`), `${step} ${form}`).toEqual(oneLine.includes(step) ? { '-webkit-line-clamp': '1' } : {})
      }
    }
  })
})
