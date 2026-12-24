// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { rules } from '../../styles/testing/sheet'
import { BuildCard } from '../../ui/factory/build/card/BuildCard'
import { registerFactoryView } from '../../ui/factory/slots'
import { StageCard } from '../../ui/factory/StageCard'
import { bridge } from '../bridge'
import { SceneOverlay } from '../SceneOverlay'
import { mountFakeStage } from './testing/fakeStage'
import { holdFrames } from './testing/frames'

/**
 * Whom the rule names that makes the Start card step aside for the hint of held files (what it says is held by
 * ./heldHintCard.css.test.ts): asked of a stage with the real overlay and the real card, in a DOM without layout,
 * by the selectors of the rule as the sheet writes them. Where the two are drawn is measured in the running app
 * (e2e/held-hint-card.spec.ts).
 */

vi.mock('../../persistence', () => ({ openFromFile: vi.fn(async () => {}) }))
vi.mock('../../commands/images', () => ({ addImageFromFile: vi.fn(async () => null) }))
// The tabs' keeper would bring the playback's listener with it.
vi.mock('../../ui/docTabs/openTabs', () => ({ inNewTab: (open: () => unknown) => open() }))
// So would the commands of the view, of which the list of layers hidden here needs two lengths alone.
vi.mock('../../commands/defs/view', () => ({ PAN_STEP: 0, ZOOM_STEP: 0 }))

/** The sheet of the overlay without its comments, by its path from the repository: a page of jsdom gives a module no address of a file to read from. */
const OVERLAY = readFileSync('src/scene/overlay/overlay.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
/** The selectors of the one rule that names both the hint of held files and the Start card. */
const HEAD = rules(OVERLAY).find(({ head }) => head.includes('.so-drop') && head.includes('.build-start'))?.head ?? ''

describe('whom that rule names on a stage', () => {
  /** What a browser hands a page of one file that is held: its type and no file. */
  const HELD = { types: ['Files'], items: [{ kind: 'file', type: 'application/json', getAsFile: () => null, webkitGetAsEntry: () => null }], files: [], dropEffect: 'none' }
  /** What it hands over where nothing of the held came with the drop. */
  const LET_GO = { types: ['Files'], items: [], files: [], dropEffect: 'none' }

  let stage: HTMLDivElement
  let root: Root
  let takeBack: () => void

  const hint = () => stage.querySelector('[data-testid="drop-hint"]')
  const frame = () => stage.querySelector('[data-testid="stage-card"]')!
  /** Whether the rule, by its selectors as the sheet writes them, names the frame of the open view's card. */
  const steppedAside = () => frame().matches(HEAD)

  /** Tells an element of a drag's event, as the browser does. */
  function tell(type: 'dragenter' | 'dragover' | 'dragleave' | 'drop', carried: object, target: Element = stage): void {
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: carried, clientX: 400, clientY: 300, altKey: false })
    act(() => void target.dispatchEvent(event))
  }

  /** A file comes over the stage and stays held. */
  function hold(): void {
    tell('dragenter', HELD)
    tell('dragover', HELD)
  }

  /** Each way a hold ends, by what the page is told. */
  const ENDS: [how: string, end: () => void][] = [
    ['the files leave the stage', () => tell('dragleave', HELD)],
    ['Escape is pressed', () => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))],
    ['the files are let go', () => tell('drop', LET_GO)],
  ]

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const doc = createDocument('Untitled diagram')
    useDoc.getState().setDocument(doc)
    useUI.setState({ activeLayerId: doc.layers[0].id, appMode: 'factory', factoryView: 'build', presenting: false, exporting: false, diagramTransition: null, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select', showUI: true })
    mountFakeStage()
    holdFrames()
    takeBack = registerFactoryView('build', { Card: BuildCard })
    stage = document.createElement('div')
    stage.className = 'app__stage'
    document.body.append(stage)
    root = createRoot(stage)
    // The two overlays of the stage, as the app lays them: the scene's first, the floating bars and the card second.
    act(() =>
      root.render(
        <>
          <div className="app__overlay">
            <SceneOverlay />
          </div>
          <div className="app__overlay">
            <StageCard />
          </div>
        </>,
      ),
    )
  })

  afterEach(() => {
    act(() => root.unmount())
    stage.remove()
    takeBack()
    bridge.store = null
    vi.unstubAllGlobals()
  })

  it('the frame of the Start card while a file is held over an empty drawing, and not before', () => {
    expect(frame().querySelector('[data-testid="build-start"]')).not.toBeNull()
    expect(steppedAside()).toBe(false)
    hold()
    expect(hint()).not.toBeNull()
    expect(steppedAside()).toBe(true)
  })

  it.each(ENDS)('no longer once %s', (_how, end) => {
    hold()
    expect(steppedAside()).toBe(true)
    end()
    expect(hint()).toBeNull()
    expect(steppedAside()).toBe(false)
  })

  it('not the empty frame of a drawing that holds a shape', () => {
    act(() =>
      useDoc.getState().apply((draft) => {
        draft.nodes.first = createNode({ id: 'first', layerId: draft.layers[0].id, x: 0, z: 0, label: 'Agent' })
      }),
    )
    hold()
    expect(hint()).not.toBeNull()
    expect(steppedAside()).toBe(false)
  })

  it('not the card of another view', () => {
    takeBack()
    act(() => void (takeBack = registerFactoryView('build', { Card: () => <p>Three things to fix</p> })))
    hold()
    expect(frame().textContent).toBe('Three things to fix')
    expect(steppedAside()).toBe(false)
  })

  it('not while files are held over the Agent tab alone, whose frame wears the class of the hint beside the stage', () => {
    const tab = document.createElement('section')
    tab.innerHTML = '<div class="so-drop agent__drop"><span class="so-drop__note"></span></div>'
    document.body.append(tab)
    expect(steppedAside()).toBe(false)
    tab.remove()
  })
})
