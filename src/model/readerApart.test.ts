import { expect, it, vi } from 'vitest'

/**
 * The reader of files asks many parts of the app, and none of them may ask the reader back: a part that did would
 * find it half made where the part is the first to load. Each of these stands on another way from the reader.
 */
it.each(['./validate', './diagrams', './explanationRead', './noteDocPictures', '../look/palette', '../look/fields', '../look/brandRead', '../factory/words/parse', '../api/filterRead'])('%s can be the first file that loads', async (file) => {
  vi.resetModules()
  await expect(import(/* @vite-ignore */ file)).resolves.toBeDefined()
})
