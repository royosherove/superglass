import { idToCopy } from '../src/api/fields'
import { asksSwitch, didSomething, REPORT_WAIT_MS, SEEN_HOLDS_MS } from '../src/api/view'
import type { ViewState } from '../src/api/view'

/**
 * What a view command is told back (docs/api.md, "The view"): a request that
 * asks for a report is given a number, every page that takes it up answers that number when its list is done,
 * held back or dropped, and the server answers the request with the word of a page that did what was asked,
 * where one did.
 */

/** A page's last word for a numbered request: what it shows now, and what became of each action. */
export interface PageAnswer {
  view: ViewState
  did: string[]
}

export interface ViewAnswers {
  /** A number for a request that is about to be relayed. */
  number: () => number
  /**
   * The answer to that request from `pages` pages. One page: its word, at once. Several: at once the word of a
   * page a person is looking at that did what was asked; else, once every page has answered or `REPORT_WAIT_MS`
   * have passed, the first word that did something, then the first of a page that presents, then the first of a
   * page a person is looking at, then the last that came. Null when no page answered in that time.
   */
  answer: (request: number, pages: number) => Promise<PageAnswer | null>
  /** A page has said its last word for a request. One for a request nobody waits for is dropped. */
  heard: (request: number, answer: PageAnswer) => void
}

/** A list of actions did something when any of its words did. */
const didIt = (answer: PageAnswer): boolean => answer.did.some(didSomething)

/** A page that says nothing of who looks at it (a build before `seen`) counts as looked at. */
const lookedAt = (answer: PageAnswer): boolean => answer.view.seen !== false

/** The word that is given of those that came, in the order that `ViewAnswers.answer` says. */
function given(said: readonly PageAnswer[]): PageAnswer | null {
  return said.find(didIt) ?? said.find((one) => one.view.presenting) ?? said.find(lookedAt) ?? said.at(-1) ?? null
}

/** The numbered view requests of one server. `wait`: how long an answer is waited for, in milliseconds. */
export function createViewAnswers(wait: number = REPORT_WAIT_MS): ViewAnswers {
  let last = 0
  const waiting = new Map<number, { pages: number; said: PageAnswer[]; settle: (answer: PageAnswer | null) => void }>()
  return {
    number: () => ++last,
    answer: (request, pages) =>
      new Promise((resolve) => {
        if (pages === 0) return resolve(null)
        const timer = setTimeout(() => settle(given(waiting.get(request)?.said ?? [])), wait)
        const settle = (answer: PageAnswer | null): void => {
          clearTimeout(timer)
          waiting.delete(request)
          resolve(answer)
        }
        waiting.set(request, { pages, said: [], settle })
      }),
    heard: (request, answer) => {
      const asked = waiting.get(request)
      if (!asked) return
      asked.said.push(answer)
      if (asked.said.length >= asked.pages) asked.settle(given(asked.said))
      else if (lookedAt(answer) && didIt(answer)) asked.settle(answer)
    },
  }
}

/** The report a server keeps for a diagram: what a page said, when, and which page. */
export interface KeptReport {
  view: ViewState
  at: string
  by: string
}

/**
 * Whether the report that is kept stays when another page reports: one of a page nobody looks at does not take
 * the place of one of a page that is looked at, for `SEEN_HOLDS_MS`. A page always replaces its own report.
 */
export function keptReportStays(kept: KeptReport | undefined, view: ViewState, by: string, now: number): boolean {
  if (!kept || kept.by === by) return false
  return kept.view.seen === true && view.seen === false && now - Date.parse(kept.at) < SEEN_HOLDS_MS
}

/** How the answer to a numbered request ends when more than one page has the diagram open. */
export function pagesSaid(pages: number): string {
  return pages > 1 ? ` ${pages} pages have it open and each obeys; this is the one that answered.` : ''
}

/**
 * What a list that holds a breakpoint action is refused with where the server holds the view of no page that is
 * there: a breakpoint is kept by one page, and an agent acts on the breakpoints that it read.
 */
export const NO_PAGE_FOR_BREAKPOINT = 'No page has said what it shows of this diagram, or that page has closed. A breakpoint is kept by one page: read the view first, then send the action again.'

