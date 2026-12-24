import { act, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach } from 'vitest'
import { blocksOfMarks } from '../../../model/explanationMarks'
import type { PicturesInHand } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import { blocksOfNote } from './noteDocStepsTexts'
import { pointOf } from './noteLooksPlaces'
import { NoteLooksSurface } from './NoteLooksSurface'
import { noSteps } from './noteLooksTyping'

/*
 * What the rows of the look of a note share in a DOM without layout (NoteLooksSurface.dom.test.tsx,
 * NoteLooksLinkRow.dom.test.tsx): the look drawn over a note that is held as the dialog holds it, and the events
 * of a browser sent to it. A file that asks this kit has the look made and taken away around each of its rows.
 */

let host: HTMLElement
let root: Root
/** What holds the note as the dialog does: the Markdown, written out beside the look so that a row reads it. */
// oxlint-disable-next-line react/only-export-components -- a kit of rows: no browser keeps this module while it is edited
function Note({ began, pictures }: { began: string; pictures?: PicturesInHand }) {
  const [text, setText] = useState(began)
  const blocks = useMemo(() => (pictures ? blocksOfMarks(text, pictures, AS_NOTE).blocks : blocksOfNote(text)), [text, pictures])
  const steps = useRef(noSteps())
  return (
    <>
      <NoteLooksSurface text={text} blocks={blocks} pictures={pictures} onType={setText} label="The note as it looks" steps={steps} />
      <output>{text}</output>
    </>
  )
}

/** The Markdown as the note holds it now. */
export const markdown = () => document.querySelector('output')!.textContent
export const surface = () => document.querySelector<HTMLElement>('[data-testid="note-looks"]')!
export const said = () => [...document.querySelectorAll('[role="status"]')].map((one) => one.textContent ?? '')
export const shows = (began: string, pictures?: PicturesInHand) => act(() => root.render(<Note began={began} pictures={pictures} />))
export const selection = () => window.getSelection()!

/** The caret of the page at a place of a line, or a range from there to a second place. */
export function select(line: number, offset: number, toLine = line, toOffset = offset): void {
  const [from, to] = [pointOf(surface(), { line, offset })!, pointOf(surface(), { line: toLine, offset: toOffset })!]
  act(() => selection().setBaseAndExtent(from[0], from[1], to[0], to[1]))
}

/** A word that a spell check is about to lay over the words of a line from one offset to another, as a browser says it: the range and the word are the event's. */
export function replaced(line: number, from: number, to: number, word: string): void {
  const [start, end] = [pointOf(surface(), { line, offset: from })!, pointOf(surface(), { line, offset: to })!]
  const named = { startContainer: start[0], startOffset: start[1], endContainer: end[0], endOffset: end[1] }
  const event = Object.assign(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertReplacementText' }), {
    dataTransfer: { getData: (kind: string) => (kind === 'text/plain' ? word : '') },
    getTargetRanges: () => [named],
  })
  act(() => void surface().dispatchEvent(event))
}

/** An event that carries what a clipboard or a drag holds: true where the look cancelled it. */
export function carried(type: 'paste' | 'drop' | 'dragover' | 'cut', held: Record<string, string>): boolean {
  const data = { getData: (kind: string) => held[kind] ?? '', setData: (kind: string, text: string) => void (held[kind] = text), dropEffect: 'none' }
  const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { clipboardData: data, dataTransfer: data, clientX: 0, clientY: 0 })
  act(() => void surface().dispatchEvent(event))
  return event.defaultPrevented
}

/** A letter that a browser is about to type where the caret of the page stands: true where the look cancelled it and took the step itself. */
export function letter(data: string): boolean {
  const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data })
  act(() => void surface().dispatchEvent(event))
  return event.defaultPrevented
}

/** The input method ends; the look reads the page once the browser has written what it composed. */
export async function composed(data = ''): Promise<void> {
  act(() => void surface().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data })))
  await act(() => new Promise<void>((done) => setTimeout(done, 0)))
}

export const key = (init: KeyboardEventInit) => act(() => void surface().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })))
export const button = (words: string) => [...document.querySelectorAll('button')].find((one) => one.textContent?.trim().startsWith(words))!
/** Every element of the look by its tag, so that one made of a stranger's text would be seen. */
export const tags = () => [...new Set([...surface().querySelectorAll('*')].map((el) => el.tagName))].sort()

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
