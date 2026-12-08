import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * A fixture of "Draw from a file" as its bytes, for the tests of the page's side and of the server's.
 *
 * Every file of this folder is made up for these tests, and says so in its first lines. What looks like a secret
 * in one is nobody's: the "secret" of prod.tfstate (MADE-UP-NOT-A-KEY-0000) and the test database's password of
 * ci-db.yml stand there so that the rule for a secret has something to find.
 */
export function fixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(import.meta.dirname, name)))
}

export const fixtureText = (name: string): string => new TextDecoder().decode(fixture(name))