/** What a list that opens another diagram of the workspace is refused with there: the diagram opens among the tabs of one page. */
export const NO_PAGE_FOR_DRAWING = 'No page has said what it shows of this diagram, or that page has closed. Another diagram is opened on one page: read the view first, then send the action again.'

/** Why a list that opens another diagram goes to one page, for `onePageSaid`. */
export const OPENS_ON_ONE_PAGE = 'another diagram is opened on one page'

/** What a list that asks a tab for the diagram inside a shape is refused with there: the tab stands on the strip of one page. */
export const NO_PAGE_FOR_TAB = 'No page has said what it shows of this diagram, or that page has closed. A tab is given on one page: read the view first, then send the action again.'

/** Why a list that asks a tab for the diagram inside a shape goes to one page, for `onePageSaid`. */
export const TAB_ON_ONE_PAGE = 'a tab is given on one page'

/** What a list that opens a window of the app is refused with there: a window stands on the page of one person. */
export const NO_PAGE_FOR_WINDOW = 'No page has said what it shows of this diagram, or that page has closed. A window of the app is opened on one page: read the view first, then send the action again.'

/** Why a list that opens a window of the app goes to one page, for `onePageSaid`. */
export const WINDOW_ON_ONE_PAGE = 'a window of the app is opened on one page'

/** What a list that turns a switch of the page of the person is refused with there: the switch is turned on the page that said what it shows. */
export const NO_PAGE_FOR_SWITCH = 'No page has said what it shows of this diagram, or that page has closed. A switch of the page is turned on one page: read the view first, then send the action again.'

/** Why a list that turns a switch of the page goes to one page, for `onePageSaid`. */
export const SWITCH_ON_ONE_PAGE = 'a switch of the page is turned on one page'

/** What a list that goes to one page is refused with where that page is not there (`none`), and `why` it goes to one for `onePageSaid` (undefined: its own words for a breakpoint). */
export interface OnePageWords {
  none: string
  why: string | undefined
}

/**
 * The words of a list that goes to one page, by what sends it there: another diagram of the workspace where one
 * comes (`opensDrawing`), else a window of the app where the list ends with one, else a switch of the page where
 * the list is one, else a breakpoint where the list holds one, else the tab asked for a diagram inside a shape.
 */
export function onePageWords(opensDrawing: boolean, actions: ReadonlyArray<{ type: string }>): OnePageWords {
  if (opensDrawing) return { none: NO_PAGE_FOR_DRAWING, why: OPENS_ON_ONE_PAGE }
  if (actions.at(-1)?.type === 'open') return { none: NO_PAGE_FOR_WINDOW, why: WINDOW_ON_ONE_PAGE }
  if (actions.some(asksSwitch)) return { none: NO_PAGE_FOR_SWITCH, why: SWITCH_ON_ONE_PAGE }
  if (actions.some((action) => action.type === 'breakpoint')) return { none: NO_PAGE_FOR_BREAKPOINT, why: undefined }
  return { none: NO_PAGE_FOR_TAB, why: TAB_ON_ONE_PAGE }
}

/** How a page that went to the diagram it was asked for is said, before what its person sees there. */
export function nowShowsSaid(id: string): string {
  return `The page now shows the diagram ${idToCopy(id)}. `
}

/** How the answer to a numbered request ends where its list went to one page of several, and `why` it did: a list that holds a breakpoint action, one that opens another diagram, or one that asks a tab. */
export function onePageSaid(pages: number, why = 'a breakpoint is kept by each page'): string {
  return pages > 1 ? ` ${pages} pages have it open; ${why}, so this list went to this one alone.` : ''
}

/** The last line of what `GET …/ui` says of a diagram that more than one page has open: whose view the text is. Nothing for one page or none. */
export function keptOfSaid(pages: number): string {
  return pages > 1 ? `\n${pages} pages have it open and each obeys a view command; this is the one that answered last.` : ''
}

/** What is said in the place of a page's word when none came in time. */
export const NO_PAGE_SAID = `No page said what it did within ${REPORT_WAIT_MS / 1000} s: it may be behind another window, or still at work.`
