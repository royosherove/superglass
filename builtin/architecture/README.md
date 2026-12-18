# Architecture

Building blocks of software: clients, services, functions, data stores, a queue, an AI model and boundaries round them.

**When to use it.** When you draw how software is built: what calls what, where the data is kept and what is outside your control. For the levels of the C4
model, see C4 model.

**How the shapes go together.** A client app calls the API gateway, which passes requests on to a service or a function. Those read and write a database, a
cache, a queue or storage. A boundary and a tenant are zones: each holds the parts that belong to it.

- Pack `architecture`: 18 shapes, all in the category Architecture (`superglass catalogue --group Architecture`).
- In the app: the Library, under Architecture.
- From a terminal: `superglass catalogue --pack architecture` prints this page.
- By id: `superglass add-shape <diagram> --concept client`, or [the operation](../../docs/api.md#operations) `{ "op": "addShape", "concept": "client" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Azure services](../azure/README.md), [C4 model](../c4/README.md),
  [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md), [Data platforms](../data-platforms/README.md),
  [Google Cloud services](../gcp/README.md), [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md),
  [Files and programs](../programs/README.md), [Threat modelling](../threat/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Client app** (`client`): A browser, mobile or desktop client.
  - Outline: rounded box. Label: Web app. Starts work when a diagram runs. Also found in the app by: browser mobile frontend ui spa.
- **API gateway** (`gateway`): The front door for requests.
  - Outline: hexagon. Also found in the app by: ingress proxy load balancer router edge.
- **Service** (`service`): A deployable service.
  - Outline: rounded box. Also found in the app by: microservice backend api server.
- **Function** (`function`): A small serverless function.
  - Outline: rounded box. Also found in the app by: lambda serverless faas.
- **Database** (`database`): A database.
  - Outline: cylinder. Also found in the app by: db sql postgres store table.
- **Table** (`table`): A table of a database: one shape for the whole table.
  - Outline: box. Also found in the app by: rows columns entity.
- **Cache** (`cache`): An in-memory cache.
  - Outline: cylinder. Also found in the app by: redis memcached memory.
- **Queue** (`queue`): A queue, topic or event stream.
  - Outline: pipe. Also found in the app by: topic stream kafka events bus pubsub.
- **Storage** (`storage`): Object or file storage.
  - Outline: box. Also found in the app by: bucket blob files s3 disk.
- **AI model** (`model`): A hosted AI model.
  - Outline: cloud. Label: Model. Also found in the app by: llm ml inference.
- **External system** (`external`): Something outside your control.
  - Outline: cloud. Also found in the app by: third party saas vendor partner.
- **Gauge** (`gauge`): Shows one reading, such as load or how full something is.
  - Outline: ellipse. Takes no part when a diagram runs. Also found in the app by: meter.
- **Metric** (`metric`): One number that is measured over time, such as response time.
  - Outline: rounded box. Takes no part when a diagram runs. Also found in the app by: kpi measure.
- **Counter** (`counter`): A count of how often something happens.
  - Outline: box. Takes no part when a diagram runs. Also found in the app by: tally.
- **Rate** (`rate`): How often something happens in a given time, such as per second.
  - Outline: rounded box. Takes no part when a diagram runs. Also found in the app by: frequency.
- **Threshold** (`threshold`): A limit that a measure must be under or over.
  - Outline: hexagon. Takes no part when a diagram runs.
- **Boundary** (`boundary`): A network, account, team or bounded context.
  - Outline: zone, which holds other shapes. Also found in the app by: zone group vpc network account team context region.
- **Tenant** (`tenant`): One customer's part of the platform.
  - Outline: zone, which holds other shapes. Also found in the app by: org account.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
