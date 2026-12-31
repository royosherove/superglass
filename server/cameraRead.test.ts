import { describe, expect, it } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { Exporter } from './render'
import { cameraAsSent } from './cameraRead'
import type { ExportRequestOptions } from './render'
import { readSheetOptions } from './sheet'

/** What an export of a flat file says of its options: no browser is asked. */
const said = async (options: ExportRequestOptions): Promise<string | undefined> => (await new Exporter({ appUrl: () => null }).export(createDocument('Bakery'), 'svg', options)).said

const TWO = '"options.camera" is another name for "options.view", and the two differ: "clearest" and "front". Send one of them.'

describe('the option "camera" of an export', () => {
  it('is read as the option "view", and what is said of it names the word that was sent', async () => {
    expect(await said({ view: 'top' })).toMatch(/^"options\.view" changed nothing: /)
    expect(await said({ camera: 'top' })).toBe((await said({ view: 'top' }))?.replace('options.view', 'options.camera'))
  })

  it('is named as it was sent by a refusal too', async () => {
    // The design document takes no option.
    const refused = async (options: ExportRequestOptions): Promise<string> => new Exporter({ appUrl: () => null }).export(createDocument('Bakery'), 'md', { what: 'document', ...options }).then(() => '', (error: Error) => error.message)
    const byView = await refused({ view: 'top' })
    expect(byView).toContain('"options.view"')
    expect(await refused({ camera: 'top' })).toBe(byView.replaceAll('options.view', 'options.camera'))
    expect(() => readSheetOptions({ camera: 7 })).toThrow('"options.camera" must be the name of a camera')
  })

  it('leaves every other word of a sentence as it is, and says "view" where that was sent', () => {
    const LEAVE = 'Leave "options.view" out. "options.viewport" and "options.mode" stay.'
    expect(cameraAsSent({ camera: 'top' })(LEAVE)).toBe('Leave "options.camera" out. "options.viewport" and "options.mode" stay.')
    for (const sent of [undefined, {}, { view: 'top' }, { view: 'top', camera: 'top' }, { camera: undefined }]) expect(cameraAsSent(sent)(LEAVE)).toBe(LEAVE)
  })

  it('may stand beside a "view" that names the same camera, and one that is left undefined is none', async () => {
    expect(await said({ camera: ' Top', view: 'top' })).toBe(await said({ view: 'top' }))
    expect(await said({ camera: undefined })).toBeUndefined()
  })

  it('is refused beside a "view" that names another', async () => {
    await expect(said({ camera: 'clearest', view: 'front' })).rejects.toMatchObject({ message: TWO, status: 400 })
  })

  it('is read so by a sheet of several diagrams too', () => {
    expect(readSheetOptions({ mode: '3d', camera: 'clearest' })).toEqual({ mode: '3d', view: 'clearest' })
    expect(() => readSheetOptions({ camera: 'clearest', view: 'front' })).toThrow(TWO)
  })
})
