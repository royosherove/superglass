import { useSyncExternalStore } from 'react'
import { useUI } from '../../store/uiStore'
import { shapeThemesVersion, subscribeShapeThemes } from '../registry'
import { officialArtFailure, officialArtVersion, subscribeOfficialArt } from './loader'

/**
 * The one file under src/art that knows React and the interface's store. Imported by its path by the components
 * that look a picture up (the stage's shape, the library's tile, the inspector's picture); src/art/index.ts does
 * not pass it on, because the exporters the server runs import that index.
 */

/** A person is told once that the pictures did not come; again only after they have come and failed anew. */
let told = false
subscribeOfficialArt(() => {
  const failure = officialArtFailure()
  if (failure === null) {
    told = false
    return
  }
  if (told) return
  told = true
  useUI.getState().toast(failure, 'error')
})

/** Told when official pictures arrive and when a shape theme comes, gains pictures or goes. */
function subscribePictures(listener: () => void): () => void {
  const stopOfficial = subscribeOfficialArt(listener)
  const stopThemes = subscribeShapeThemes(listener)
  return () => {
    stopOfficial()
    stopThemes()
  }
}

/** Two counts that only ever count up, added: another number whenever a picture may have changed. */
function picturesVersion(): number {
  return officialArtVersion() + shapeThemesVersion()
}

/**
 * Draws the component again when the pictures change under it: when official pictures arrive (a picture that
 * was asked for before its chunk had come was answered with its square alone, and the registry has the whole
 * picture now), and when a shape theme comes, gains pictures or goes while the app runs (a drawing in a set
 * that was added shows the set's own pictures at once; one whose set was taken out shows what stands in). Call
 * it before the picture is looked up; what it returns only ever counts up.
 */
export function useOfficialArt(): number {
  return useSyncExternalStore(subscribePictures, picturesVersion, picturesVersion)
}
