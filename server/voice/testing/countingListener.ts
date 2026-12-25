import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { onTestFinished } from 'vitest'

/** A listener of this computer that counts every request and answers each: where a program would stand that a row holds unasked. It closes with its test. */
export async function countingListener() {
  let asked = 0
  const server = createServer((_, res) => (asked++, void res.writeHead(200).end('{}')))
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  onTestFinished(() => new Promise<void>((done) => (server.close(() => done()), server.closeAllConnections())))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked: () => asked }
}
