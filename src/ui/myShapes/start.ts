import { packsAreMarked } from '../../extend/packs/marked'

/**
 * Reads the workspace's packs when the app starts and lays their shapes, where a server that reads packs handed
 * the page out. Where none did (the app served as plain files) nothing is asked and nothing is loaded.
 */
export function layCopiedPacksAtStart(): void {
  if (!packsAreMarked()) return
  void Promise.all([import('../../extend/packs/client'), import('./copiedShapes')])
    .then(async ([client, shapes]) => {
      const list = await client.askPacks()
      if (list) await shapes.layCopiedShapes(list)
    })
    // A script that did not load, or a list that could not be laid: the app goes on without the packs' shapes.
    .catch(() => undefined)
}
