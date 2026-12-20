/**
 * Stands in the viewer for the page's end of the worker that reads model files (src/solid/model/client.ts).
 * The viewer starts no worker: a file is answered as the app answers where it has none, and a stored model
 * gets no picture, so its shape is drawn in its plain form.
 */
import type { ModelPicture, ModelRead } from '../../solid/model/index'

export const askToRead = (): Promise<ModelRead> => Promise.resolve({ ok: false, why: 'no-worker' })

export const askForPicture = (): Promise<ModelPicture | null> => Promise.resolve(null)
