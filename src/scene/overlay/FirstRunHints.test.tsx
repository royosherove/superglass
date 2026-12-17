// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { setSingleKeysEnabled } from '../../commands/registry'
import { TYPE_ADDS_A_SHAPE } from '../../factory/words/leanLines'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import { layRewording } from '../../ui/chrome/leanPlace'
import { asWhereNoFolderCame, folderHasCome, toolLineFailed } from '../../ui/chrome/leanStands'
import { startSimpleWords } from '../../ui/lean/simpleWords'
import { FirstRunHints } from './FirstRunHints'

/*
 * The words on an empty plain diagram. In the classic UI, while the simple UI's (UI-v2's) folder is on its way
 * and where its tool line failed: six lines, the first with the shapes on the left. Where the simple UI's tool
 * line and foot stand, which say the rest a hand lower: the title, the keyboard's way by what a typed letter
 * does, and the pointer's way. On the real stores, with the simple UI's table of rewordings as its folder lays it. Where the
 * words stand and when they go is ./SceneOverlay.test.tsx's.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const HINT = '[data-testid="first-run-hints"]'
const title = () => host.querySelector(`${HINT} .so-hints__title`)?.textContent
/** Every line under the title. */
const lines = () => [...host.querySelectorAll(`${HINT} li`)].map((line) => line.textContent)
/** The first line of the list, and the two keys that it prints. */
const first = () => host.querySelector(`${HINT} li`)
const keys = () => [...(first()?.querySelectorAll(':scope > kbd') ?? [])].map((key) => key.textContent)
/** The line of the two keys, around the keys as the page prints them; and the same with its last clause. */
const twoKeys = (): string => `Press ${keys()[0]}, then ${keys()[1]}, to add a box and type its name`
const CLASSIC = 'or drag a shape in from the left'
/** The pointer's way, which the simple UI keeps under the keyboard's. */
const BY_POINTER = 'Double-click anywhere to add a box and start typing'
const classicLine = (): string => `${twoKeys()}, ${CLASSIC}`
/** The six lines of the classic UI on a flat drawing, each key as the page prints it. */
const SIX = [
  /^Press \S+, then \S+, to add a box and type its name, or drag a shape in from the left$/,
  /^Double-click anywhere to add a box and start typing$/,
  /^Drag from a dot on a shape to connect it to another$/,
  /^Drop an SVG picture here to make a shape of it$/,
  /^Press \S+ to walk around it in 3D$/,
  /^Press \S+ to find every command$/,
]
function saysTheSixLines(where: string): void {
  expect(lines(), where).toHaveLength(SIX.length)
  for (const [n, line] of lines().entries()) expect(line, `${where}: line ${n + 1}`).toMatch(SIX[n])
}

beforeEach(() => {
  useDoc.getState().setDocument(createDocument('Untitled diagram'))
  useUI.setState({ appMode: 'basic', showUI: true, viewMode: '2d', tool: 'select', placing: null })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<FirstRunHints />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  layRewording(null)
  startShell(null)
  asWhereNoFolderCame()
})

describe('the first line on an empty plain diagram', () => {
  it('names two keys and, last, the shapes on the left, in the classic UI; and the same while the simple UI’s folder is on its way (a guard)', () => {
    expect(keys()).toHaveLength(2)
    expect(first()?.textContent).toBe(classicLine())
    act(() => startShell('lean'))
    expect(first()?.textContent).toBe(classicLine())
  })
})

describe('under the title where the simple UI’s tool line and foot stand', () => {
  beforeAll(() => registerAllCommands())
  beforeEach(() => {
    startSimpleWords()
    act(() => {
      startShell('lean')
      folderHasCome()
    })
  })
  afterEach(() => {
    resetTypedLetters()
    setSingleKeysEnabled(true)
  })

  it('stand two lines: that typing adds a shape, with no key and no clause after it, where a typed letter starts the name of a shape, and the pointer’s way; flat and in 3D', () => {
    expect([title(), lines(), keys()]).toEqual(['This diagram is empty', [TYPE_ADDS_A_SHAPE, BY_POINTER], []])
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(lines()).toEqual([TYPE_ADDS_A_SHAPE, BY_POINTER])
  })

  it('stand two lines: the two keys, with no clause after them, once typed letters run shortcuts, and the pointer’s way; and typing again, with no reload, when they start a name', () => {
    act(() => chooseTypedLetters('shortcuts'))
    expect(keys()).toHaveLength(2)
    expect(lines()).toEqual([twoKeys(), BY_POINTER])
    act(() => chooseTypedLetters('shape'))
    expect(lines()).toEqual([TYPE_ADDS_A_SHAPE, BY_POINTER])
  })

  it('stands the pointer’s way alone under the title while single-key shortcuts are off: a letter does nothing there and no dead key is taught; and typing again when they are on', () => {
    act(() => setSingleKeysEnabled(false))
    expect([title(), lines()]).toEqual(['This diagram is empty', [BY_POINTER]])
    act(() => chooseTypedLetters('shortcuts'))
    expect(lines()).toEqual([BY_POINTER])
    act(() => chooseTypedLetters('shape'))
    act(() => setSingleKeysEnabled(true))
    expect(lines()).toEqual([TYPE_ADDS_A_SHAPE, BY_POINTER])
  })

  it('stand the six lines of the classic UI, to the letter, where the tool line failed, and in the classic UI', () => {
    act(() => toolLineFailed())
    saysTheSixLines('the tool line failed')
    act(() => startShell('full'))
    saysTheSixLines('the classic UI')
    expect(first()?.textContent).toBe(classicLine())
  })
})
