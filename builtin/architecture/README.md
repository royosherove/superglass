# Architecture

Building blocks of software: clients, services, functions, data stores, a queue, an AI model and boundaries round them.

- Pack `architecture`: 12 shapes, all in the category Architecture (`superglass catalogue --group Architecture`).
- In the app: the Library, under Architecture.
- By id: `superglass add-shape <diagram> --concept client`, or [the operation](../../docs/api.md#operations) `{ "op": "addShape", "concept": "client" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [C4 model](../c4/README.md).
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
- **Boundary** (`boundary`): A network, account, team or bounded context.
  - Outline: zone, which holds other shapes. Also found in the app by: zone group vpc network account team context region.
- **Tenant** (`tenant`): One customer's part of the platform.
  - Outline: zone, which holds other shapes. Also found in the app by: org account.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
