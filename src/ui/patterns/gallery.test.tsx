// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readAnswers, usualAnswers } from '../../patterns/answers'
import { makeFrom, whatChanged } from '../../patterns/make'
import { readReference } from '../../patterns/reference'
import { PATTERNS } from '../../patterns/registry'
import type { Made, Reference, Refused } from '../../patterns/types'
import { NOTHING_TO_FIX } from '../../patterns/words'
import { createDocument } from '../../model/defaults'
import { START, tabsOf } from '../../samples/browser/catalog'
import { cardOf, ELEVEN_KINDS } from '../../samples/browser/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ExamplesDialog } from '../ExamplesDialog'
import { openPatterns } from './commands'
import { GalleryTabs } from './GalleryTabs'
import { KEPT_KEY } from './kept'
import { MAKE_BUTTON } from './make'
import { REFERENCES_KEY } from './references'
import { NONE_YET, useGallery } from './store'
import { keepReferences, NOT_OFFERED, OF_ANSWERS, ofDrawing, usualMade } from './testkit'
import { REST_MS } from './useSaid'
import { CHANGE_FIGURES, KEYS, NO_REFERENCE, PATTERNS_DESCRIPTION, questionCount, SIGNERS_WORDS, signedSays, USUAL_ANSWERS } from './words'

/**
 * The tab "Patterns" in the Examples dialog, wired to the real stores and to the model's own maker, in a DOM
 * without layout. What needs a real browser (the picture, the widths, the keys from the dialog's opening) is
 * seen in the running app.
 */

const pattern = PATTERNS[0]
const usual = usualAnswers(pattern)

let host: HTMLDivElement
let root: Root
const original = { rects: HTMLElement.prototype.getClientRects, scroll: HTMLElement.prototype.scrollIntoView }

const all = <T extends Element = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)]
const one = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const texts = (selector: string) => all(selector).map((el) => el.textContent)
const cards = () => all<HTMLButtonElement>('[data-pattern-card]')
const cardNamed = (name: string) => cards().find((card) => card.querySelector('.ex-card__name')?.textContent === name)!
const makeButton = () => one<HTMLButtonElement>(`[${MAKE_BUTTON}]`)
const lines = () => texts('.pt-lines > p')
const click = (el: HTMLElement) => act(() => el.click())
const rest = () => act(async () => new Promise<void>((done) => setTimeout(done, REST_MS + 40)))
const answer = (more: Record<string, number | string>) => act(() => useGallery.getState().answer({ ...useGallery.getState().asked!.given, ...more }))

function press(key: string, held: { ctrlKey?: boolean } = {}): void {
  act(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...held }))
  })
}

/** The dialog with Patterns in front, and the first pattern's questions open. */
function openQuestions(): void {
  act(() => openPatterns())
  click(cardNamed(pattern.name))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  HTMLElement.prototype.scrollIntoView = () => {}
  // A DOM without layout gives nothing a box: every control is one the Tab key reaches, as in a window.
  HTMLElement.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList
  useDoc.getState().setDocument(createDocument('My diagram'))
  useUI.setState({ dialog: null, toasts: [], appMode: 'factory', factoryView: 'simulate' })
  useGallery.setState({ tab: START, asked: null, references: NONE_YET })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ExamplesDialog />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  HTMLElement.prototype.getClientRects = original.rects
  HTMLElement.prototype.scrollIntoView = original.scroll
  window.localStorage.removeItem(KEPT_KEY)
  window.localStorage.removeItem(REFERENCES_KEY)
})

