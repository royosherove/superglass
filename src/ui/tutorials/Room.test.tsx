// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { tutorial as firstSteps } from '../../tutorials/lessons/firstSteps'
import { registerEveryCommand } from '../../tutorials/lessons/shared/tableTesting'
import { wordsAsText } from '../../tutorials/words'
import { Room } from './Room'

/*
 * The room of a tutorial's longest task, in a DOM without layout: which words it lays out, and that nothing of it
 * is there for a person or for a script. That the card is one height by it is the sheet's
 * (./oneHeight.css.test.ts) and is measured in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const rooms = () => [...host.children] as HTMLElement[]
const flat = (text: string | null | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim()

beforeEach(() => {
  registerEveryCommand()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Room tutorial={firstSteps} />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the room of a tutorial’s longest task', () => {
  it('lays out one block for each task, and none for the tutorial’s last words: the card is as tall as its longest task and no taller', () => {
    expect(rooms().map((room) => room.className)).toEqual(firstSteps.tasks.map(() => 'tutorial-card__room'))
    expect(host.textContent).not.toContain(wordsAsText(firstSteps.end!))
  })

  it('holds in each block what the card shows while that task is in hand: the line of the task before, then its own sentence', () => {
    const shown = rooms().map((room) => [...room.querySelectorAll('p')].map((line) => flat(line.textContent)))
    const due = firstSteps.tasks.map(({ say }, at) => [...(at > 0 && firstSteps.tasks[at - 1].then ? [firstSteps.tasks[at - 1].then!] : []), say].map((words) => flat(wordsAsText(words))))

    expect(shown.map((lines) => lines.length)).toEqual(due.map((lines) => lines.length))
    // “Type a name for it, then press Enter.”: a key is drawn as its cap, the words round it are the sentence’s.
    expect(shown[3].at(-1)).toMatch(/^Type a name for it, then press /)
    expect(shown[1][0]).toBe(due[1][0])
  })

  it('is there for nobody: hidden from a screen reader, and inert for the pointer and the keyboard', () => {
    expect(rooms().map((room) => [room.getAttribute('aria-hidden'), room.inert || room.hasAttribute('inert')])).toEqual(rooms().map(() => ['true', true]))
    expect(host.querySelectorAll('button, a, input, [tabindex]')).toHaveLength(0)
  })

  it('wears no mark the card’s own words are found by, and no id', () => {
    const marked = [...host.querySelectorAll('*')].filter((el) => el.id !== '' || [...el.attributes].some((attribute) => attribute.name.startsWith('data-tutorial')))

    expect(marked).toEqual([])
  })
})
