# Live feed: driving the data flow from real events

Superglass can show what a real system is doing on top of its diagram. Every event you send becomes a packet (or a short
train of packets) travelling along a connector, and the shapes at both ends pulse as it leaves and arrives.

Live events are independent of the simulation: they animate whether the data flow is playing, paused or stopped.
Pausing holds the simulation's own traffic where it is; live packets carry on to the end of their trip, and new
events keep arriving. Stop clears everything that is on the connectors.

**In Basic and in AI factory.** The live feed is Basic's: there, an event is packets. In
AI factory the data flow stands down, and a live event is not dropped: the shape it names pulses and the connector
glows, with no packet sent and no work drawn, and the status bar says once in a session "Live events light the
drawing here. Basic (Shift+0) plays them as packets." An event names the same shapes and the same connector in both
interfaces and is ignored for the same reasons, in the same words; `count`, `color` and the packet limit are not
read in AI factory, since nothing is put on the diagram. `emit` returns how many events were lit and
`status().feed.shown` counts them; `play()`, `burst()` and `only()` do nothing there and say so. The flow bar and its popover
are Basic's, so in AI factory the *Connect a live feed* command turns the connection itself on, at the address this
browser used last, and off again. Every run says which in a toast ("Live feed on, at ws://localhost:8787. Choose
another address in Basic (Shift+0)." or "Live feed off.") and takes down what the feed said before, so the last
thing said is the state the feed is in; what is wrong with a connection is said in a toast too. To choose another
address, connect once in Basic or call `connect(url)`. A connection stays through a switch of interface, and
nothing that arrived in AI factory sets off as packets when Basic is back.

There are two ways in, and they take exactly the same events:

- a **WebSocket** that Superglass connects to, for a feed from a server, and
- a **script API** on the page (`window.superglass.flow`), for the browser console, a bookmarklet or a test.

## Events

An event is a JSON object in one of two forms.

### One hop: `from` and `to`

```json
{ "from": "Web app", "to": "API gateway" }
```

Sends a packet along the connector that joins the two shapes. The packet stops where that connector ends: an event
reports one real hop, so nothing is passed on by the simulation's routing. Report the next hop with the next event.

If the diagram only has a connector running the other way (`API gateway` → `Web app` was drawn, and the event says
`Web app` → `API gateway`), the packet rides that connector backwards. This lets one arrow drawn for a request carry
the reply as well.

### From a shape: `node`

```json
{ "node": "Orders queue" }
```

Makes the shape emit as if it were a source: the packet takes the connectors its flow settings choose (one at random,
all of them, or in turn) and then follows the diagram from shape to shape like simulated traffic, keeping its colour.
A shape with no connector leading out simply pulses.

### A third form of event: `aws` and `awsSource`

```json
{ "aws": { "v": 1, "source": "span", "at": ["stack:superglass-demo-agent/agentruntime"], "calls": ["id:a1b2c3d4e5"], "tool": "", "type": "", "name": "GET /orders/{id}", "trace": "6f1e…0001", "span": "0001…02", "parent": "0001…01", "start": 1795716000.3, "seconds": 0.4, "failed": false, "why": "" } }
{ "awsSource": { "v": 1, "state": "connected", "account": "…1234", "region": "eu-west-1", "reads": ["traces"], "behind": 12 } }
```

One thing an AWS account said, and where the connection to the account stands (`docs/live-aws.md`, "Routing"). The
sender names no shape: THE PAGE maps each event to the shapes of the drawing its tab has, by what each shape says it
stands for, holds the spans of a request until the request is whole and then plays its hops in the order they
happened. Such an event is counted neither shown nor ignored when it arrives: each hop is counted shown when it is
played. One that is not in the form is ignored at once ("An event from AWS could not be read: …"). Every string is cut
to a bound and shown as text. A page built before this form shows these events as ignored, with its own sentence
("An event needs "from" and "to", or "node"."), and nothing breaks.

### Fields

| Field | Type | |
| --- | --- | --- |
| `from`, `to` | string | The two shapes, for a hop. Both are needed. |
| `node` | string | The shape, for an emission. Used when `from` / `to` are not both given. |
| `diagram` | string | The diagram the shapes are in: its id or name, `root` for the main one. The event is shown while that diagram is the open one, and ignored while another is. Default: the open diagram, whichever it is. |
| `count` | number | How many packets, 1 to 200, sent as a short train. Default 1. |
| `color` | string | Packet colour: `#rrggbb` or `#rgb`, or a palette name (`red`, `orange`, `yellow`, `green`, `teal`, `sky`, `blue`, `violet`, `pink`, `slate`, `ink`, `white`, `smoke`). Default: the connector's own packet colour, or the colour of the shape the packet leaves where that shape colours what leaves it. |

**Naming shapes.** A name is matched against shape ids first, then against the text written on the shapes.
Capitalisation and extra spaces do not matter, and a label that spans several lines matches its words on one line
(`"API gateway"`). When several shapes share a label, the pair that actually has a connector between them is used.
Two diagrams of one drawing may give their shapes the same id or label: give `diagram` to say which you mean.

**What is ignored.** An event is skipped, and counted as ignored, when it names a shape that does not exist, when no
visible connector with data flow turned on joins the two shapes, when its `diagram` is not the open one, or when it is not an object of one of the two
forms. Shapes on hidden layers and connectors with data flow turned off do not carry packets. Nothing else in a
message is read, and a bad event never stops the ones after it.

**Limits.** At most `Packet limit` packets (a setting of the diagram, 400 by default) are alive at once; events that
arrive while the diagram is full are dropped. A single message may carry up to 500 events and a million characters.

## WebSocket

Open the flow bar's **Live feed** button (or run the *Connect a live feed* command), enter the address and press
Connect. From a script: `window.superglass.flow.connect('ws://localhost:8787')`.

- Each message is one event, or an array of events: `[{ "from": "A", "to": "B" }, { "node": "C", "count": 3 }]`.
- Messages are text frames containing JSON (binary frames are read as UTF-8 text).
- `ws://` and `wss://` addresses are accepted; `localhost:8787` and `http://…` are understood as `ws://…`.
- If the connection drops, Superglass keeps trying to reconnect (after 1, 2, 4, 8 and then every 10 seconds) until you
  press Disconnect.
- The popover shows how many messages arrived, how many events were shown, and why the latest ignored event could
  not be shown.

A minimal feed, with Node.js and the `ws` package:

```js
import { WebSocketServer } from 'ws'

const server = new WebSocketServer({ port: 8787 })
server.on('connection', (socket) => {
  const timer = setInterval(() => {
    socket.send(JSON.stringify({ from: 'Web app', to: 'API gateway' }))
  }, 500)
  socket.on('close', () => clearInterval(timer))
})
```

## Script API

`window.superglass.flow` is available as soon as the app has loaded. A script or a bookmarklet that calls it by the
app's earlier name still works: both names are the same object.

| Call | |
| --- | --- |
| `emit(event)` or `emit([event, …])` | Shows one event or several. Returns how many could be shown. |
| `play()`, `pause()`, `stop()` | The transport: stop also clears the packets and resets the counters. |
| `burst()` or `burst(['Web app', …])` | One packet now from every source, or from the shapes named (by label or id). |
| `only(['Rider [Person]', …])` | Shows only the data from these shapes. Name each by its label in the colour legend above the play bar, or by its shape id. `'Loops'` names the row Loops, which keeps the arrowheads on loops moving. `only([])` shows every colour again. |
| `connect(url)`, `disconnect()` | Open or close the WebSocket feed. |
| `status()` | `{ playing, stats, feed }`: the transport state, the counters (`emitted`, `delivered`, `inFlight`, `throughput`, `perNode`, …) and the feed connection (`state`, `messages`, `shown`, `ignored`, `lastIgnored`, `problem`). |

```js
superglass.flow.emit({ from: 'Web app', to: 'API gateway', count: 3, color: 'green' })
superglass.flow.emit([{ node: 'Orders queue' }, { from: 'Worker', to: 'Database', color: '#e5383b' }])
```

In code inside the app, import the same functions from `src/sim/liveFeed.ts`:
`emitFlowEvent(event)`, `emitFlowEvents(events)`, `connectLiveFeed(url)` and `disconnectLiveFeed()`.