describe('the tabs of the Examples dialog', () => {
  it('open on “Start here”, with Patterns the last tab and the keyboard on the first example’s card as before', () => {
    act(() => useUI.getState().openDialog('examples'))
    const tabs = all('[role="tab"]').map((tab) => [tab.textContent, tab.getAttribute('aria-selected')])
    expect([tabs[0], tabs.at(-1)]).toEqual([
      ['Start here', 'true'],
      ['Patterns', 'false'],
    ])
    expect(document.activeElement).toBe(one('.ex-card[data-example]'))
    expect(cards()).toEqual([])
  })

  it('keep the tab that was chosen for the session', () => {
    act(() => useUI.getState().openDialog('examples'))
    click(all('[role="tab"]').at(-1)!)
    act(() => useUI.getState().openDialog(null))
    act(() => useUI.getState().openDialog('examples'))
    expect(one('[role="tab"][aria-selected="true"]').textContent).toBe('Patterns')
  })

  it('are one strip, whatever the kinds of example: eleven made-up kinds give thirteen tabs, “Start here” first and Patterns last', () => {
    const examples = tabsOf(
      ELEVEN_KINDS,
      ELEVEN_KINDS.map((kind) => cardOf(`of-${kind.id}`, kind.id)),
    )
    act(() => root.render(<GalleryTabs examples={examples} />))
    expect(all('[role="tablist"]')).toHaveLength(1)
    expect(texts('[role="tablist"] > [role="tab"]')).toEqual(['Start here', ...ELEVEN_KINDS.map((kind) => kind.name), 'Patterns'])
  })

  it('say the tab’s own sentence under the title while Patterns is in front', () => {
    act(() => openPatterns())
    expect(one('[role="dialog"]').textContent).toContain(PATTERNS_DESCRIPTION)
  })
})

describe('the cards of Patterns', () => {
  it('are one for each pattern: its name, its sentence and how many questions it asks, the first with the keyboard', () => {
    act(() => openPatterns())
    expect(cards().map((card) => texts(`[data-pattern-card="${card.getAttribute('data-pattern-card')}"] .ex-card__text > span`))).toEqual(
      PATTERNS.map((each) => [each.name, each.about, questionCount(each.questions.length)]),
    )
    expect(document.activeElement).toBe(cards()[0])
  })

  it('say in one sentence that there is no reference factory yet', () => {
    act(() => openPatterns())
    expect(texts('.pt-none')).toEqual([NO_REFERENCE])
    expect(all('.pt-chips')).toEqual([])
    expect(one('.ex-keys').textContent).toContain(KEYS.tabs)
    expect(one('.ex-keys').textContent).not.toContain(KEYS.chipsThenTabs)
  })
})

