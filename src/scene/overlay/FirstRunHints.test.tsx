// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { setSingleKeysEnabled } from '../../commands/registry'
import { SHAPE, TYPE_ADDS_A_SHAPE } from '../../factory/words/leanLines'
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
 * The words on an empty plain diagram, in the classic UI and where the simple UI's (UI-v2's) tool line stands:
 * the last clause of the first line names the shapes on the left, or the tool line's first button. On the real
 * stores, with the simple UI's table of rewordings as its folder lays it. Where the words stand and when they
 * go is ./SceneOverlay.test.tsx's.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
/** The first line of the list, and the two keys that it prints. */
const first = () => host.querySelector('[data-testid="first-run-hints"] li')
const keys = () => [...(first()?.querySelectorAll(':scope > kbd') ?? [])].map((key) => key.textContent)
/** The line with its last clause `clause`, around the keys as the page prints them. */
const lineWith = (clause: string): string => `Press ${keys()[0]}, then ${keys()[1]}, to add a box and type its name, ${clause}`
const CLASSIC = 'or drag a shape in from the left'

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
    expect(first()?.textContent).toBe(lineWith(CLASSIC))
    act(() => startShell('lean'))
    expect(first()?.textContent).toBe(lineWith(CLASSIC))
  })

  it('names “Shape…” under the drawing in the place of the shapes on the left where the simple UI’s tool line stands; where the tool line failed, and back in the classic UI, it is the classic clause again', () => {
    startSimpleWords()
    act(() => {
      startShell('lean')
      folderHasCome()
    })
    expect(first()?.textContent).toBe(lineWith(`or pick a shape from “${SHAPE}” under the drawing`))
    act(() => toolLineFailed())
    expect(first()?.textContent).toBe(lineWith(CLASSIC))
    act(() => startShell('full'))
    expect(first()?.textContent).toBe(lineWith(CLASSIC))
  })
})

describe('the first line where the simple UI teaches typing', () => {
  const BY_TOOL_LINE = `or pick a shape from “${SHAPE}” under the drawing`
  const TYPED = `${TYPE_ADDS_A_SHAPE}, ${BY_TOOL_LINE}`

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

  it('says that typing adds a shape, and prints no key, where a typed letter starts the name of a shape and the tool line stands', () => {
    expect(first()?.textContent).toBe(TYPED)
    expect(keys()).toHaveLength(0)
  })

  it('teaches the two keys again, with no reload, once typed letters run shortcuts, and typing again when they start a name', () => {
    act(() => chooseTypedLetters('shortcuts'))
    expect(keys()).toHaveLength(2)
    expect(first()?.textContent).toBe(lineWith(BY_TOOL_LINE))
    act(() => chooseTypedLetters('shape'))
    expect(first()?.textContent).toBe(TYPED)
  })

  it('says what it said while single-key shortcuts are off, and typing again when they are on', () => {
    act(() => setSingleKeysEnabled(false))
    expect(first()?.textContent).toBe(lineWith(BY_TOOL_LINE))
    act(() => setSingleKeysEnabled(true))
    expect(first()?.textContent).toBe(TYPED)
  })

  it('says the classic line where the tool line failed, and in the classic UI', () => {
    act(() => toolLineFailed())
    expect(first()?.textContent).toBe(lineWith(CLASSIC))
    act(() => startShell('full'))
    expect(keys()).toHaveLength(2)
    expect(first()?.textContent).toBe(lineWith(CLASSIC))
  })
})
