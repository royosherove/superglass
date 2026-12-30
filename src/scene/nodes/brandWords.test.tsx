// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { brandTypeOf } from '../../look/brandType'
import { fileMade, fontSaid, inFont } from '../../look/testing/fontsMadeUp'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { brandFace } from '../brandFaces'
import { labelFont } from '../fonts'
import { fontComes, said } from './fontGate.testkit'
import { closeStage, mount, openStage, shape } from './ringStage.testkit'

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('@react-three/drei', async () => ({ ...(await import('./fontGate.testkit')).gatedDrei }))

/** At nine tenths of its size for a letter this name takes two lines on the box of the stage. */
const NAME = 'Bread oven kettle'
const IN_LINES = 'Bread oven\nkettle'

const asked: string[] = []
let comes: () => Response

const wordsOf = (id: string): unknown[] => {
  const words: unknown[] = []
  shape(id).traverse((object) => {
    if (object.name === 'text') words.push(object.userData.text)
  })
  return words
}
const fontsAsked = (): string[] => [...new Set(said.filter((one) => one.startsWith('asks for ')).map((one) => one.slice(9)))]
/** The drawing on the stage, with this name on its box, in a font whose letters are this wide. Each row has a width of its own: a page asks for a font once. */
const wear = (label: string, width: number): void => {
  const { doc } = useDoc.getState()
  const box = doc.nodes['box']
  useDoc.getState().setDocument(inFont({ ...doc, nodes: { ...doc.nodes, box: { ...box, label } } }, { ...fontSaid(width), cuts: { regular: { hash: hashOf(width), widths: [[32, Array<number>(95).fill(width)]] } } }))
}
const hashOf = (width: number): string => width.toString(16).padEnd(64, '0')
/** The font has come, or it is known that it cannot: what React shows as a font comes waits by the clock. */
const faceSettles = () => act(() => brandFace(brandTypeOf(useDoc.getState().doc.settings)!))
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)))

describe("a shape's name in the font of the brand", () => {
  let made = 0
  beforeEach(async () => {
    said.length = 0
    asked.length = 0
    comes = () => new Response(fileMade(), { headers: { 'content-type': 'font/ttf' } })
    vi.stubGlobal('fetch', async (url: string) => (asked.push(url), comes()))
    vi.stubGlobal('FontFace', class { load = async () => this })
    Object.defineProperty(document, 'fonts', { configurable: true, value: { add: () => {}, load: async () => [], check: () => true, addEventListener: () => {}, removeEventListener: () => {} } })
    URL.createObjectURL = () => `blob:kettle-${++made}`
    await openStage()
    useUI.setState({ toasts: [] })
  })
  afterEach(() => {
    closeStage()
    vi.unstubAllGlobals()
  })

  it('asks for no font but the usual one, and for no route, where the drawing has no brand with a font', async () => {
    mount(['box'], false)
    await fontComes(labelFont(true, false))
    await settle()
    expect(wordsOf('box')).toEqual(['Queue'])
    expect(fontsAsked()).toEqual([labelFont(true, false)])
    expect(asked).toEqual([])
  })

  it('is drawn with the file that the page was handed, its lines broken where the kept widths break them', async () => {
    wear(NAME, 900)
    await faceSettles()
    mount(['box'], false)
    await settle()
    expect(asked).toEqual([`/api/fonts/${hashOf(900)}`])
    await fontComes(`blob:kettle-${made}`)
    await settle()
    expect(wordsOf('box')).toEqual([IN_LINES])
    expect(fontsAsked()).toEqual([`blob:kettle-${made}`])
  })

  it('has the same lines in the usual font where the file is not here, and the page says so once', async () => {
    comes = () => new Response('{}', { status: 404 })
    wear(NAME, 901)
    await faceSettles()
    mount(['box', 'cylinder'], false)
    await settle()
    await fontComes(labelFont(true, false))
    await settle()
    expect(wordsOf('box')).toEqual([IN_LINES])
    expect(fontsAsked()).toEqual([labelFont(true, false)])
    expect(useUI.getState().toasts).toHaveLength(1)
  })

  it('keeps the monospace font where the shape says that, and asks for nothing', async () => {
    wear(NAME, 902)
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, box: { ...s.doc.nodes['box'], style: { ...s.doc.nodes['box'].style, font: 'mono' } } } } })))
    mount(['box'], false)
    await settle()
    expect(fontsAsked()).toEqual([labelFont(true, false, 'mono')])
    expect(asked).toEqual([])
  })
})
