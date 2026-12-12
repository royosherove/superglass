import { useEffect, useState } from 'react'
import { loadMap } from '../../definition/map'
import type { DefinitionMap } from '../../definition/map'

/** The map once it has come, and the asking for it: kept for the page, so it is asked for once and a part that is drawn again has it at once. */
let came: DefinitionMap | undefined
let asked: Promise<void> | undefined

/** Asks for the map, once for the page; after a failure the next drawing asks again. */
function ask(): Promise<void> {
  asked ??= loadMap().then(
    (map) => {
      came = map
    },
    () => {
      asked = undefined
    },
  )
  return asked
}

/** The map for a part that is drawn: asked for when the part is first drawn, nothing until it has come. */
export function useMap(): DefinitionMap | undefined {
  const [map, setMap] = useState(came)
  useEffect(() => {
    if (came) return
    let drawn = true
    void ask().then(() => {
      if (drawn) setMap(came)
    })
    return () => {
      drawn = false
    }
  }, [])
  return map
}

/** The map for a command that is run: asked for through the same asking, nothing where it does not come. */
export function mapForNow(): Promise<DefinitionMap | undefined> {
  return ask().then(() => came)
}

/** For a test that starts the page anew: the map has not come and was not asked for. */
export function forgetMap(): void {
  came = undefined
  asked = undefined
}
