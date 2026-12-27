import { Workflow } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { backgroundOf } from '../../model/backgroundOf'
import { inkFor } from '../../model/colors'
import type { ArchDocument } from '../../model/types'
import { thumbnailMarkup } from '../../samples/browser/thumbnail'
import type { SvgRenderer } from '../../samples/browser/thumbnail'
import { cx } from '../kit'

let renderer: Promise<SvgRenderer | null> | null = null

/** The SVG exporter, loaded when a picture is first wanted. Never rejects: without it a picture's place says so, and the next picture asks again. */
function loadRenderer(): Promise<SvgRenderer | null> {
  renderer ??= import('../../export/svg')
    .then(({ renderSvg }): SvgRenderer => renderSvg)
    .catch((error: unknown) => {
      console.error('The patterns have no pictures: the SVG exporter could not be loaded', error)
      renderer = null
      return null
    })
  return renderer
}

/** The exporter once it is loaded; undefined while it is on its way, null when it could not be. */
function useRenderer(): SvgRenderer | null | undefined {
  const [render, setRender] = useState<SvgRenderer | null | undefined>(undefined)
  useEffect(() => {
    let mounted = true
    void loadRenderer().then((loaded) => {
      if (mounted) setRender(() => loaded)
    })
    return () => {
      mounted = false
    }
  }, [])
  return render
}

export interface PictureProps {
  /** The drawing to picture; undefined while there is none to show. */
  doc: ArchDocument | undefined
  className: string
  /** The picture is of other answers than the rows hold: it is dimmed. */
  behind?: boolean
  /** Said in the picture's place when the drawing cannot be drawn; without it the place shows its sign alone (a card). */
  whenNone?: string
}

/**
 * The flat picture of a drawing on the drawing's own paper, whatever the theme of the app: the one the examples'
 * cards show (`thumbnailMarkup`), drawn again whenever the drawing is another.
 */
export function Picture({ doc, className, behind = false, whenNone }: PictureProps) {
  const render = useRenderer()
  const scope = `pt${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const markup = useMemo(() => (doc && render ? thumbnailMarkup(doc, render, scope) : null), [doc, render, scope])
  const paper = doc ? backgroundOf(doc) : undefined
  const style = paper ? ({ '--ex-thumb-bg': paper, '--ex-thumb-ink': inkFor(paper) } as CSSProperties) : undefined
  if (markup) {
    // The markup comes from the app's own SVG exporter drawing what the app's own maker made (thumbnail.ts).
    return <span className={cx(className, behind && 'pt-behind')} style={style} aria-hidden="true" dangerouslySetInnerHTML={{ __html: markup }} />
  }
  // No exporter, or a drawing it cannot draw: not the moment before the exporter has come.
  const says = doc && render !== undefined ? whenNone : undefined
  return (
    <span className={cx(className, behind && 'pt-behind')} style={style} aria-hidden={says ? undefined : 'true'}>
      <span className="ex-card__blank" aria-hidden="true">
        <Workflow />
      </span>
      {says && <span className="pt-picture__none">{says}</span>}
    </span>
  )
}
