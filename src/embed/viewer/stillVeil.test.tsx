// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { useDiagramTransition } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { DiagramVeil, VEIL_NAME } from './stillVeil'
import { STAGE_PARTS } from './viewerParts'

/** A file of the repository as it is written. The page of these rows has an address reader of its own, so the path is made by the one of the runtime. */
const read = (file: string): string => readFileSync(fileURLToPath(`${import.meta.url}/../../../../${file}`), 'utf8')

describe('the veil of the still stage', () => {
  /** The background of a made-up drawing: no colour that the app offers. */
  const SLATE = '#1b2a3c'
  let root: Root
  let box: HTMLElement
  const veil = (): HTMLElement => box.querySelector<HTMLElement>(`[data-testid="${VEIL_NAME}"]`)!
  const word = (down: boolean): void => act(() => useDiagramTransition.setState({ veil: down }))

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const doc = createDocument('The kiln by the pond')
    doc.settings.background = SLATE
    useDoc.getState().setDocument(doc)
    box = document.body.appendChild(document.createElement('div'))
    root = createRoot(box)
    act(() => root.render(<DiagramVeil />))
  })
  afterEach(() => {
    word(false)
    act(() => root.unmount())
    box.remove()
  })

  it('is up while the move does not ask for it, and down while it does', () => {
    expect(veil().style.opacity).toBe('0')
    word(true)
    expect(veil().style.opacity).toBe('1')
    word(false)
    expect(veil().style.opacity).toBe('0')
  })

  it('is of the background colour of the drawing, down and up', () => {
    const slate = Object.assign(document.createElement('i').style, { background: SLATE }).background
    expect(veil().style.background).toBe(slate)
    word(true)
    expect(veil().style.background).toBe(slate)
  })

  it('lies over the stage, comes and goes over the 190 ms of the app’s veil, takes no pointer and is hidden from speech', () => {
    for (const down of [false, true]) {
      word(down)
      expect(veil().style).toMatchObject({ position: 'absolute', inset: '0px', pointerEvents: 'none' })
      expect(veil().style.transition).toMatch(/^opacity 190ms /)
      expect(veil().getAttribute('aria-hidden')).toBe('true')
      expect(veil().textContent).toBe('')
    }
  })

  it('comes and goes with the ease of the app’s veil, as the app says both', () => {
    const [, time, ease] = /\.app__veil \{[^}]*transition: opacity (\d+ms) var\((--[\w-]+)\)/.exec(read('src/styles/shell.css'))!
    const curve = new RegExp(`${ease}: ([^;]+);`).exec(read('src/styles/tokens.css'))![1]
    act(() => root.render(<DiagramVeil />))
    expect(veil().style.transition).toBe(`opacity ${time} ${curve}`)
  })
})

describe('the still stage and the group that the move scales', () => {
  /** The parts that a stage mounts in the one element of its scene, in their order, each with whether it stands inside the group. */
  function partsOf(file: string): Array<[string, 'inside' | 'outside']> {
    const text = read(file)
    const scene = text.slice(text.indexOf('const scene = useMemo('), text.indexOf('<Canvas frameloop='))
    const [from, to] = [scene.indexOf('<StageContent>'), scene.indexOf('</StageContent>')]
    return [...scene.matchAll(/(?<![\w.])<([A-Z]\w*)/g)].filter((tag) => tag[1] !== 'StageContent').map((tag) => [tag[1], tag.index > from && tag.index < to ? 'inside' : 'outside'])
  }
  const ofTheApp = partsOf('src/scene/SceneCanvas.tsx')
  const ofTheStillStage = partsOf('src/embed/viewer/StillStage.tsx')

  it('reads the scene of both stages', () => {
    expect(ofTheApp.length).toBeGreaterThan(25)
    expect(ofTheStillStage.length).toBeGreaterThan(10)
    expect(ofTheApp.filter(([, where]) => where === 'inside').length).toBeGreaterThan(15)
  })

  it('every part of the still stage stands inside or outside the group as on the stage of the app, in the order of the app', () => {
    const carried = new Set(ofTheStillStage.map(([part]) => part))
    expect(ofTheStillStage).toEqual(ofTheApp.filter(([part]) => carried.has(part)))
  })

  it('what the drawing is made of stands inside the group, and the small model outside', () => {
    const where = Object.fromEntries(ofTheStillStage)
    expect(['LayerSheets', 'Lanes', 'EdgesView', 'SankeyView', 'HomeLoopsView', 'CornerMarks', 'NodesView', 'StartEndFlags', 'DecisionMarks'].map((part) => where[part])).toEqual(Array(9).fill('inside'))
    expect(['BridgeSync', 'Stage', 'StageFrameReader', 'RoomPass', 'Miniature'].map((part) => where[part])).toEqual(Array(5).fill('outside'))
  })

  it('the table of the parts says the group and the veil in the viewer, and the marks of the ways inside not', () => {
    expect([STAGE_PARTS.StageContent, STAGE_PARTS.DiagramVeil, STAGE_PARTS.InsideLayer]).toEqual(['in the viewer', 'in the viewer', 'not in the viewer'])
  })

  it('the still stage mounts the veil over its picture, after the canvas, and the veil is the viewer’s own', () => {
    const text = read('src/embed/viewer/StillStage.tsx')
    expect(text.indexOf('<DiagramVeil />')).toBeGreaterThan(text.indexOf('</Canvas>'))
    expect(text).toContain("import { DiagramVeil } from './stillVeil'")
  })
})
