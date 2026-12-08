import type { Object3D } from 'three'

/**
 * The scene's text renderer holds a text back until its font's file has come and been read: until then the words
 * are not in the scene at all. An empty object stands in their place meanwhile (WordsToCome.tsx), so that
 * whatever takes a picture of the stage can tell that words are still on their way (src/export/capture.ts).
 */

const KEY = 'wordsComing'

/** `userData` of the object that stands where such words will be: the moment it was put there, by `performance.now()`. */
export function wordsComingMark(since: number): Record<string, number> {
  return { [KEY]: since }
}

/** Since when an object stands where words are still to come, or null for any other object. */
export function wordsComingSince(object: Pick<Object3D, 'userData'>): number | null {
  const since: unknown = object.userData[KEY]
  return typeof since === 'number' ? since : null
}
