import { useEffect, useState, useSyncExternalStore } from 'react'
import type { ComponentType } from 'react'
import { filmHasModels, giveUpFilmModels, onFilmModel } from './filmModelLaid'

/**
 * The place on the stage of the small 3D model that a recording shows. What draws it is loaded with the first
 * recording that has one, and is on the stage only while such a recording is drawn. Where it does not load the
 * recording is drawn without the model.
 */
export function FilmModelDoor() {
  const shows = useSyncExternalStore(onFilmModel, filmHasModels)
  const [Drawn, setDrawn] = useState<ComponentType | null>(null)
  useEffect(() => {
    if (!shows || Drawn) return
    let asks = true
    import('./FilmMiniature').then(
      ({ FilmMiniature }) => {
        if (asks) setDrawn(() => FilmMiniature)
      },
      () => {
        if (asks) giveUpFilmModels()
      },
    )
    return () => {
      asks = false
    }
  }, [shows, Drawn])
  return shows && Drawn ? <Drawn /> : null
}
