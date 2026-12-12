import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * The schemas of the Open Factory Spec, version 0.1, lie in this repository as their makers wrote them, with
 * their licence beside them. A changed byte, a file more or a file less turns a case red.
 */

const folder = new URL('./spec-0.1/', import.meta.url)

/** Each file of the folder with the sha256 of its bytes. */
const COPIED: Readonly<Record<string, string>> = {
  LICENSE: 'b6686c85488c50963919885a98bb86ad7e10fe1b60139b98149fe9fad488c7c8',
  'automation.schema.json': 'e292e3958712fbc5650ffd18fb6f52c989632c4c3afef52f38152f685c688ef8',
  'benchmark-suite.schema.json': 'ef4b29f21bce74b49e14ec7ce99810e2ac2a72672034926edb502370004748ac',
  'benchmark-task.schema.json': '1f8dc601132dfc98ed430d9947306998ddb8ba9ba062d7cd6c53d5f197fa6bde',
  'common.schema.json': '77ca7b0d4ea893adf5a063f88fcd2f35a5eb89abc5cca7331c205d61db6ea2eb',
  'factory.schema.json': '836d74e5044362fec82924f6daa0a4f833989e32b9c1155ccd0ada5a6bc9f055',
  'runner.schema.json': '022657be34568f6f931205b8505e1b5cd6e00926f4a2b6580acc7af7c297b37c',
  'scorer.schema.json': '6af7ccd3c90ae26cfc002a3b8e54a2baf9638fca9b944e77eb78a15b6a1ef23a',
  'webhook.schema.json': '30b497f78f45bdd54e565a8ba82036c3ac34d94c3e5057aca673099ca2e32bae',
  'worker.schema.json': '02e9e1b3ddac777af89c391b5e7acb3e76c97611fd5ea49ef5ddc33855d19a85',
}

describe('the copied schemas of the Open Factory Spec', () => {
  it('are the nine schemas and their licence, and no other file', () => {
    expect(readdirSync(folder).sort()).toEqual(Object.keys(COPIED).sort())
  })

  it.each(Object.entries(COPIED))('%s is as its makers wrote it', (file, sha256) => {
    expect(createHash('sha256').update(readFileSync(new URL(file, folder))).digest('hex'), `${file} has changed: a copied file is never edited. Copy it again from the Open Factory Spec.`).toBe(sha256)
  })
})
