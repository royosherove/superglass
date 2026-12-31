# Architecture

Building blocks of software: clients, services, functions, data stores, a queue, an AI model and boundaries round them.

**When to use it.** When you draw how software is built: what calls what, where the data is kept and what is outside your control. For the levels of the C4
model, see C4 model.

**How the shapes go together.** A client app calls the API gateway, which passes requests on to a service or a function. Those read and write a database, a
cache, a queue or storage. A boundary and a tenant are zones: each holds the parts that belong to it.

- Pack `architecture`: 18 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every
  pack.
- In the simple UI: the button "Shape…", under Architecture.
- In the advanced UI: the Library, under Architecture.
- From a terminal: `superglass catalogue --pack architecture` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept client`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>` makes
  one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"client"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "architecture"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- A model here usually goes with: Gateway in front (`llm-gateway`).
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Azure services](../azure/README.md),
  [Business apps](../business-apps/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md),
  [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md), [Everyday things](../everyday/README.md),
  [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md), [Incident response](../incident/README.md),
  [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Client app** (`client`): A browser, mobile or desktop client.
  - Outline: rounded box. Label: Web app. Starts work when a diagram runs. Also found by: browser mobile frontend ui spa.
- **API gateway** (`gateway`): The front door for requests.
  - Outline: hexagon. Also found by: ingress proxy load balancer router edge.
- **Service** (`service`): A deployable service.
  - Outline: rounded box. Also found by: microservice backend api server.
- **Function** (`function`): A small serverless function.
  - Outline: rounded box. Also found by: lambda serverless faas.
- **Database** (`database`): A database.
  - Outline: cylinder. Also found by: db sql postgres store table.
- **Table** (`table`): A table of a database: one shape for the whole table.
  - Outline: box. Also found by: rows columns entity.
- **Cache** (`cache`): An in-memory cache.
  - Outline: cylinder. Also found by: redis memcached memory.
- **Queue** (`queue`): A queue, topic or event stream.
  - Outline: pipe. Also found by: topic stream kafka events bus pubsub.
- **Storage** (`storage`): Object or file storage.
  - Outline: box. Also found by: bucket blob files s3 disk.
- **AI model** (`model`): A hosted AI model.
  - Outline: cloud. Label: Model. Also found by: llm ml inference.
- **External system** (`external`): Something outside your control.
  - Outline: cloud. Also found by: third party saas vendor partner.
- **Gauge** (`gauge`): Shows one reading, such as load or how full something is.
  - Outline: ellipse. Takes no part when a diagram runs. Also found by: meter.
- **Metric** (`metric`): One number that is measured over time, such as response time.
  - Outline: rounded box. Takes no part when a diagram runs. Also found by: kpi measure.
- **Counter** (`counter`): A count of how often something happens.
  - Outline: box. Takes no part when a diagram runs. Also found by: tally.
- **Rate** (`rate`): How often something happens in a given time, such as per second.
  - Outline: rounded box. Takes no part when a diagram runs. Also found by: frequency.
- **Threshold** (`threshold`): A limit that a measure must be under or over.
  - Outline: hexagon. Takes no part when a diagram runs.
- **Boundary** (`boundary`): A network, account, team or bounded context.
  - Outline: zone, which holds other shapes. Also found by: zone group vpc network account team context region.
- **Tenant** (`tenant`): One customer's part of the platform.
  - Outline: zone, which holds other shapes. Also found by: org account.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
