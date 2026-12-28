import { useEffect, useMemo, useState } from 'react'
import { subDiagramsOf } from '../../model/diagrams'
import type { ID, SubDiagram } from '../../model/types'
import { useDoc } from '../../store/docStore'

type Maker = typeof import('./picture').diagramPicture

let loading: Promise<Maker> | null = null

/**
 * The maker of the small pictures, with the exporter it draws by: loaded when somebody first asks, never at the
 * page's start. Whoever knows that a picture will be wanted soon asks ahead (the card that says what a shape is,
 * when the pointer enters a shape with a diagram inside), so that it is there when the picture is.
 */
export function loadPictureMaker(): Promise<Maker> {
  loading ??= import('./picture').then(
    (module) => module.diagramPicture,
    (error: unknown) => {
      // Asked again by the next one who wants a picture.
      loading = null
      throw error
    },
  )
  return loading
}

/** The text of an SVG as an address a picture of the page can show: nothing in it runs and nothing is loaded. */
const asAddress = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

/**
 * The small picture of a diagram inside the document, as the address of an `<img>`; null until it is there, and
 * for a diagram the document lacks or that cannot be drawn. It is made when its reader comes and made again only
 * when what it shows is another object: that diagram's shapes, connectors, layers or own background, or the drawing's settings.
 * Nothing is kept once the reader has gone: no picture outlives a change of the shape theme, of the canvas
 * colour or of an icon somebody added, and none is held for a diagram nobody looks at.
 */
export function usePicture(diagramId: ID): string | null {
  const [maker, setMaker] = useState<Maker | null>(null)
  useEffect(() => {
    let wanted = true
    loadPictureMaker().then(
      (made) => wanted && setMaker(() => made),
      // Without the exporter the reader keeps its empty plate.
      () => {},
    )
    return () => {
      wanted = false
    }
  }, [])
  const diagram = useDoc((s) => subDiagramsOf(s.doc)[diagramId]) as SubDiagram | undefined
  const settings = useDoc((s) => s.doc.settings)
  return useMemo(() => {
    if (!maker) return null
    try {
      const svg = maker(useDoc.getState().doc, diagramId)
      return svg === null ? null : asAddress(svg)
    } catch (error) {
      // A diagram that cannot be drawn takes nothing else down: its reader keeps the empty plate.
      console.error(`Could not draw the small picture of the diagram "${diagramId}"`, error)
      return null
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the document is read inside: these are what the picture changes with (a new name of the diagram alone draws no new picture)
  }, [maker, diagramId, diagram?.nodes, diagram?.edges, diagram?.layers, diagram?.background, settings])
}
