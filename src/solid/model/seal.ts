/**
 * THE WORKER THAT READS A STRANGER'S FILE HAS NO ROAD OUT. Before it listens, the names by which a worker could
 * ask the network, load more code, keep something in the browser or make another realm are taken away for good.
 * Nothing in this folder names them anyway (a unit case reads the sources and this list is its one exception):
 * this is the second fence, not the first.
 */
const ROADS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'WebTransport', 'WebSocketStream', 'caches', 'indexedDB', 'BroadcastChannel', 'Worker', 'FontFace']

/** Closes every road, or throws: a worker that could not close one does not start, and the page is told the file was not read. */
export function closeTheRoads(scope: object): void {
  for (const road of ROADS) {
    const closed = Reflect.defineProperty(scope, road, { value: undefined, writable: false, configurable: false })
    if (!closed) throw new Error(road + ' is still a road out of the worker')
  }
}
