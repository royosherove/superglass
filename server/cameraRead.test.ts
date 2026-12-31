import { describe, expect, it } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { Exporter } from './render'
import type { ExportRequestOptions } from './render'
import { readSheetOptions } from './sheet'

/** What an export of a flat file says of its options: no browser is asked. */
const said = async (options: ExportRequestOptions): Promise<string | undefined> => (await new Exporter({ appUrl: () => null }).export(createDocument('Bakery'), 'svg', options)).said

const TWO = '"options.camera" is another name for "options.view", and the two differ: "clearest" and "front". Send one of them.'

describe('the option "camera" of an export', () => {
  it('is read as the option "view"', async () => {
    expect(await said({ camera: 'top' })).toMatch(/^"options\.view" changed nothing: /)
    expect(await said({ camera: 'top' })).toBe(await said({ view: 'top' }))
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
