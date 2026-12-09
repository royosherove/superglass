import { act } from 'react'
import type { ReactElement } from 'react'
import type { Object3D } from 'three'
import { drei } from './ringLooks.testkit'
import { wordsComingSince } from './wordsComing'

/**
 * The stage's text as the real one waits: the first text of a font is held back until a test says that the
 * font's file is read. A file that uses it lays `gatedDrei` in the place of @react-three/drei and
 * `sayingPlaceHolders` over wordsComing.ts (a mock is its own file's to lay).
 */

/** What happened on the stage, in its order: a place-holder was put there, a text asked for its font. */
export const said: string[] = []

/** The fonts that texts asked for. Each is read when a test says so, as a font's file comes when it comes. */
const fonts = new Map<string, { read: boolean; coming: Promise<void>; come: () => void }>()

/** The font's file as the texts wait for it: asked once, read when a test says so. */
function fileOf(font: string): { read: boolean; coming: Promise<void>; come: () => void } {
  let file = fonts.get(font)
  if (!file) {
    let come = (): void => {}
    const coming = new Promise<void>((resolve) => {
      come = resolve
    })
    file = { read: false, coming, come }
    fonts.set(font, file)
  }
  return file
}

/** In the place of @react-three/drei: the stand-ins of ringLooks.testkit.tsx, with a text that is held back, as the real one is, until its font is read. */
export const gatedDrei = {
  ...drei,
  Text: ({ font, ...props }: Parameters<typeof drei.Text>[0] & { font: string }): ReactElement => {
    said.push(`asks for ${font}`)
    const file = fileOf(font)
    if (!file.read) throw file.coming
    return <drei.Text {...props} />
  },
}

/** The font's file has come and is read: every text that waited for it is told. */
export async function fontComes(font: string): Promise<void> {
  const file = fileOf(font)
  file.read = true
  await act(async () => file.come())
}

/** Over wordsComing.ts: the same marks, and every place-holder that is put on the stage is said. */
export function sayingPlaceHolders<Real extends typeof import('./wordsComing')>(real: Real): Real {
  return {
    ...real,
    wordsComingMark: (since: number) => {
      said.push('place-holder')
      return real.wordsComingMark(since)
    },
  }
}

/** How many place-holders stand on the stage, by the mark that a picture of the stage waits for. */
export function placeHolders(scene: Object3D): number {
  let count = 0
  scene.traverse((object) => {
    if (wordsComingSince(object) !== null) count++
  })
  return count
}
