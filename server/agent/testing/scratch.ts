import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { startServer } from '../../app'
import type { RunningServer } from '../../app'

/** What the tests of setting the agent up share: a real server on a scratch workspace. */

/** A server on a free port over a workspace of its own under `folder` (its diagrams in `folder/diagrams`), holding the one diagram "flow" with the shape "API". */
export async function serveScratch(folder: string, options: Partial<Parameters<typeof startServer>[0]> = {}): Promise<RunningServer> {
  const diagrams = path.join(folder, 'diagrams')
  await mkdir(path.join(folder, 'app'), { recursive: true })
  await mkdir(diagrams, { recursive: true })
  await writeFile(path.join(folder, 'app', 'index.html'), '<!doctype html><title>Superglass test app</title>')
  const server = await startServer({ dir: diagrams, port: 0, appDir: path.join(folder, 'app'), ...options })
  await server.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'service', label: 'API' }] })
  return server
}
