// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HelpCard } from './HelpCard'
import { helpWords } from './words'

/** The card's lines as they are drawn: their order, and which of them a screen reader is kept from. */

let host: HTMLDivElement
let root: Root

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

const AGENTS = { name: 'Agents', count: 11 }
const lines = () => [...host.querySelectorAll<HTMLElement>('[data-tool-help] [data-help-line]')]
const order = () => lines().map((line) => line.dataset.helpLine)
const heard = () => lines().filter((line) => line.closest('[aria-hidden="true"]') === null).map((line) => line.dataset.helpLine)

describe('the card of a button that adds a shape', () => {
  it('says what the shape is first, then how it is added, its group and the way by keys', () => {
    act(() => root.render(<HelpCard words={helpWords({ concept: 'ephemeral-agent', kind: 'art' }, AGENTS)} />))

    expect(order()).toEqual(['name', 'is', 'with', 'add', 'more', 'keys'])
    expect(lines().map((line) => line.textContent)).toEqual([
      'Ephemeral agent',
      'Spins up for one task, then goes away.',
      'Usually goes with: Memory, Sandbox, Trigger, Model, Tools.',
      'Click it, then click where it goes, or drag it onto the stage.',
      'One of 11 in Agents. Hold or right-click for all.',
      'With the keyboard on the button: Enter picks the shape up, the Right arrow opens the group.',
    ])
  })

  it('has no line and no room for what a shape goes with where the table has nothing', () => {
    act(() => root.render(<HelpCard words={helpWords({ concept: 'agent-loop', kind: 'art' }, { name: 'Agent processes', count: 13 })} />))

    expect(order()).toEqual(['name', 'is', 'add', 'more', 'keys'])
  })

  it('draws the shape\'s key as a key cap at the end of the name\'s line, and none where it has no key', () => {
    act(() => root.render(<HelpCard words={helpWords({ kind: 'roundedBox' }, { name: 'Basic shapes', count: 15 })} shortcut="R" />))

    expect(order()).toEqual(['name', 'key', 'is', 'add', 'more', 'keys'])
    const cap = host.querySelector('[data-help-line="key"]')!
    expect(cap.querySelector('.k-kbd')?.textContent).toBe('R')
    expect(cap.parentElement).toBe(host.querySelector('[data-help-line="name"]')!.parentElement)
  })

  it('says the sentence of a pack after its group and before the way by keys, and lets a screen reader hear it', () => {
    const ofPack = { ...AGENTS, about: 'What the pack says of itself.' }
    act(() => root.render(<HelpCard words={helpWords({ concept: 'ephemeral-agent', kind: 'art' }, ofPack)} />))

    expect(order()).toEqual(['name', 'is', 'with', 'add', 'more', 'pack', 'keys'])
    expect(host.querySelector('[data-help-line="pack"]')?.textContent).toBe('What the pack says of itself.')
    expect(heard()).toEqual(['is', 'with', 'pack'])
  })

  it('lets a screen reader hear the sentence and what the shape goes with, and nothing the button\'s name said', () => {
    act(() => root.render(<HelpCard words={helpWords({ concept: 'ephemeral-agent', kind: 'art' }, AGENTS)} shortcut="R" />))

    expect(heard()).toEqual(['is', 'with'])
  })
})
