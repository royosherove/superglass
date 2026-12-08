import { clipFile } from './clips'
import type { ClipTheme } from './clips'

/**
 * The one record of the clips that are in the build: each file of ./clips with its address. A clip is a file of
 * its own, never a part of a chunk, and it is fetched when its task is shown: the first download holds no clip
 * and no address of one, because this file is read by the card's clip (src/ui/tutorials/Clip.tsx) and by tests
 * alone.
 */
const files = import.meta.glob<string>('./clips/*/*.webm', { query: '?url&no-inline', import: 'default', eager: true })

/** Where a task's clip is fetched from; null where the build has no file of that name. */
export function clipAddress(tutorialId: string, taskId: string, digest: string, theme: ClipTheme): string | null {
  return files[`./clips/${clipFile(tutorialId, taskId, theme, digest)}`] ?? null
}

/** Whether a tutorial has been filmed: it has clips, whether or not they are still the ones its tasks name. */
export function hasClips(tutorialId: string): boolean {
  return Object.keys(files).some((path) => path.startsWith(`./clips/${tutorialId}/`))
}
