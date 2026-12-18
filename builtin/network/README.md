# Network

The devices of a computer network as shapes, from a router to a server, with zones for a site, a rack and a VLAN.

**When to use it.** When a drawing shows the devices of an office, a site or a data room and how they are joined. For the frames of a cloud, see Cloud; for
services, Architecture.

**How the shapes go together.** The Internet reaches a site by its Modem and Router, with a Firewall behind them. Switches join Servers and Access points; a
Load balancer stands in front of several Servers. A Site holds Racks; a VLAN goes round the devices it keeps apart.

- Pack `network`: 11 shapes, all in the category Architecture (`superglass catalogue --group Architecture`).
- In the app: the Library, under Network.
- From a terminal: `superglass catalogue --pack network` prints this page.
- By id: `superglass add-shape <diagram> --concept net-router`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "net-router" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md),
  [Data platforms](../data-platforms/README.md), [Google Cloud services](../gcp/README.md), [Open Factory Spec](../open-factory/README.md),
  [Files and programs](../programs/README.md), [Threat modelling](../threat/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Router** (`net-router`): Passes traffic between networks and picks the way.
  - Outline: ellipse.
- **Switch** (`net-switch`): Joins the devices of one network by cable.
  - Outline: rounded box.
- **Firewall** (`net-firewall`): Lets through only the traffic that its rules allow.
  - Outline: box.
- **Load balancer** (`net-load-balancer`): Spreads incoming traffic over several servers.
  - Outline: hexagon.
- **Server** (`net-server`): A machine that answers requests from other machines.
  - Outline: box.
- **Access point** (`net-access-point`): Lets devices join the network by Wi-Fi.
  - Outline: ellipse. Also found in the app by: wifi wlan.
- **Modem** (`net-modem`): Joins a site to the line of its internet provider.
  - Outline: rounded box.
- **Internet** (`net-internet`): Every network outside your own.
  - Outline: cloud.
- **Site** (`net-site`): One place with its own network: an office, a depot, a station.
  - Outline: zone, which holds other shapes.
- **Rack** (`net-rack`): A cabinet that holds servers and network devices.
  - Outline: zone, which holds other shapes.
- **VLAN** (`net-vlan`): A group of devices kept apart on a shared network.
  - Outline: zone, which holds other shapes.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
