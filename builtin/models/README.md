# Models

Where model calls go: hosted inference, a gateway in front of it, an endpoint you host yourself and an embedding model.

**When to use it.** When you want to show where model calls go: to a provider, through a gateway or to a model you run yourself. If any model will do, see
Architecture.

**How the shapes go together.** Model calls go through the LLM gateway, where there is one, to LLM inference (AWS Bedrock, OpenRouter and Claude Platform are
three products for it) or to an inference endpoint you run yourself (the SageMaker endpoint and Ollama are two).

- Pack `models`: 9 shapes, all in the category Models (`superglass catalogue --group Models`).
- In the app: the Library, under Models.
- From a terminal: `superglass catalogue --pack models` prints this page.
- By id: `superglass add-shape <diagram> --concept llm-inference`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "llm-inference" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- An LLM gateway here usually goes with: Model (`llm-inference`).
- Packs with shapes of the same category: [Cloudflare services](../cloudflare/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but LLM gateway has the same outline: rounded box.

- **LLM inference** (`llm-inference`): Hosted model calls, such as AWS Bedrock or OpenRouter.
  - Also found in the app by: completion chat tokens.
- **AWS Bedrock** (`bedrock`): LLM inference on AWS Bedrock.
- **OpenRouter** (`openrouter`): LLM inference through OpenRouter.
- **Claude Platform** (`claude-platform`): LLM inference on the Claude Platform.
- **LLM gateway** (`llm-gateway`): One front door for model calls: routing, keys, quotas and logging.
  - Outline: hexagon. Also found in the app by: proxy router litellm.
- **Inference endpoint** (`inference-endpoint`): A model you host yourself, such as a SageMaker endpoint or a Bedrock custom model.
  - Also found in the app by: self hosted serving.
- **SageMaker endpoint** (`sagemaker-endpoint`): A model served from AWS SageMaker.
  - Also found in the app by: aws.
- **Ollama** (`ollama`): A model served on your own machine by Ollama.
- **Embedding model** (`embedding-model`): Turns text into vectors for search.
  - Label: Embeddings. Also found in the app by: embed.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