describe('the questions of a pattern', () => {
  it('are a row for each question in the pattern’s order, with the keyboard in the first', () => {
    openQuestions()
    expect(all('[data-question]').map((row) => [row.getAttribute('data-question'), row.querySelector('.k-field__label')?.textContent])).toEqual(
      pattern.questions.map((question) => [question.id, question.ask]),
    )
    expect(document.activeElement?.closest('[data-question]')?.getAttribute('data-question')).toBe(pattern.questions[0].id)
  })

  it('keep a digit typed in a number’s field: the search of the examples has no field while Patterns is in front, and takes no key there', () => {
    openQuestions()
    const number = document.activeElement as HTMLInputElement
    expect(number.tagName).toBe('INPUT')
    let left = true
    act(() => {
      left = number.dispatchEvent(new KeyboardEvent('keydown', { key: '5', bubbles: true, cancelable: true }))
    })
    expect(left).toBe(true)
    expect(document.activeElement).toBe(number)
    expect(document.querySelector('.ex-search')).toBeNull()
  })

  it('open at their head, wherever the cards were scrolled to', () => {
    act(() => openPatterns())
    const body = one('.k-dialog__body')
    body.scrollTop = 146
    expect(body.scrollTop).toBe(146)
    click(cardNamed(pattern.name))
    expect(body.scrollTop).toBe(0)
  })

  it('show what the maker says of the usual answers: what is to fix, the verdict, and the figures it stands on', () => {
    openQuestions()
    const made = usualMade()
    expect(made.toFix).toEqual([])
    expect(lines()).toEqual([NOTHING_TO_FIX, made.verdict])
    expect(texts('.pt-stands')).toEqual([`${made.standsOn} ${CHANGE_FIGURES}`])
  })

  it('dim the picture and its lines while a new answer rests, then say what that answer changed', async () => {
    openQuestions()
    click(all('[data-question="release"] [role="radio"]')[1])
    expect(all('.pt-behind').length).toBe(2)
    expect(lines()).toHaveLength(2)
    await rest()
    expect(all('.pt-behind')).toEqual([])
    const after = makeFrom({ pattern: pattern.id, answers: { ...usual, release: 'pipeline' } }) as Made
    expect(lines()[2]).toBe(whatChanged(usualMade(), after))
  })

  it('say the reader’s sentence under the row of an answer that is not offered, and grey the button', async () => {
    openQuestions()
    answer({ work: 0 })
    await rest()
    const said = (readAnswers(pattern, { work: 0 }) as Refused).refused
    expect(texts('[data-question="work"] .pt-refused')).toEqual([said])
    expect(makeButton().getAttribute('aria-disabled')).toBe('true')
    click(makeButton())
    expect([useDoc.getState().doc.name, useUI.getState().dialog]).toEqual(['My diagram', 'examples'])
  })

  it('open with the last answers that were given, and put the usual ones back by “Usual answers”', () => {
    openQuestions()
    answer({ work: 60 })
    press('Escape')
    click(cardNamed(pattern.name))
    expect(useGallery.getState().asked?.given).toEqual({ ...usual, work: 60 })
    click(all<HTMLButtonElement>('.pt-ask__head button').find((button) => button.textContent === USUAL_ANSWERS)!)
    expect(useGallery.getState().asked?.given).toEqual(usual)
  })

  it('go back to the cards by Esc with the keyboard on the card they came from, and close by the next Esc', () => {
    openQuestions()
    press('Escape')
    expect([useGallery.getState().asked, useUI.getState().dialog]).toEqual([null, 'examples'])
    expect(document.activeElement).toBe(cardNamed(pattern.name))
    press('Escape')
    expect(useUI.getState().dialog).toBeNull()
  })
})

describe('“Make the drawing”', () => {
  it('opens what the maker makes of the answers in the rows, in Build, and says the maker’s sentence', () => {
    openQuestions()
    answer({ work: 60, review: 'person' })
    click(makeButton())
    const made = makeFrom({ pattern: pattern.id, answers: { ...usual, work: 60, review: 'person' } }) as Made
    const { doc } = useDoc.getState()
    expect([doc.name, Object.keys(doc.nodes), Object.keys(doc.edges)]).toEqual([made.doc.name, Object.keys(made.doc.nodes), Object.keys(made.doc.edges)])
    expect([useUI.getState().dialog, useUI.getState().factoryView]).toEqual([null, 'build'])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([made.says])
  })

  it('is not pressed by Enter in a number’s field, and is by Mod+Enter there', () => {
    openQuestions()
    expect(document.activeElement?.tagName).toBe('INPUT')
    press('Enter')
    expect(useUI.getState().dialog).toBe('examples')
    press('Enter', { ctrlKey: true })
    expect([useUI.getState().dialog, useDoc.getState().doc.name]).toEqual([null, pattern.name])
  })

  it('says in the foot that Enter on a choice makes the drawing, and not under a reference that is a drawing', () => {
    openQuestions()
    expect(one('.pt-foot').textContent).toContain(KEYS.onChoice)
    keepReferences([ofDrawing()])
    press('Escape')
    click(cardNamed(ofDrawing().name))
    expect(one('.pt-foot').textContent).not.toContain(KEYS.onChoice)
  })

  it('is pressed by Enter on a choice of a question', () => {
    openQuestions()
    act(() => all('[data-question="release"] [role="radio"]')[0].focus())
    press('Enter')
    expect(useDoc.getState().doc.name).toBe(pattern.name)
  })
})

