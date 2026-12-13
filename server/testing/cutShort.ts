import { connect } from 'node:net'

/**
 * A request of the app's own page whose head says 100 bytes of a body, of which 12 come before the sender ends.
 * Answers every byte that came back before the connection closed.
 */
export function cutShort(base: string, route: string): Promise<string> {
  const { hostname, port, host } = new URL(base)
  const head = ['POST ' + route + ' HTTP/1.1', `Host: ${host}`, `Origin: ${base}`, 'Sec-Fetch-Site: same-origin', 'Content-Type: application/json', 'Content-Length: 100']
  return new Promise((resolve, reject) => {
    let came = ''
    const socket = connect(Number(port), hostname, () => socket.end(`${head.join('\r\n')}\r\n\r\n{"address": `))
    socket.setEncoding('utf8')
    socket.on('data', (chunk: string) => {
      came += chunk
    })
    socket.on('error', reject)
    socket.on('close', () => resolve(came))
  })
}
