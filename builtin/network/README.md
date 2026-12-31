# Network

The devices of a computer network as shapes, from a router to a server, with zones for a site, a rack and a VLAN.

**When to use it.** When a drawing shows the devices of an office, a site or a data room and how they are joined. For the frames of a cloud, see Cloud; for
services, Architecture.

**How the shapes go together.** The Internet reaches a site by its Modem and Router, with a Firewall behind them. Switches join Servers and Access points; a
Load balancer stands in front of several Servers. A Site holds Racks; a VLAN goes round the devices it keeps apart.

- Pack `network`: 11 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Network.
- In the advanced UI: the Library, under Network.
- From a terminal: `superglass catalogue --pack network` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept net-router`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"net-router"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "network"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md),
  [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md),
  [Everyday things](../everyday/README.md), [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md),
  [Incident response](../incident/README.md), [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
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
  - Outline: ellipse. Also found by: wifi wlan.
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

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
