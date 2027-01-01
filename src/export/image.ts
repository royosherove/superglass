import { stillPicture } from '../factory/stage'
import { workStill } from '../factory/workShown'
import type { ID } from '../model/types'
import { setLegendCorner } from '../scene/factory/stageText'
import { namesHigh } from '../scene/names'
import type { NameHigh } from '../scene/names'
import { useUI } from '../store/uiStore'
import { beginCapture, clampCaptureSize, framingAsked, maxTextureSize, sizeAlone, stageSize, whenDiagramIsSteady, withCaptureLock } from './capture'
import type { CaptureBackground, CaptureFraming, PixelSize } from './capture'
import { blobToDataUrl } from './download'
import type { LayerNameHigh } from './layerNamesSeen'

/** Still pictures of what the stage shows. */

export type ImageFormat = 'png' | 'jpeg' | 'webp'

export interface CaptureImageOptions {
  /** Pixels. With only one of width / height given, the other follows the stage's aspect ratio. */
  width?: number
  height?: number
  /** Used when neither width nor height is given: the picture is the stage's size times this (default 2). */
  scale?: number
  /** Default `'png'`. */
  format?: ImageFormat
  /** 0..1, for JPEG and WebP (default 0.92). */
  quality?: number
  /** `'document'` (default), `'transparent'` or a `#rrggbb` colour. JPEG has no transparency and falls back to `'document'`. */
  background?: CaptureBackground
  /** `'view'` (default): what the stage shows. `'fit'`: the same angle, zoomed and centred on the whole diagram. */
  framing?: CaptureFraming
  /**
   * AI factory: `false` leaves the run out of the picture (the work, what the shapes show, the callouts and the
   * caption). Default true: the run is in the picture as it stands on the stage. Not read in Basic.
   */
  run?: boolean
  /** AI factory: `false` leaves the legend's plate out of the picture, as a movie's film has none. Default true. */
  legend?: boolean
  /**
   * The picture is of these shapes alone, with the connectors and the loops between them, framed to them with a
   * small even margin wherever the view stands. Its size is its own (`sizeAlone`): `width`, `height` and
   * `framing` are not read, and `scale` is how many pixels of the picture a pixel of the stage becomes.
   */
  only?: readonly ID[]
}

export interface CapturedImage {
  blob: Blob
  /** The same picture as a base64 `data:` URL, for embedding in a document. */
  dataUrl: string
  width: number
  height: number
}

export const DEFAULT_IMAGE_SCALE = 2

/** The names of the last picture, as `namesInPicture` says them. */
let lastNames: NameHigh[] | null = null
/** The names of its layers, as `layerNamesInPicture` says them. */
let lastLayerNames: LayerNameHigh[] = []

/** How high the letters of each name of a shape are in the picture that was taken last, in pixels of its file, and whether a plate shows it. Null before the first, and of a picture of chosen shapes alone. */
export const namesInPicture = (): NameHigh[] | null => lastNames

/** How high the letters of each layer's name are in that picture, in pixels of its file, and 0 for a name that it leaves out. None in a picture that is not fitted to the whole diagram, or has no such names. */
export const layerNamesInPicture = (): LayerNameHigh[] => lastLayerNames

const MIME: Record<ImageFormat, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }
const FORMAT_NAME: Record<ImageFormat, string> = { png: 'PNG', jpeg: 'JPEG', webp: 'WebP' }

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

/** The pixel size a capture will have for the given options on a stage of the given size. */
export function resolveImageSize(
  options: Pick<CaptureImageOptions, 'width' | 'height' | 'scale'>,
  stage: PixelSize,
  maxSide?: number,
): PixelSize {
  const width = positive(options.width)
  const height = positive(options.height)
  const aspect = stage.width / stage.height
  let size: PixelSize
  if (width && height) size = { width, height }
  else if (width) size = { width, height: width / aspect }
  else if (height) size = { width: height * aspect, height }
  else {
    const scale = positive(options.scale) ?? DEFAULT_IMAGE_SCALE
    size = { width: stage.width * scale, height: stage.height * scale }
  }
  return clampCaptureSize(size.width, size.height, maxSide)
}

