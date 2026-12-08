// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SHAPE } from '../../factory/words/leanLines'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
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