describe('the reference factories this browser keeps', () => {
  beforeEach(() => {
    keepReferences([OF_ANSWERS, ofDrawing(), NOT_OFFERED])
    act(() => openPatterns())
  })

  it('are a card each under their industry, with their size and who signed them', () => {
    expect(texts('.ex-section__title')).toEqual(['Patterns', 'Industry A', 'Industry B'])
    expect(texts(`[data-pattern-card="${cardNamed(OF_ANSWERS.name).getAttribute('data-pattern-card')}"] .ex-card__meta`)).toEqual(['Size S', signedSays.browser('Test Signer')])
    expect(cards()).toHaveLength(PATTERNS.length + 2)
  })

  it('say in the foot that the chips stand on the way back to the tabs', () => {
    expect(one('.ex-keys').textContent).toContain(KEYS.chipsThenTabs)
  })

  it('give the two rows of chips exactly their industries and their sizes', () => {
    expect(all('.pt-chips').map((row) => [row.getAttribute('aria-label'), ...[...row.querySelectorAll('button')].map((chip) => chip.textContent)])).toEqual([
      ['Industry', 'Industry A', 'Industry B'],
      ['Size', 'Size S', 'Size L'],
    ])
  })

  it('are narrowed by a pressed chip, and all back when it is pressed again', () => {
    const chip = () => all<HTMLButtonElement>('.pt-chips button').find((button) => button.textContent === 'Industry B')!
    click(chip())
    expect([chip().getAttribute('aria-pressed'), texts('.ex-section__title')]).toEqual(['true', ['Patterns', 'Industry B']])
    click(chip())
    expect(texts('.ex-section__title')).toEqual(['Patterns', 'Industry A', 'Industry B'])
  })

  it('say the reader’s sentence of one whose answer is not offered, and give it no card', () => {
    expect(texts('.pt-refused')).toHaveLength(1)
    expect(texts('.pt-refused')[0]).toContain('review is one of')
    expect(texts('.pt-refused')[0]).toContain(NOT_OFFERED.name)
    expect(cardNamed(NOT_OFFERED.name)).toBeUndefined()
  })

  it('make each row of chips one Tab stop, with the arrow keys moving inside it', () => {
    const chips = () => all<HTMLButtonElement>('.pt-chips button')
    expect(chips().map((chip) => chip.tabIndex)).toEqual([0, -1, 0, -1])
    act(() => chips()[0].focus())
    press('ArrowRight')
    expect([document.activeElement?.textContent, chips().map((chip) => chip.tabIndex)]).toEqual(['Industry B', [-1, 0, 0, -1]])
    press('ArrowRight')
    press('Home')
    expect(document.activeElement?.textContent).toBe('Industry A')
  })

  it('of answers: open the questions answered, the signer’s notes to the letter under the picture’s lines, the keyboard on the button', () => {
    click(cardNamed(OF_ANSWERS.name))
    expect(useGallery.getState().asked?.given).toEqual(OF_ANSWERS.answers)
    expect(all('[data-question]')).toHaveLength(pattern.questions.length)
    expect([texts('.pt-notes__title'), texts('.pt-notes__note')]).toEqual([[SIGNERS_WORDS], OF_ANSWERS.notes])
    expect(one('.pt-lines').nextElementSibling).toBe(one('.pt-notes'))
    expect(document.activeElement).toBe(makeButton())
  })

  it('of answers: are made by the second Enter, named as the reference, and said to be from it', () => {
    click(cardNamed(OF_ANSWERS.name))
    click(makeButton())
    expect(useDoc.getState().doc.name).toBe(OF_ANSWERS.name)
    const reference = readReference(JSON.stringify(OF_ANSWERS)) as Reference
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([(makeFrom({ reference }) as Made).says])
  })

  it('of a drawing: show the notes in the questions’ place and make that drawing', () => {
    const drawing = ofDrawing()
    click(cardNamed(drawing.name))
    expect([all('[data-question]'), texts('.pt-notes__note')]).toEqual([[], drawing.notes])
    expect(one('.pt-notes').parentElement).toBe(one('.pt-ask'))
    click(makeButton())
    const { doc } = useDoc.getState()
    expect([doc.name, Object.keys(doc.nodes)]).toEqual([drawing.name, Object.keys(usualMade().doc.nodes)])
  })
})