/**
 * Renders the current view to a picture: what the stage shows, minus the editor-only visuals
 * (grid, selection, handles, view cube), at any size. Layers that are dimmed because others are in focus, or
 * ghosted because the camera has dived through them, are part of the view and look as they do on the stage:
 * the frame is drawn without advancing time, so nothing fades in or out on the way to the picture.
 *
 * In the AI factory interface the run is part of the view too: the work where it is, what the shapes show, the
 * callouts and the caption, at the moment the playhead stands at (a run that is playing is caught where it is
 * and plays on). `run: false` leaves all of that out and shows the diagram alone.
 *
 * It is ONE picture, and says so to the stage for as long as it is taken (`stillPicture`): every sign of what
 * work waits for stands at its fullest in it, also while the scenario plays, so two pictures of one moment are
 * one picture (ai-factory-toc.md, T2.7). A clip's frames are not taken here (video.ts
 * begins its own capture): in them the sign beats. Basic has no signs, and its stage is told nothing: there the
 * one thing that beats, the ring of a shape that holds a dot, is told alone (`workStill`), and stands at its
 * fullest in the picture as it does in AI factory.
 */
export function captureImage(options: CaptureImageOptions = {}): Promise<CapturedImage> {
  return withCaptureLock(async () => {
    await whenDiagramIsSteady()
    const stage = stageSize()
    if (!stage) throw new Error('The stage is not ready yet. Try again in a moment.')
    const format: ImageFormat = options.format === 'jpeg' || options.format === 'webp' ? options.format : 'png'
    const quality = Math.min(1, Math.max(0.05, positive(options.quality) ?? 0.92))
    const largest = maxTextureSize() ?? undefined
    const alone = options.only ? sizeAlone(options.only, positive(options.scale) ?? DEFAULT_IMAGE_SCALE, largest) : null
    const requested = alone ?? resolveImageSize(options, stage, largest)
    const background = format === 'jpeg' && options.background === 'transparent' ? 'document' : options.background

    const framing = framingAsked(options.framing)
    let encoded: Promise<Blob | null>
    lastLayerNames = []
    let size: PixelSize
    // Said before the first drawing and taken back when the picture is taken, as the run is put back (`hideRun`).
    // Not in Basic, which draws no sign: there the ring of a shape that holds a dot is told alone, by one flag,
    // and nothing else of the runtime is touched for its pictures.
    if (useUI.getState().appMode === 'factory') stillPicture(true)
    else workStill(true)
    if (options.legend === false) setLegendCorner('none')
    try {
      const session = await beginCapture({ ...requested, background, framing, run: options.run !== false, only: options.only, namesAside: true, hearsLayerNames: (names) => { lastLayerNames = names } })
      size = { width: session.width, height: session.height }
      try {
        session.render(0)
        const across = Math.min(session.width / stage.width, session.height / stage.height)
        lastNames = options.only ? null : namesHigh().map((name) => ({ ...name, high: name.high * across }))
        // toBlob copies the canvas before it returns, so the stage can be put back while the file is encoded.
        encoded = new Promise((resolve) => session.canvas.toBlob(resolve, MIME[format], quality))
      } finally {
        session.end()
      }
    } finally {
      stillPicture(false)
      workStill(false)
      if (options.legend === false) setLegendCorner('bottomLeft')
    }

    const blob = await encoded
    if (!blob) throw new Error('The picture could not be created. Choose a smaller size and try again.')
    // A browser that cannot encode the requested type quietly hands back a PNG instead.
    if (blob.type !== MIME[format]) {
      throw new Error(`This browser cannot save ${FORMAT_NAME[format]} pictures. Choose PNG instead.`)
    }
    return { blob, dataUrl: await blobToDataUrl(blob), width: size.width, height: size.height }
  })
}
