import { vi } from 'vitest'
import type { ModelPictured } from '../../scene/nodes/stageModels'
import type { ModelFile } from '../../solid/body'
import type { ModelBody, ModelPicture } from '../../solid/model'
import type { OwnShape } from './bodies'

/** A stored 3D model as a drop lays it where the page has a workspace: its card bears no bytes. For the rows of My shapes. */
export const BRACKET_FORM: ModelFile = {
  name: 'bracket.stl.solid',
  type: 'application/octet-stream',
  bytes: 248,
  hash: 'c4'.repeat(32),
  solid: { triangles: 12, box: [40, 30, 20], plain: true },
}

/** The same model as a shape of one's own: its name, its size and its fill. */
export const BRACKET: OwnShape = { name: 'Bracket', body: { file: BRACKET_FORM }, size: { width: 80, depth: 60, height: 40 }, fill: '#1971c2' }

/** The model as the stage holds it once its flat picture is painted: plain, so that its picture takes the fill. */
export const bracketHere = (picture: ModelPicture): ModelPictured => ({ state: 'here', hash: BRACKET_FORM.hash, body: { plain: true } as ModelBody, picture })

/** The PNG that `canvasThatDraws` answers. */
export const SMALL_PNG = 'data:image/png;base64,AAAA'

/** A page that draws on a canvas, under jsdom: what is put on it is kept, and it answers one PNG. Let go by `vi.restoreAllMocks` and `vi.unstubAllGlobals`. */
export function canvasThatDraws(): { put: Uint8ClampedArray[] } {
  const put: Uint8ClampedArray[] = []
  vi.stubGlobal('ImageData', function ImageData(this: { data: Uint8ClampedArray }, data: Uint8ClampedArray) {
    this.data = data
  })
  const context = { putImageData: (image: { data: Uint8ClampedArray }) => void put.push(image.data), drawImage: () => undefined }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(SMALL_PNG)
  return { put }
}
