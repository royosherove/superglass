// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withSankey } from '../../model/sankey'
import { band, sankeyRecord } from '../../model/testing/sankeys'
import { useDoc } from '../../store/docStore'
import { labelFont } from '../fonts'
import { closeStage, mount, openStage, shape, state } from './ringStage.testkit'
import { wordsComingSince } from './wordsComing'

/** What happened on the stage, in its order: a place-holder was put there, a text asked for its font. */
const said = vi.hoisted(() => [] as string[])
/** The fonts that texts asked for. Each is read when a test says so, as a font's file comes when it comes. */
const fonts = vi.hoisted(() => new Map<string, { read: boolean; coming: Promise<void>; come: () => void }>())

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('@react-three/drei', async () => {
  const { drei } = await import('./ringLooks.testkit')
  /** The stage's text as the real one waits: the first text of a font is held back until the font is read. */
  function Text({ font, ...props }: Parameters<typeof drei.Text>[0] & { font: string }) {
    said.push(`asks for ${font}`)
    let asked = fonts.get(font)
    if (!asked) {
      let come = (): void => {}
      const coming = new Promise<void>((resolve) => {
        come = resolve
      })
      asked = { read: false, coming, come }
      fonts.set(font, asked)
    }
    if (!asked.read) throw asked.coming
    return <drei.Text {...props} />
  }
  return { ...drei, Text }
})
vi.mock('./wordsComing', async (original) => {
  const real = await original<typeof import('./wordsComing')>()
  return {
    ...real,
    wordsComingMark: (since: number) => {
      said.push('place-holder')
      return real.wordsComingMark(since)
    },
  }
})

const REGULAR = labelFont(false, false)
const BOLD = labelFont(true, false)

/** The words of a shape's name that are on the stage: none while they wait for their font. */
function nameOf(id: string): unknown[] {
  const words: unknown[] = []
  shape(id).traverse((object) => {
    if (object.name === 'text') words.push(object.userData.text)
  })
  return words
}

function placeHolders(): number {
  let count = 0
  state().scene.traverse((object) => {
    if (wordsComingSince(object) !== null) count++
  })
  return count
}

/** The font's file has come and is read: every text that waited for it is told. */
async function fontComes(font: string): Promise<void> {
  const asked = fonts.get(font)!
  asked.read = true
  await act(async () => asked.come())
}

describe("a shape's name and its font", () => {
  beforeEach(async () => {
    said.length = 0
    await openStage()
  })
  afterEach(closeStage)

  it('stands as a place-holder first where no text has read its font, asks for the font in a pass of its own, and shows its words when the font is read', async () => {
    mount(['person'], false)
    expect(said[0]).toBe('place-holder')
    expect(said).toContain(`asks for ${REGULAR}`)
    expect(nameOf('person')).toEqual([])
    expect(placeHolders()).toBe(1)

    await fontComes(REGULAR)
    expect(nameOf('person')).toEqual(['Reviewer'])
    expect(placeHolders()).toBe(0)
  })

  it('draws no name of its own for a bar of a Sankey, whose words lie beside it, and draws the name of every other shape', async () => {
    mount(['box', 'cylinder', 'diamond'], false)
    await fontComes(BOLD)
    expect(nameOf('box')).toEqual(['Queue'])
    const one = band('sk1', ['box', 'cylinder', 5])
    act(() => useDoc.setState((s) => ({ doc: withSankey({ ...s.doc, edges: { ...s.doc.edges, [one.id]: one } }, sankeyRecord()) })))
    expect(nameOf('box')).toEqual([])
    expect(nameOf('cylinder')).toEqual([])
    expect(nameOf('diamond')).toHaveLength(1)
  })

  it('shows its words at once, with no place-holder, in a font that a text on the stage has read', async () => {
    mount(['box'], false)
    await fontComes(BOLD)
    expect(nameOf('box')).toEqual(['Queue'])
    said.length = 0

    mount(['box', 'cylinder'], false)
    expect(said).not.toContain('place-holder')
    expect(nameOf('cylinder')).toEqual(['Store'])
  })
})
