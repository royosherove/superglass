import { show } from '../src/api/fields'

/** The options with their camera under the key `view`, or the sentence that refuses them. */
type CameraRead<Options> = { options: Options } | { refused: string }

const folded = (camera: unknown): unknown => (typeof camera === 'string' ? camera.trim().toLowerCase() : camera)

/**
 * The options of an export as it reads them: `camera` is another name for `view`, because everything else that
 * asks for a picture calls it so. Two that differ are refused: one picture is taken from one place.
 */
export function cameraRead<Options extends { view?: unknown; camera?: unknown }>(asked: Options): CameraRead<Options> {
  if (!Object.hasOwn(asked, 'camera')) return { options: asked }
  const { camera, ...rest } = asked
  const options = rest as Options
  if (camera === undefined) return { options }
  if (options.view === undefined) return { options: { ...options, view: camera } }
  if (folded(options.view) === folded(camera)) return { options }
  return { refused: `"options.camera" is another name for "options.view", and the two differ: ${show(camera)} and ${show(options.view)}. Send one of them.` }
}

/** Turns a sentence on these options, which names the camera by the key it is read under, so that it names the option that was sent. */
export function cameraAsSent(sent: { view?: unknown; camera?: unknown } | undefined): (sentence: string) => string {
  const byCamera = sent !== undefined && sent.camera !== undefined && sent.view === undefined
  return (sentence) => (byCamera ? sentence.replaceAll('"options.view"', '"options.camera"') : sentence)
}

/** What `make` makes of these options: what it says of them, and its refusal, name the camera as it was sent. */
export async function inTheWordsSent<Made extends { said?: string }>(sent: { view?: unknown; camera?: unknown } | undefined, make: () => Promise<Made>): Promise<Made> {
  const asSent = cameraAsSent(sent)
  try {
    const made = await make()
    return made.said === undefined ? made : { ...made, said: asSent(made.said) }
  } catch (error) {
    if (error instanceof Error) error.message = asSent(error.message)
    throw error
  }
}
