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
