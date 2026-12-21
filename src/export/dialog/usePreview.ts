import { useEffect, useRef, useState } from 'react'
import { officialArtSettled } from '../../art'
import { hearingWhatAPreviewLeavesOut } from '../../art/drawn'
import { useOfficialArt } from '../../art/official/useOfficialArt'
import { withoutCut } from '../../scene/layerDive'
import { useDoc } from '../../store/docStore'
import { captureImage } from '../image'
import { shownShapes } from '../index'
import type { SvgOptions } from '../svg'
import type { PreviewPlan } from './settings'

/** Longest side of the preview picture in pixels: twice what the dialog shows, so it is sharp on any screen. */
const PREVIEW_SIDE = 840
/** Settle time before a new preview is drawn, so dragging a slider does not draw one per step. */
const DELAY = 140

export interface PreviewState {
  /** Object URL of the latest picture; null until the first one is ready. */
  url: string | null
  /** A newer picture is on its way. */
  busy: boolean
  /** The latest attempt did not produce a picture. */
  failed: boolean
  /** What the picture on show leaves out of the drawing's pictures, in the preview's own words; '' where it holds them all. */
  leftOut: string
}

const NOTHING: PreviewState = { url: null, busy: false, failed: false, leftOut: '' }

async function draw(
  source: PreviewPlan['source'],
  aspect: number,
  background: string,
  framing: PreviewPlan['framing'],
  run: boolean,
  legend: boolean,
  pdf: boolean,
  bands: SvgOptions['bands'],
  pictures: SvgOptions['pictures'],
  leave: AbortSignal,
): Promise<{ blob: Blob; leftOut: string }> {
  if (source === 'view') {
    const wide = aspect >= 1
    const width = Math.round(wide ? PREVIEW_SIDE : PREVIEW_SIDE * aspect)
    const height = Math.round(wide ? PREVIEW_SIDE / aspect : PREVIEW_SIDE)
    return { blob: (await captureImage({ width, height, background, framing, run, legend })).blob, leftOut: '' }
  }
  const { drawnPictures, loadSvgFonts, renderSvg } = await import('../svg')
  // A picture in an <img> cannot see the page's fonts, so the preview carries its own copy.
  await loadSvgFonts()
  const page = background === 'transparent' ? null : background === 'document' ? undefined : background
  const doc = withoutCut(useDoc.getState().doc)
  // A picture of the app that comes later is waited for, as the file waits: where it cannot be had the preview is drawn without it.
  await officialArtSettled(doc)
  // The browser draws the text on this page: its SVG pictures are asked of the room first, and the text holds the room's
  // pixels at the size of each picture's place. What was left out is heard meanwhile and said with the picture, of the
  // preview alone: the file that is made of the same drawing may hold what its preview leaves out.
  // The table and the flat drawing tell this preview's own hearer of each picture that they leave out: a file that is made meanwhile does not hear it.
  const { made, leftOut } = await hearingWhatAPreviewLeavesOut(async (hear) => {
    const drawn = renderSvg(doc, { background: page, embedFont: true, drawnPictures: await drawnPictures([doc], hear, leave), tell: hear, bands, pictures, ...shownShapes() })
    // The flat text holds every photo, and a PDF does not: which ones the file will leave out is asked of the PDF's own gathering, and said with this preview.
    if (pdf) await (await import('../pdf')).tellWhatAPdfLeavesOut(doc, shownShapes(), hear, leave)
    return drawn
  })
  return { blob: new Blob([made.svg], { type: 'image/svg+xml;charset=utf-8' }), leftOut }
}

/** The latest picture and what it is a picture of. */
interface Drawn {
  url: string | null
  /** The request this result answers (source, aspect, background, framing, the run, the legend, whether the file is a PDF, how the file draws the bands of a Sankey), so a newer request shows as "busy". */
  request: string | null
  failed: boolean
  /** What the picture under `url` leaves out: it stands with that picture, and goes when a picture comes that holds every one. */
  leftOut: string
}

/**
 * A small, live picture of what the chosen format will contain. Redrawn (after a short pause) whenever
 * something that changes the picture changes; the previous picture stays up in the meantime.
 */
export function usePreview(plan: PreviewPlan | null, paused: boolean): PreviewState {
  const [drawn, setDrawn] = useState<Drawn>({ url: null, request: null, failed: false, leftOut: '' })
  /** The object URL on show, so it can be released when it is replaced and when the dialog closes. */
  const shown = useRef<string | null>(null)
  /** Lets the asks of the room go when the dialog closes. A newer preview does not: what a room draws meanwhile is remembered for it. */
  const leaving = useRef<AbortController | null>(null)
  const source = plan?.source ?? null
  const aspect = plan?.aspect ?? 0
  const background = plan?.background ?? ''
  const framing = plan?.framing ?? 'view'
  // The flat drawing shows nothing of a run either way.
  const run = plan?.run !== false || source !== 'view'
  // A movie's film has no legend, and neither has the picture of it.
  const legend = plan?.legend !== false
  const pdf = plan?.pdf === true
  // Slides hold each band of a Sankey in one colour, and so does the picture of them.
  const bands = plan?.slides === true ? 'one-colour' : undefined
  // A PDF and slides hold a fill of a picture that runs from one colour to the next in one colour, and so does the picture of them.
  const pictureRuns = pdf || plan?.slides === true ? 'one-colour' : undefined
  const request = source ? `${source}|${aspect.toFixed(4)}|${background}|${framing}|${run ? 'run' : 'bare'}|${legend ? 'legend' : 'plain'}|${pdf ? 'pdf' : 'other'}|${bands ?? 'blended'}` : null
  const pictures = useOfficialArt() // an official picture that comes after its square: the preview is drawn again with it

  useEffect(() => {
    if (!source || !request || paused) return
    let stale = false
    const timer = setTimeout(() => {
      draw(source, aspect, background, framing, run, legend, pdf, bands, pictureRuns, (leaving.current ??= new AbortController()).signal).then(
        ({ blob, leftOut }) => {
          if (stale) return
          if (shown.current) URL.revokeObjectURL(shown.current)
          shown.current = URL.createObjectURL(blob)
          setDrawn({ url: shown.current, request, failed: false, leftOut })
        },
        () => {
          // The picture before stays on show, and with it what that picture leaves out.
          if (!stale) setDrawn((was) => ({ ...was, request, failed: true }))
        },
      )
    }, DELAY)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [source, aspect, background, framing, run, legend, pdf, bands, pictureRuns, request, paused, pictures])

  useEffect(
    () => () => {
      leaving.current?.abort()
      leaving.current = null
      if (shown.current) URL.revokeObjectURL(shown.current)
      shown.current = null
    },
    [],
  )

  if (!request) return NOTHING
  const current = drawn.request === request
  return { url: drawn.url, busy: !current && !paused, failed: current && drawn.failed, leftOut: drawn.leftOut }
}
