import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { hasTagMark, regionFlag, tagLetters } from '../src/model/testing/tagBlock'
import { startServer } from './app'
import type { RunningServer } from './app'

let root: string
let dir: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-card-marks-'))
  dir = path.join(root, 'diagrams')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  running = await startServer({ dir, port: 0, appDir })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

it('a document put with a word in tag letters in the words of a card keeps none in its answer or its file: the flag of a region stays', async () => {
  await running.workspace.create({ id: 'carded', name: 'carded', ops: [{ op: 'addShape', id: 'step', label: 'Step' }] })
  const { document } = await running.workspace.get('carded')
  const words = `Card b${tagLetters('a hidden word')} z ${regionFlag('gbsct')}`
  const body = { ...document, explanations: { x_1: { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: words }] }] } }, nodes: { step: { ...document.nodes.step, explainedBy: 'x_1' } } }
  const put = await fetch(`${running.url}/api/diagrams/carded`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  expect(put.status).toBe(200)
  const answered = JSON.stringify((await running.workspace.get('carded')).document)
  const files = await Promise.all((await readdir(dir)).filter((name) => name.endsWith('.json')).map((name) => readFile(path.join(dir, name), 'utf8')))
  expect(files).toHaveLength(1)
  for (const kept of [answered, ...files]) {
    expect(kept).toContain(`Card b z ${regionFlag('gbsct')}`)
    expect(hasTagMark(kept.replaceAll(regionFlag('gbsct'), ''))).toBe(false)
  }
})
