// @vitest-environment jsdom
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectorTextSize } from '../../model/textSize'
import { useDoc } from '../../store/docStore'
import { EdgeLabel } from '../edges/EdgeLabel'
import { labelFont } from '../fonts'
import { NameTab } from '../stage/sheets/NameTab'
import { fontComes, placeHolders, said } from './fontGate.testkit'
import { PictureNote } from './NodePicture'
import { closeStage, openStage, show, state } from './ringStage.testkit'

/** Each row has font files of its own: what an earlier row read is not read here. */
const row = vi.hoisted(() => ({ count: 0 }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('@react-three/drei', async () => (await import('./fontGate.testkit')).gatedDrei)
vi.mock('./wordsComing', async (original) => (await import('./fontGate.testkit')).sayingPlaceHolders(await original<typeof import('./wordsComing')>()))
vi.mock('../fonts', async (original) => {
  const real = await original<typeof import('../fonts')>()
  return { ...real, labelFont: (...asked: Parameters<typeof real.labelFont>) => `${real.labelFont(...asked)}#${row.count}` }
})

interface StageText {
  what: string
  /** Whether its words are set in the bold font. */
  bold: boolean
  words: string
  /** One such text for the stage. */
  put: (key: string) => ReactElement
}

/** The texts of the stage that are no shape's name (a name's rows are in NodeLabel.test.tsx). */
const TEXTS: StageText[] = [
  {
    what: "a connector's text",
    bold: false,
    words: 'asks',
    put: (key) => (
      <EdgeLabel key={key} text="asks" at={{ x: 0, y: 0, z: 0 }} color="#111111" background="#ffffff" fontSize={connectorTextSize(undefined, {})} flat halfWidth={20} halfHeight={8} depthBias={0} fade={{ layers: { source: 'l', target: 'l' }, opacity: 1 }} tint={() => null} onMeasure={() => {}} />
    ),
  },
  {
    what: "the name on a layer's tab",
    bold: true,
    words: 'Agents',
    put: (key) => (
      <NameTab key={key} layerId={useDoc.getState().doc.layers[0].id} name="Agents" column={{ rect: { minX: 0, minZ: 0, maxX: 400, maxZ: 300 }, widest: 0, down: 0, tall: 0 }} fill="#222222" hoverFill="#333333" textColor="#ffffff" showing={{ current: 1 }} renderOrder={1} onWidth={() => {}} />
    ),
  },
  {
    what: 'the words on a picture that stands in for a file',
    bold: false,
    words: 'File not here',
    put: (key) => <PictureNote key={key} text="File not here" fontSize={12} opacity={1} width={120} depth={90} y={10} />,
  },
]

/** The words that are on the stage: none of a text that still waits for its font. */
function wordsOnStage(): unknown[] {
  const words: unknown[] = []
  state().scene.traverse((object) => {
    if (object.name === 'text') words.push(object.userData.text)
  })
  return words
}

describe.each(TEXTS)('$what and its font', ({ bold, words, put }) => {
  beforeEach(async () => {
    row.count++
    said.length = 0
    await openStage()
  })
  afterEach(closeStage)

  it('stands as a place-holder where no text has read its font, asks for the font at once, and shows its words when the font is read', async () => {
    const font = labelFont(bold, false)
    show(put('first'))
    expect(said[0]).toBe(`asks for ${font}`)
    expect(wordsOnStage()).toEqual([])
    expect(placeHolders(state().scene)).toBe(1)

    await fontComes(font)
    expect(wordsOnStage()).toEqual([words])
    expect(placeHolders(state().scene)).toBe(0)
  })

  it('shows its words at once, with no place-holder, in a font that a text on the stage has read', async () => {
    show(put('first'))
    await fontComes(labelFont(bold, false))
    said.length = 0

    show(
      <>
        {put('first')}
        {put('second')}
      </>,
    )
    expect(said).not.toContain('place-holder')
    expect(wordsOnStage()).toEqual([words, words])
  })
})
