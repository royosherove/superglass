// @vitest-environment jsdom
import { act, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useSelectedNodes } from '../../store/selectors'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { Inspector } from '../../ui/Inspector'
import { ShapeTools } from '../../ui/inspector/toolbar/ShapeTools'
import { Toolbar } from '../../ui/kit'
import { inkFor } from '../../model/colors'
import { paintedArtwork } from '../painted'
import { artworkFor, hasOfficialArt } from '../registry'

/**
 * What the panel and the selection's toolbar offer for a shape that is drawn with an official picture: a fill
 * in the panel (the icon is in AWS's colours until a person chooses their own), no rotation (AWS's icons are
 * not turned); and whose picture it is.
 */

const ARTWORK_FILL = "Colour of the artwork's body"

/** AWS Bedrock (AWS's icon), Slack (a picture of the Icon tiles) and a plain box, in Icon tiles. */
function sample(): ArchDocument {
  const doc = createDocument('Official controls')
  doc.settings.shapeTheme = 'tiles'
  const layerId = doc.layers[0].id
  doc.nodes.aws = createNode({ id: 'aws', layerId, concept: 'bedrock', theme: 'tiles' })
  doc.nodes.core = createNode({ id: 'core', layerId, concept: 'aws-bedrock-agentcore', kind: 'art', x: 200 })
  doc.nodes.core = { ...doc.nodes.core, art: 'tiles/aws-bedrock-agentcore', size: { width: 100, depth: 100, height: 20 } }
  doc.nodes.slack = createNode({ id: 'slack', layerId, concept: 'slack', theme: 'tiles', x: 400 })
  doc.nodes.box = createNode({ id: 'box', layerId, kind: 'box', x: 600, label: 'Box' })
  return doc
}

function Bar() {
  const nodes = useSelectedNodes()
  const ids = useMemo(() => nodes.map((n) => n.id), [nodes])
  if (nodes.length === 0) return null
  return (
    <Toolbar aria-label="Selection">
      <ShapeTools nodes={nodes} ids={ids} away="top" />
    </Toolbar>
  )
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const select = (nodeIds: ID[]) => act(() => useUI.getState().select({ nodeIds }))
// The fill's button is named after what it colours and the colour it shows ("Fill: Red, #FF6B63").
const fillOf = (within: ParentNode) => within.querySelector(`[aria-label^="${ARTWORK_FILL}"], [aria-label^="Fill"]`)
const panel = () => host.querySelector<HTMLElement>('[data-testid="inspector"]')!
const bar = () => host.querySelector<HTMLElement>('[aria-label="Selection"]')!
const rotation = () => panel().querySelector<HTMLInputElement>('input[aria-label="Rotation"]')
const source = () => panel().querySelector('.insp-artwork__source')?.textContent

/** Types into a controlled input the way a browser would: through the native setter, then an input event. */
function type(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    input.focus()
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  act(() => input.blur())
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView ??= () => {}
  useDoc.getState().setDocument(sample())
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [], edgeIds: [] }, activeLayerId: useDoc.getState().doc.layers[0].id, editing: null, diagramTransition: null })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <>
        <Inspector />
        <Bar />
      </>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopSync()
})

describe('a shape drawn with AWS\'s own icon', () => {
  it('is offered a fill in the panel and on the toolbar, and no rotation; the panel says whose picture it is', () => {
    const doc = useDoc.getState().doc
    expect(hasOfficialArt(doc.nodes.aws)).toBe(true)
    expect(hasOfficialArt(doc.nodes.core)).toBe(true)
    select(['aws'])
    expect(source()).toBe("AWS's own icon")
    expect(fillOf(panel())).not.toBeNull()
    expect(fillOf(bar())).not.toBeNull()
    expect(rotation()).toBeNull()
    // Two of them: the same.
    select(['aws', 'core'])
    expect(fillOf(panel())).not.toBeNull()
    expect(fillOf(bar())).not.toBeNull()
    expect(rotation()).toBeNull()
  })

  it('a fill chosen in the panel is seen: the square takes it and the sign its automatic colour, in one Undo step', () => {
    select(['aws'])
    const before = useDoc.getState().doc
    expect(paintedArtwork(before.nodes.aws)).toBe(artworkFor(before.nodes.aws))
    act(() => (fillOf(panel()) as HTMLElement).click())
    act(() => document.querySelector<HTMLElement>('[role="radio"][aria-label="Blue"]')?.click())
    const { aws } = useDoc.getState().doc.nodes
    expect(aws.style).toEqual({ ...before.nodes.aws.style, fill: aws.style.fill, markColor: 'auto' })
    expect(aws.style.fill).not.toBe(before.nodes.aws.style.fill)
    expect(paintedArtwork(aws)?.elements.map((e) => e.fill)).toEqual([aws.style.fill, ...artworkFor(aws)!.elements.slice(1).map(() => inkFor(aws.style.fill))])
    act(() => useDoc.getState().undo())
    expect(useDoc.getState().doc.nodes).toEqual(before.nodes)
  })

  it('leaves a shape of the catalogue what it had: its fill, its rotation, and the name of its theme', () => {
    select(['slack'])
    expect(source()).toBe('From the Icon tiles theme')
    expect(fillOf(panel())).not.toBeNull()
    expect(fillOf(bar())).not.toBeNull()
    expect(rotation()).not.toBeNull()
    select(['box'])
    expect(fillOf(panel())).not.toBeNull()
    expect(fillOf(bar())).not.toBeNull()
    expect(rotation()).not.toBeNull()
  })

  it('in a mixed selection the Rotation field turns the others only', () => {
    select(['aws', 'box'])
    expect(fillOf(panel())).not.toBeNull()
    const field = rotation()!
    expect(field).not.toBeNull()
    type(field, '45')
    const doc = useDoc.getState().doc
    expect(doc.nodes.box.rotation).toBe(45)
    expect(doc.nodes.aws.rotation).toBe(0)
  })
})
