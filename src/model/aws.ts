import { AWS_RESOURCE_ROWS, awsResourceName } from './awsResources'

/**
 * AWS's services as concepts: the one table the catalogue's AWS part is made from (`AWS_CONCEPTS` in
 * defaults.ts), in the order the AWS part of the library lists it. The names are AWS's own, as its icon package
 * of 31 July 2026 writes them; a part of a service (Amazon Bedrock AgentCore Runtime, Amazon Nova Pro) has no
 * icon of its own and carries its service's. The app says each in its own wording, "AWS" for the vendor's word
 * (`awsWording` below turns them where a concept is made): the examples below are the table's. A service that AWS
 * renamed keeps its id and is still found by the name it had (`AWS_NAMED_BEFORE`).
 *
 * A row is [id, name, label, short, category, like, hint]:
 * - name: AWS's whole name ("Amazon Simple Storage Service"): the tooltip, the palette and every sentence say it.
 * - label: what stands under a new shape: AWS's usual short form with its vendor word ("Amazon S3"). Written ''
 *   where it is the name.
 * - short: what people say and type ("S3", "Lambda"): what a tile of the library shows and a word every search
 *   finds the concept by. Never what a new shape is labelled.
 * - category: where AWS shelves it. like: the concept of the catalogue it runs as in a factory. hint: what it is
 *   for in one line; '' where nobody has written one yet.
 *
 * This file imports nothing of defaults.ts, which imports it.
 */
export type AwsRow = readonly [id: string, name: string, label: string, short: string, category: string, like: string, hint: string]

/** AWS's categories in the order they are listed, Artificial Intelligence first, each with AWS's colour of it. */
export const AWS_CATEGORY_TABLE: ReadonlyArray<readonly [name: string, colour: string]> = [
  ['Artificial Intelligence', '#01a88d'],
  ['Analytics', '#8c4fff'],
  ['Application Integration', '#e7157b'],
  ['Blockchain', '#ed7100'],
  ['Business Applications', '#dd344c'],
  ['Cloud Financial Management', '#7aa116'],
  ['Compute', '#ed7100'],
  ['Containers', '#ed7100'],
  ['Customer Enablement', '#c925d1'],
  ['Databases', '#c925d1'],
  ['Developer Tools', '#c925d1'],
  ['End User Computing', '#01a88d'],
  ['Front-End Web & Mobile', '#dd344c'],
  ['Games', '#8c4fff'],
  ['Internet of Things', '#7aa116'],
  ['Management Tools', '#e7157b'],
  ['Media Services', '#ed7100'],
  ['Migration & Modernization', '#01a88d'],
  ['Networking & Content Delivery', '#8c4fff'],
  ['Quantum Technologies', '#ed7100'],
  ['Satellite', '#c925d1'],
  ['Security & Identity', '#dd344c'],
  ['Storage', '#7aa116'],
  ['General Icons', '#232f3e'],
]

/**
 * The concepts of the catalogue that ARE AWS's: [id, AWS's name, short, category, before]. They keep their own
 * rows in `CONCEPTS`; `before` is the row of the table below they stand in front of in the AWS part ('' for
 * the end of their category).
 */
export const AWS_TODAY: ReadonlyArray<readonly [id: string, name: string, short: string, category: string, before: string]> = [
  ['bedrock', 'Amazon Bedrock', 'Bedrock', 'Artificial Intelligence', 'aws-bedrock-agents'],
  ['sagemaker-endpoint', 'SageMaker endpoint', 'SageMaker endpoint', 'Artificial Intelligence', 'aws-sagemaker-ai-training-job'],
  ['codepipeline', 'AWS CodePipeline', 'CodePipeline', 'Developer Tools', 'aws-corretto'],
]

/** The headings Artificial Intelligence is cut by, the app's own words in its wording: [heading, the id of the first concept under it]. */
export const AWS_HEADINGS: ReadonlyArray<readonly [heading: string, first: string]> = [
  ['AWS Bedrock', 'bedrock'],
  ['Models in AWS Bedrock', 'aws-bedrock-anthropic-claude'],
  ['AWS Bedrock AgentCore', 'aws-bedrock-agentcore'],
  ['AWS Nova', 'aws-nova'],
  ['AWS Q', 'aws-q'],
  ['AWS SageMaker AI', 'aws-sagemaker-ai'],
  ['More AI services', 'aws-kendra'],
]

/**
 * The app's wording for a name of AWS's: the vendor's word reads "AWS" where AWS
 * itself writes "Amazon" before a name: "AWS S3", "AWS SageMaker AI", "Anthropic Claude in AWS Bedrock". AWS has
 * announced no such rename; it is how people say the names. The table below keeps AWS's own, and this is the
 * one place that turns them: a concept is made through it (`AWS_CONCEPTS` in defaults.ts), so the library, the
 * list of commands, an exported file, the API and MCP all read one wording.
 * A name begins with a capital or a digit: "Amazon’s", the company, and "Amazon and AWS" in a sentence stay.
 */
export function awsWording(text: string): string {
  return text.replace(/\bAmazon (?=[A-Z0-9])/g, 'AWS ')
}

/** AWS's own name and label of a concept, each only where the app words it otherwise. */
export interface AwsOwnWords {
  name?: string
  label?: string
}

/** By concept id, made at the first question. */
let ownWords: Map<string, AwsOwnWords> | undefined

function otherwiseWorded(name: string, label: string): AwsOwnWords {
  const own: AwsOwnWords = {}
  if (awsWording(name) !== name) own.name = name
  if (awsWording(label) !== label) own.label = label
  return own
}

/**
 * What AWS itself calls a concept that the app words otherwise ("Amazon Simple Storage Service", "Amazon S3"):
 * the words a person who learned them still types, so whoever finds a concept by what was written knows them.
 * Empty for a concept whose words are AWS's already and for one that is not AWS's.
 */
export function awsOwnWords(id: string): AwsOwnWords {
  ownWords ??= new Map([
    ...AWS_ROWS.map(([row, name, label]) => [row, otherwiseWorded(name, label)] as const),
    ...AWS_TODAY.map(([row, name]) => [row, otherwiseWorded(name, '')] as const),
    // A resource icon's label is its part, which is its whole name where AWS names no service ('', as in the table).
    ...AWS_RESOURCE_ROWS.map((row) => [row[0], otherwiseWorded(awsResourceName(row), row[1] === '' ? '' : row[2])] as const),
  ])
  return ownWords.get(id) ?? {}
}

/**
 * The name a service had before AWS renamed it, by the service's id, which never changes: whoever finds a concept by a written or a typed name asks
 * `awsNameBefore` too, so a script, a drawing's reader and a person who learned the old name still get the service. The next service that AWS renames is one
 * row here and one pair in the test of src/commands/oldTitles.ts.
 */
export const AWS_NAMED_BEFORE: ReadonlyArray<readonly [id: string, name: string]> = [['aws-security-agent', 'AWS Security Agent']]

/** The name a service of AWS had before it was renamed; undefined for one that was never renamed. */
export function awsNameBefore(id: string): string | undefined {
  return AWS_NAMED_BEFORE.find(([service]) => service === id)?.[1]
}

// prettier-ignore
export const AWS_ROWS: readonly AwsRow[] = [
  ['aws-bedrock-agents', 'Amazon Bedrock Agents', '', 'Bedrock Agents', 'Artificial Intelligence', 'always-on-agent', 'A managed agent that plans, calls tools and answers'],
  ['aws-bedrock-knowledge-bases', 'Amazon Bedrock Knowledge Bases', '', 'Knowledge Bases', 'Artificial Intelligence', 'rag-db', 'Your documents, indexed for a model or an agent to retrieve from'],
  ['aws-bedrock-guardrails', 'Amazon Bedrock Guardrails', '', 'Guardrails', 'Artificial Intelligence', 'guardrail', 'Checks prompts and answers against your rules and blocks what breaks them'],
  ['aws-bedrock-flows', 'Amazon Bedrock Flows', '', 'Bedrock Flows', 'Artificial Intelligence', 'code-step', 'Chains prompts, models and tools into one workflow'],
  ['aws-bedrock-prompt-management', 'Amazon Bedrock Prompt Management', '', 'Prompt Management', 'Artificial Intelligence', 'steering', 'Prompts kept, versioned and shared for reuse'],
  ['aws-bedrock-intelligent-prompt-routing', 'Amazon Bedrock Intelligent Prompt Routing', 'Intelligent Prompt Routing', 'Prompt Routing', 'Artificial Intelligence', 'llm-gateway', 'Sends each prompt to the model of a family that suits it, to save cost'],
  ['aws-bedrock-data-automation', 'Amazon Bedrock Data Automation', '', 'Data Automation', 'Artificial Intelligence', 'llm-inference', 'Turns documents, images, audio and video into structured data'],
  ['aws-bedrock-custom-model', 'Amazon Bedrock custom model', '', 'Custom model', 'Artificial Intelligence', 'inference-endpoint', 'A model you fine-tuned, distilled or imported, served by Bedrock'],
  ['aws-bedrock-anthropic-claude', 'Anthropic Claude in Amazon Bedrock', '', 'Claude', 'Artificial Intelligence', 'llm-inference', 'Anthropic’s Claude models, called through Bedrock'],
  ['aws-bedrock-meta-llama', 'Meta Llama in Amazon Bedrock', '', 'Llama', 'Artificial Intelligence', 'llm-inference', 'Meta’s Llama models, called through Bedrock'],
  ['aws-bedrock-mistral-ai', 'Mistral AI in Amazon Bedrock', '', 'Mistral AI', 'Artificial Intelligence', 'llm-inference', 'Mistral AI’s models, called through Bedrock'],
  ['aws-bedrock-cohere', 'Cohere in Amazon Bedrock', '', 'Cohere', 'Artificial Intelligence', 'llm-inference', 'Cohere’s models for text, embeddings and reranking, called through Bedrock'],
  ['aws-bedrock-ai21-labs', 'AI21 Labs in Amazon Bedrock', '', 'AI21 Labs', 'Artificial Intelligence', 'llm-inference', 'AI21 Labs’ Jamba models, called through Bedrock'],
  ['aws-bedrock-deepseek', 'DeepSeek in Amazon Bedrock', '', 'DeepSeek', 'Artificial Intelligence', 'llm-inference', 'DeepSeek’s reasoning models, called through Bedrock'],
  ['aws-bedrock-openai', 'OpenAI in Amazon Bedrock', '', 'OpenAI', 'Artificial Intelligence', 'llm-inference', 'OpenAI’s models, called through Bedrock'],
  ['aws-bedrock-stability-ai', 'Stability AI in Amazon Bedrock', '', 'Stability AI', 'Artificial Intelligence', 'llm-inference', 'Stability AI’s image models, called through Bedrock'],
  ['aws-bedrock-titan-text-embeddings', 'Amazon Titan Text Embeddings', '', 'Titan Embeddings', 'Artificial Intelligence', 'embedding-model', 'Turns text into vectors for search and retrieval'],
  ['aws-bedrock-agentcore', 'Amazon Bedrock AgentCore', '', 'AgentCore', 'Artificial Intelligence', 'service', 'Where agents run at scale: runtime, memory, tools, identity and traces'],
  ['aws-bedrock-agentcore-runtime', 'Amazon Bedrock AgentCore Runtime', '', 'AgentCore Runtime', 'Artificial Intelligence', 'service', 'Where an agent runs: each session in a place of its own, for minutes or hours'],
  ['aws-bedrock-agentcore-memory', 'Amazon Bedrock AgentCore Memory', '', 'AgentCore Memory', 'Artificial Intelligence', 'long-term-memory', 'What an agent remembers within a session and across sessions'],
  ['aws-bedrock-agentcore-gateway', 'Amazon Bedrock AgentCore Gateway', '', 'AgentCore Gateway', 'Artificial Intelligence', 'tool-gateway', 'Turns APIs and Lambda functions into tools an agent can call'],
  ['aws-bedrock-agentcore-identity', 'Amazon Bedrock AgentCore Identity', '', 'AgentCore Identity', 'Artificial Intelligence', 'credential-vault', 'Gives an agent an identity and the credentials to act for a person'],
  ['aws-bedrock-agentcore-code-interpreter', 'Amazon Bedrock AgentCore Code Interpreter', 'AgentCore Code Interpreter', 'AgentCore Code Interpreter', 'Artificial Intelligence', 'mcp-server', 'A sandbox where an agent runs the code it wrote'],
  ['aws-bedrock-agentcore-browser', 'Amazon Bedrock AgentCore Browser', '', 'AgentCore Browser', 'Artificial Intelligence', 'mcp-server', 'A browser in the cloud that an agent drives to use websites'],
  ['aws-bedrock-agentcore-observability', 'Amazon Bedrock AgentCore Observability', 'AgentCore Observability', 'AgentCore Observability', 'Artificial Intelligence', 'traces', 'Traces and metrics of what agents did, step by step'],
  ['aws-nova', 'Amazon Nova', '', 'Nova', 'Artificial Intelligence', 'llm-inference', 'Amazon’s own foundation models, called through Bedrock'],
  ['aws-nova-micro', 'Amazon Nova Micro', '', 'Nova Micro', 'Artificial Intelligence', 'llm-inference', 'Text only: the fastest and cheapest Nova model'],
  ['aws-nova-lite', 'Amazon Nova Lite', '', 'Nova Lite', 'Artificial Intelligence', 'llm-inference', 'A fast, low-cost model for text, images and video'],
  ['aws-nova-pro', 'Amazon Nova Pro', '', 'Nova Pro', 'Artificial Intelligence', 'llm-inference', 'The balanced Nova model for text, images and video'],
  ['aws-nova-canvas', 'Amazon Nova Canvas', '', 'Nova Canvas', 'Artificial Intelligence', 'llm-inference', 'Makes images from text and from other images'],
  ['aws-nova-reel', 'Amazon Nova Reel', '', 'Nova Reel', 'Artificial Intelligence', 'llm-inference', 'Makes short videos from text and images'],
  ['aws-nova-sonic', 'Amazon Nova Sonic', '', 'Nova Sonic', 'Artificial Intelligence', 'llm-inference', 'Speech in and speech out, for voice conversations'],
  ['aws-nova-act', 'Amazon Nova Act', '', 'Nova Act', 'Artificial Intelligence', 'always-on-agent', 'Builds and runs agents that automate work in a web browser'],
  ['aws-q', 'Amazon Q', '', 'Amazon Q', 'Artificial Intelligence', 'always-on-agent', 'Amazon’s AI assistant for work and for software development'],
  ['aws-q-developer', 'Amazon Q Developer', '', 'Q Developer', 'Artificial Intelligence', 'ide', 'An AI assistant for software development'],
  ['aws-sagemaker-ai', 'Amazon SageMaker AI', '', 'SageMaker AI', 'Artificial Intelligence', 'inference-endpoint', 'Build, train and deploy machine-learning models'],
  ['aws-sagemaker-ai-training-job', 'Amazon SageMaker training job', '', 'Training job', 'Artificial Intelligence', 'build', 'Trains or fine-tunes a model on your data'],
  ['aws-sagemaker-ai-pipelines', 'Amazon SageMaker Pipelines', '', 'SageMaker Pipelines', 'Artificial Intelligence', 'ci-pipeline', 'A pipeline that prepares data, trains, checks and registers a model'],
  ['aws-sagemaker-ai-model-registry', 'Amazon SageMaker Model Registry', '', 'Model Registry', 'Artificial Intelligence', 'artifact-registry', 'Versions of trained models, approved for deployment'],
  ['aws-sagemaker-ai-feature-store', 'Amazon SageMaker Feature Store', '', 'Feature Store', 'Artificial Intelligence', 'database', 'Features for training and for inference, kept in one place'],
  ['aws-sagemaker-ai-jumpstart', 'Amazon SageMaker JumpStart', '', 'JumpStart', 'Artificial Intelligence', 'inference-endpoint', 'Ready-made models to deploy or fine-tune'],
  ['aws-sagemaker-ground-truth', 'Amazon SageMaker Ground Truth', '', 'Ground Truth', 'Artificial Intelligence', 'human-step', 'Labels training data with people and with models'],
  ['aws-sagemaker-studio-lab', 'Amazon SageMaker Studio Lab', '', 'Studio Lab', 'Artificial Intelligence', 'dev-environment', 'Free notebooks for learning and trying machine learning'],
  ['aws-kendra', 'Amazon Kendra', '', 'Kendra', 'Artificial Intelligence', 'rag-db', 'Search over your documents, asked in plain language'],
  ['aws-lex', 'Amazon Lex', '', 'Lex', 'Artificial Intelligence', 'web-chat', 'Builds chat and voice bots that understand what people say'],
  ['aws-augmented-ai-a2i', 'Amazon Augmented AI (A2I)', 'Amazon A2I', 'A2I', 'Artificial Intelligence', 'human-in-the-loop', 'Sends uncertain predictions to people for review'],
  ['aws-comprehend', 'Amazon Comprehend', '', 'Comprehend', 'Artificial Intelligence', 'llm-inference', 'Finds entities, sentiment and topics in text'],
  ['aws-comprehend-medical', 'Amazon Comprehend Medical', '', 'Comprehend Medical', 'Artificial Intelligence', 'llm-inference', 'Finds medical terms and how they relate in text'],
  ['aws-textract', 'Amazon Textract', '', 'Textract', 'Artificial Intelligence', 'llm-inference', 'Reads text, forms and tables out of scanned documents'],
  ['aws-transcribe', 'Amazon Transcribe', '', 'Transcribe', 'Artificial Intelligence', 'llm-inference', 'Turns speech into text'],
  ['aws-translate', 'Amazon Translate', '', 'Translate', 'Artificial Intelligence', 'llm-inference', 'Translates text between languages'],
  ['aws-polly', 'Amazon Polly', '', 'Polly', 'Artificial Intelligence', 'llm-inference', 'Turns text into lifelike speech'],
  ['aws-rekognition', 'Amazon Rekognition', '', 'Rekognition', 'Artificial Intelligence', 'llm-inference', 'Finds objects, faces and text in images and video'],
  ['aws-personalize', 'Amazon Personalize', '', 'Personalize', 'Artificial Intelligence', 'llm-inference', 'Recommendations in real time from your own data'],
  ['aws-devops-guru', 'Amazon DevOps Guru', '', 'DevOps Guru', 'Artificial Intelligence', 'monitoring', 'Spots operational problems with machine learning and says what to fix'],
  ['aws-app-studio', 'AWS App Studio', '', 'App Studio', 'Artificial Intelligence', 'app', 'Builds business apps from a description in plain words'],
  ['aws-deep-learning-amis', 'AWS Deep Learning AMIs', '', 'Deep Learning AMIs', 'Artificial Intelligence', 'computer', 'Machine images with ML frameworks installed, for EC2'],
  ['aws-deep-learning-containers', 'AWS Deep Learning Containers', '', 'Deep Learning Containers', 'Artificial Intelligence', 'computer', 'Container images with ML frameworks installed'],
  ['aws-elemental-inference', 'AWS Elemental Inference', '', 'Elemental Inference', 'Artificial Intelligence', 'llm-inference', ''],
  ['aws-healthimaging', 'AWS HealthImaging', '', 'HealthImaging', 'Artificial Intelligence', 'storage', 'Stores and serves medical images at scale'],
  ['aws-healthlake', 'AWS HealthLake', '', 'HealthLake', 'Artificial Intelligence', 'database', 'Health records in FHIR, stored and ready to query'],
  ['aws-healthomics', 'AWS HealthOmics', '', 'HealthOmics', 'Artificial Intelligence', 'service', 'Stores and analyses genomic and other omics data'],
  ['aws-healthscribe', 'AWS HealthScribe', '', 'HealthScribe', 'Artificial Intelligence', 'llm-inference', 'Writes clinical notes from recorded patient visits'],
  ['aws-neuron', 'AWS Neuron', '', 'Neuron', 'Artificial Intelligence', 'service', 'The SDK for running models on AWS Trainium and Inferentia chips'],
  ['aws-pytorch-on-aws', 'PyTorch on AWS', '', 'PyTorch', 'Artificial Intelligence', 'service', 'The PyTorch deep-learning framework, run on AWS'],
  ['aws-tensorflow-on-aws', 'TensorFlow on AWS', '', 'TensorFlow', 'Artificial Intelligence', 'service', 'The TensorFlow deep-learning framework, run on AWS'],
  ['aws-forecast', 'Amazon Forecast', '', 'Forecast', 'Artificial Intelligence', 'llm-inference', 'Time-series forecasts from your own data'],
  ['aws-fraud-detector', 'Amazon Fraud Detector', '', 'Fraud Detector', 'Artificial Intelligence', 'decision-model', 'Flags online fraud with models trained on your data'],
  ['aws-codeguru', 'Amazon CodeGuru', '', 'CodeGuru', 'Artificial Intelligence', 'reviewer-agent', 'Automated code reviews and performance profiling'],
  ['aws-codewhisperer', 'Amazon CodeWhisperer', '', 'CodeWhisperer', 'Artificial Intelligence', 'ide', 'An AI coding companion in the editor, now part of Amazon Q Developer'],
  ['aws-lookout-for-equipment', 'Amazon Lookout for Equipment', '', 'Lookout for Equipment', 'Artificial Intelligence', 'monitoring', 'Detects abnormal machine behaviour from sensor data'],
  ['aws-lookout-for-vision', 'Amazon Lookout for Vision', '', 'Lookout for Vision', 'Artificial Intelligence', 'llm-inference', 'Spots product defects in images'],
  ['aws-monitron', 'Amazon Monitron', '', 'Monitron', 'Artificial Intelligence', 'monitoring', 'Sensors and a service that watch machines for failure'],
  ['aws-elastic-inference', 'Amazon Elastic Inference', '', 'Elastic Inference', 'Artificial Intelligence', 'computer', 'GPU acceleration attached to EC2 and SageMaker instances'],
  ['aws-deepracer', 'AWS DeepRacer', '', 'DeepRacer', 'Artificial Intelligence', 'service', 'Model cars that learn to race by reinforcement learning'],
  ['aws-panorama', 'AWS Panorama', '', 'Panorama', 'Artificial Intelligence', 'service', 'Computer vision on cameras at the edge'],
  ['aws-apache-mxnet-on-aws', 'Apache MXNet on AWS', '', 'MXNet', 'Artificial Intelligence', 'service', 'The MXNet deep-learning framework, run on AWS'],
  ['aws-opensearch-service', 'Amazon OpenSearch Service', '', 'OpenSearch Service', 'Analytics', 'database', 'Search, log analytics and vector search'],
  ['aws-kinesis-data-streams', 'Amazon Kinesis Data Streams', '', 'Kinesis Data Streams', 'Analytics', 'queue', 'A stream of records that many readers follow in order'],
  ['aws-athena', 'Amazon Athena', '', 'Athena', 'Analytics', 'database', 'SQL queries over the data in S3'],
  ['aws-glue', 'AWS Glue', '', 'Glue', 'Analytics', 'service', 'Finds, catalogues and transforms data'],
  ['aws-redshift', 'Amazon Redshift', '', 'Redshift', 'Analytics', 'database', 'A data warehouse for analytics'],
  ['aws-sagemaker', 'Amazon SageMaker', '', 'SageMaker', 'Analytics', 'service', 'One studio for data, analytics and AI'],
  ['aws-clean-rooms', 'AWS Clean Rooms', '', 'Clean Rooms', 'Analytics', 'service', 'Lets companies analyse their combined data without sharing the raw data'],
  ['aws-cloudsearch', 'Amazon CloudSearch', '', 'CloudSearch', 'Analytics', 'service', 'Managed search for a website or an application'],
  ['aws-data-exchange', 'AWS Data Exchange', '', 'Data Exchange', 'Analytics', 'service', 'Find, subscribe to and use third-party data sets'],
  ['aws-data-firehose', 'Amazon Data Firehose', '', 'Data Firehose', 'Analytics', 'queue', 'Delivers streaming data to stores and analytics services'],
  ['aws-datazone', 'Amazon DataZone', '', 'DataZone', 'Analytics', 'service', 'Catalogue, discover, share and govern data across a company'],
  ['aws-emr', 'Amazon EMR', '', 'EMR', 'Analytics', 'service', 'Runs big-data frameworks such as Spark and Hadoop on managed clusters'],
  ['aws-entity-resolution', 'AWS Entity Resolution', '', 'Entity Resolution', 'Analytics', 'service', 'Matches and links related records across data sets'],
  ['aws-finspace', 'Amazon FinSpace', '', 'FinSpace', 'Analytics', 'service', 'Data management and analytics for the financial industry'],
  ['aws-glue-databrew', 'AWS Glue DataBrew', '', 'Glue DataBrew', 'Analytics', 'service', 'Cleans and normalises data visually, without code'],
  ['aws-kinesis', 'Amazon Kinesis', '', 'Kinesis', 'Analytics', 'queue', 'Collects and processes streaming data in real time'],
  ['aws-kinesis-video-streams', 'Amazon Kinesis Video Streams', '', 'Kinesis Video Streams', 'Analytics', 'service', 'Takes in video from devices and keeps it for playback and analysis'],
  ['aws-lake-formation', 'AWS Lake Formation', '', 'Lake Formation', 'Analytics', 'service', 'Sets up a data lake and governs who may read what in it'],
  ['aws-managed-service-for-apache-flink', 'Amazon Managed Service for Apache Flink', 'Managed Service for Apache Flink', 'Managed Flink', 'Analytics', 'service', 'Processes streaming data with Apache Flink, with no cluster to manage'],
  ['aws-managed-streaming-for-apache-kafka', 'Amazon Managed Streaming for Apache Kafka', 'Amazon MSK', 'MSK', 'Analytics', 'queue', 'Managed Apache Kafka clusters for streaming data'],
  ['aws-step-functions', 'AWS Step Functions', '', 'Step Functions', 'Application Integration', 'code-step', 'A workflow of steps with retries, waits and branches'],
  ['aws-eventbridge', 'Amazon EventBridge', '', 'EventBridge', 'Application Integration', 'event-message', 'Carries events from services and apps to whatever listens for them'],
  ['aws-simple-queue-service', 'Amazon Simple Queue Service', 'Amazon SQS', 'SQS', 'Application Integration', 'queue', 'A queue of messages between services'],
  ['aws-simple-notification-service', 'Amazon Simple Notification Service', 'Amazon SNS', 'SNS', 'Application Integration', 'queue', 'Sends each message to everyone subscribed to its topic'],
  ['aws-appflow', 'Amazon AppFlow', '', 'AppFlow', 'Application Integration', 'service', 'Moves data between SaaS applications and AWS services, with no code'],
  ['aws-appsync', 'AWS AppSync', '', 'AppSync', 'Application Integration', 'gateway', 'Managed GraphQL and real-time APIs over your data sources'],
  ['aws-b2b-data-interchange', 'AWS B2B Data Interchange', '', 'B2B Data Interchange', 'Application Integration', 'service', 'Exchanges EDI documents with trading partners and turns them into JSON or XML'],
  ['aws-express-workflows', 'AWS Express Workflows', '', 'Express Workflows', 'Application Integration', 'code-step', 'Step Functions workflows for short runs at high volume'],
  ['aws-mq', 'Amazon MQ', '', 'MQ', 'Application Integration', 'queue', 'Managed message brokers: ActiveMQ and RabbitMQ'],
  ['aws-managed-workflows-for-apache-airflow', 'Amazon Managed Workflows for Apache Airflow', 'Amazon MWAA', 'MWAA', 'Application Integration', 'code-step', 'Runs Apache Airflow workflows with no servers to manage'],
  ['aws-managed-blockchain', 'Amazon Managed Blockchain', '', 'Managed Blockchain', 'Blockchain', 'service', 'Creates and runs blockchain networks and nodes'],
  ['aws-simple-email-service', 'Amazon Simple Email Service', 'Amazon SES', 'SES', 'Business Applications', 'email', 'Sends and receives email at scale'],
  ['aws-quick', 'Amazon Quick', '', 'Quick', 'Business Applications', 'always-on-agent', 'An AI workspace for questions, research, dashboards and automations'],
  ['aws-appfabric', 'AWS AppFabric', '', 'AppFabric', 'Business Applications', 'external', 'Connects SaaS applications for security and operations data'],
  ['aws-chime', 'Amazon Chime', '', 'Chime', 'Business Applications', 'voice', 'Online meetings, chat and calls'],
  ['aws-chime-sdk', 'Amazon Chime SDK', '', 'Chime SDK', 'Business Applications', 'voice', 'Building blocks for audio, video and messaging in your own app'],
  ['aws-connect', 'Amazon Connect', '', 'Connect', 'Business Applications', 'voice', 'A cloud contact centre: calls, chat and tasks for agents and customers'],
  ['aws-end-user-messaging', 'AWS End User Messaging', '', 'End User Messaging', 'Business Applications', 'sms', 'Sends SMS, push and voice messages to your users'],
  ['aws-pinpoint', 'Amazon Pinpoint', '', 'Pinpoint', 'Business Applications', 'sms', 'Customer messaging and campaigns over email, SMS and push'],
  ['aws-pinpoint-apis', 'Amazon Pinpoint APIs', '', 'Pinpoint APIs', 'Business Applications', 'sms', ''],
  ['aws-supply-chain', 'AWS Supply Chain', '', 'Supply Chain', 'Business Applications', 'external', 'Brings supply-chain data together and gives forecasts and insights'],
  ['aws-wickr', 'AWS Wickr', '', 'Wickr', 'Business Applications', 'web-chat', 'End-to-end encrypted messaging and calls'],
  ['aws-workdocs', 'Amazon WorkDocs', '', 'WorkDocs', 'Business Applications', 'storage', 'Stores, shares and reviews documents'],
  ['aws-workdocs-sdk', 'Amazon WorkDocs SDK', '', 'WorkDocs SDK', 'Business Applications', 'storage', 'Lets your own application manage the files and folders kept in WorkDocs'],
  ['aws-workmail', 'Amazon WorkMail', '', 'WorkMail', 'Business Applications', 'email', 'Managed business email and calendars'],
  ['aws-finops-agent', 'AWS FinOps Agent', '', 'FinOps Agent', 'Cloud Financial Management', 'always-on-agent', ''],
  ['aws-billing-conductor', 'AWS Billing Conductor', '', 'Billing Conductor', 'Cloud Financial Management', 'service', 'Shapes the bill you show your own customers or units, with your own rates'],
  ['aws-budgets', 'AWS Budgets', '', 'Budgets', 'Cloud Financial Management', 'budget', 'Sets cost and usage budgets and warns when they are passed'],
  ['aws-cost-and-usage-report', 'AWS Cost and Usage Report', '', 'Cost and Usage Report', 'Cloud Financial Management', 'service', 'The most detailed record of cost and usage, delivered to S3'],
  ['aws-cost-explorer', 'AWS Cost Explorer', '', 'Cost Explorer', 'Cloud Financial Management', 'service', 'Charts and forecasts of what you spend, by service and by tag'],
  ['aws-reserved-instance-reporting', 'Reserved Instance Reporting', '', 'Reserved Instance Reporting', 'Cloud Financial Management', 'service', 'Reports how well Reserved Instances are used and what they cover'],
  ['aws-savings-plans', 'Savings Plans', '', 'Savings Plans', 'Cloud Financial Management', 'service', 'Lower prices in return for a commitment to steady usage'],
  ['aws-lambda', 'AWS Lambda', '', 'Lambda', 'Compute', 'function', 'Runs your code when something calls it, with no server to manage'],
  ['aws-ec2', 'Amazon EC2', '', 'EC2', 'Compute', 'computer', 'Virtual machines, rented by the second'],
  ['aws-app-runner', 'AWS App Runner', '', 'App Runner', 'Compute', 'service', 'Runs a web app or API from source or a container, with no servers to manage'],
  ['aws-batch', 'AWS Batch', '', 'Batch', 'Compute', 'automation', 'Runs batch jobs at any scale on managed compute'],
  ['aws-bottlerocket', 'Bottlerocket', '', 'Bottlerocket', 'Compute', 'service', 'A small Linux made to run containers'],
  ['aws-dcv', 'Amazon DCV', '', 'DCV', 'Compute', 'service', 'A remote display protocol for desktops and application streaming'],
  ['aws-ec2-auto-scaling', 'Amazon EC2 Auto Scaling', '', 'EC2 Auto Scaling', 'Compute', 'service', 'Adds and removes EC2 instances as load changes'],
  ['aws-ec2-image-builder', 'Amazon EC2 Image Builder', '', 'EC2 Image Builder', 'Compute', 'build', 'Builds, tests and distributes machine and container images'],
  ['aws-elastic-beanstalk', 'AWS Elastic Beanstalk', '', 'Elastic Beanstalk', 'Compute', 'service', 'Deploys and scales web apps: you bring the code, it runs the servers'],
  ['aws-elastic-fabric-adapter', 'Elastic Fabric Adapter', '', 'Elastic Fabric Adapter', 'Compute', 'service', 'A network interface for EC2 that HPC and machine-learning jobs talk fast over'],
  ['aws-elastic-vmware-service', 'Amazon Elastic VMware Service', '', 'Elastic VMware Service', 'Compute', 'computer', 'Runs VMware Cloud Foundation inside your VPC'],
  ['aws-lightsail', 'Amazon Lightsail', '', 'Lightsail', 'Compute', 'computer', 'Simple virtual servers, storage and databases at a fixed monthly price'],
  ['aws-lightsail-for-research', 'Amazon Lightsail for Research', '', 'Lightsail for Research', 'Compute', 'computer', 'Ready-made research desktops such as RStudio and JupyterLab'],
  ['aws-local-zones', 'AWS Local Zones', '', 'Local Zones', 'Compute', 'service', 'AWS compute and storage placed close to a large city'],
  ['aws-nitro-enclaves', 'AWS Nitro Enclaves', '', 'Nitro Enclaves', 'Compute', 'service', 'Isolated compute inside an EC2 instance for highly sensitive data'],
  ['aws-outposts-family', 'AWS Outposts family', '', 'Outposts family', 'Compute', 'computer', 'AWS hardware and services run in your own data centre'],
  ['aws-outposts-rack', 'AWS Outposts rack', '', 'Outposts rack', 'Compute', 'computer', 'A full rack of AWS hardware in your own data centre'],
  ['aws-outposts-servers', 'AWS Outposts servers', '', 'Outposts servers', 'Compute', 'computer', 'AWS servers for a site with little room'],
  ['aws-parallel-computing-service', 'AWS Parallel Computing Service', '', 'Parallel Computing Service', 'Compute', 'computer', 'Managed HPC clusters with the Slurm scheduler'],
  ['aws-parallel-cluster', 'AWS ParallelCluster', '', 'ParallelCluster', 'Compute', 'computer', 'An open-source tool that deploys and manages HPC clusters'],
  ['aws-serverless-application-repository', 'AWS Serverless Application Repository', 'AWS SAR', 'SAR', 'Compute', 'artifact-registry', 'Find, deploy and publish ready-made serverless applications'],
  ['aws-simspace-weaver', 'AWS SimSpace Weaver', '', 'SimSpace Weaver', 'Compute', 'service', 'Runs large spatial simulations across many instances'],
  ['aws-wavelength', 'AWS Wavelength', '', 'Wavelength', 'Compute', 'service', 'AWS compute at the edge of 5G networks'],
  ['aws-elastic-container-service', 'Amazon Elastic Container Service', 'Amazon ECS', 'ECS', 'Containers', 'service', 'Runs containers as services and as one-off tasks'],
  ['aws-elastic-kubernetes-service', 'Amazon Elastic Kubernetes Service', 'Amazon EKS', 'EKS', 'Containers', 'service', 'Managed Kubernetes clusters'],
  ['aws-fargate', 'AWS Fargate', '', 'Fargate', 'Containers', 'computer', 'Runs containers with no servers of your own to manage'],
  ['aws-elastic-container-registry', 'Amazon Elastic Container Registry', 'Amazon ECR', 'ECR', 'Containers', 'artifact-registry', 'Keeps container images, versioned and scanned'],
  ['aws-ecs-anywhere', 'Amazon ECS Anywhere', '', 'ECS Anywhere', 'Containers', 'service', 'Runs ECS tasks on your own servers'],
  ['aws-eks-anywhere', 'Amazon EKS Anywhere', '', 'EKS Anywhere', 'Containers', 'service', 'Runs Kubernetes clusters in your own data centre, as EKS does'],
  ['aws-eks-distro', 'Amazon EKS Distro', '', 'EKS Distro', 'Containers', 'service', 'The Kubernetes distribution that EKS itself runs'],
  ['aws-red-hat-openshift-service-on-aws', 'Red Hat OpenShift Service on AWS', '', 'ROSA', 'Containers', 'service', 'Managed Red Hat OpenShift clusters on AWS'],
  ['aws-activate', 'AWS Activate', '', 'Activate', 'Customer Enablement', 'external', 'Credits, training and support for startups'],
  ['aws-iq', 'AWS IQ', '', 'IQ', 'Customer Enablement', 'external', 'Finds AWS-certified freelancers for a project'],
  ['aws-managed-services', 'AWS Managed Services', '', 'Managed Services', 'Customer Enablement', 'external', 'AWS operates your infrastructure for you'],
  ['aws-professional-services', 'AWS Professional Services', '', 'Professional Services', 'Customer Enablement', 'external', 'AWS’s own consultants for a migration or a project'],
  ['aws-repost', 'AWS re:Post', '', 're:Post', 'Customer Enablement', 'external', 'Questions and answers about AWS from its community'],
  ['aws-repost-private', 'AWS re:Post Private', '', 're:Post Private', 'Customer Enablement', 'external', 'A private re:Post for one company’s own questions and answers'],
  ['aws-support', 'AWS Support', '', 'Support', 'Customer Enablement', 'external', 'Technical support plans and cases'],
  ['aws-training-certification', 'AWS Training and Certification', '', 'Training and Certification', 'Customer Enablement', 'external', 'Courses and certifications in AWS'],
  ['aws-dynamodb', 'Amazon DynamoDB', '', 'DynamoDB', 'Databases', 'database', 'A fast key-value and document database'],
  ['aws-aurora', 'Amazon Aurora', '', 'Aurora', 'Databases', 'database', 'A relational database that speaks MySQL and PostgreSQL'],
  ['aws-rds', 'Amazon RDS', '', 'RDS', 'Databases', 'database', 'Managed relational databases'],
  ['aws-elasticache', 'Amazon ElastiCache', '', 'ElastiCache', 'Databases', 'cache', 'An in-memory cache: Valkey, Redis OSS or Memcached'],
  ['aws-database-migration-service', 'AWS Database Migration Service', 'AWS DMS', 'DMS', 'Databases', 'service', 'Moves databases to AWS while the source stays in use'],
  ['aws-documentdb', 'Amazon DocumentDB', '', 'DocumentDB', 'Databases', 'database', 'A managed document database, compatible with MongoDB'],
  ['aws-keyspaces', 'Amazon Keyspaces', '', 'Keyspaces', 'Databases', 'database', 'A managed wide-column database, compatible with Apache Cassandra'],
  ['aws-memorydb', 'Amazon MemoryDB', '', 'MemoryDB', 'Databases', 'cache', 'A durable in-memory database, compatible with Redis and Valkey'],
  ['aws-neptune', 'Amazon Neptune', '', 'Neptune', 'Databases', 'database', 'A managed graph database'],
  ['aws-oracle-database-at-aws', 'Oracle Database at AWS', '', 'Oracle Database at AWS', 'Databases', 'database', 'Oracle Exadata and Autonomous Database run inside AWS data centres'],
  ['aws-timestream', 'Amazon Timestream', '', 'Timestream', 'Databases', 'database', 'A database for time-series data'],
  ['aws-codebuild', 'AWS CodeBuild', '', 'CodeBuild', 'Developer Tools', 'build', 'Builds and tests code'],
  ['aws-codedeploy', 'AWS CodeDeploy', '', 'CodeDeploy', 'Developer Tools', 'deploy', 'Deploys code to EC2, Lambda and ECS'],
  ['aws-x-ray', 'AWS X-Ray', '', 'X-Ray', 'Developer Tools', 'traces', 'Traces a request across the services it passes through'],
  ['aws-cloud-development-kit', 'AWS Cloud Development Kit', 'AWS CDK', 'CDK', 'Developer Tools', 'service', 'Defines cloud infrastructure in a programming language'],
  ['aws-command-line-interface', 'AWS Command Line Interface', 'AWS CLI', 'CLI', 'Developer Tools', 'service', 'Controls AWS services from a terminal'],
  ['aws-cloud-control-api', 'AWS Cloud Control API', '', 'Cloud Control API', 'Developer Tools', 'service', 'One API to create, read, update and delete resources of many services'],
  ['aws-cloud9', 'AWS Cloud9', '', 'Cloud9', 'Developer Tools', 'dev-environment', 'A code editor in the browser, with a terminal'],
  ['aws-cloudshell', 'AWS CloudShell', '', 'CloudShell', 'Developer Tools', 'dev-environment', 'A shell in the browser, signed in to your account'],
  ['aws-codeartifact', 'AWS CodeArtifact', '', 'CodeArtifact', 'Developer Tools', 'artifact-registry', 'A repository for software packages: npm, Maven, PyPI and more'],
  ['aws-codecatalyst', 'Amazon CodeCatalyst', '', 'CodeCatalyst', 'Developer Tools', 'cicd-system', 'One place to plan, build, test and deploy a project'],
  ['aws-codecommit', 'AWS CodeCommit', '', 'CodeCommit', 'Developer Tools', 'source-control', 'Managed private Git repositories'],
  ['aws-corretto', 'Amazon Corretto', '', 'Corretto', 'Developer Tools', 'service', 'Amazon’s free distribution of OpenJDK'],
  ['aws-fault-injection-service', 'AWS Fault Injection Service', 'AWS FIS', 'FIS', 'Developer Tools', 'service', 'Runs chaos experiments: injects faults to see how a system holds up'],
  ['aws-infrastructure-composer', 'AWS Infrastructure Composer', '', 'Infrastructure Composer', 'Developer Tools', 'service', 'Draws an application’s infrastructure and writes it as code'],
  ['aws-tools-and-sdks', 'AWS Tools and SDKs', '', 'Tools and SDKs', 'Developer Tools', 'service', 'Libraries and tools for calling AWS from your language'],
  ['aws-workspaces', 'Amazon WorkSpaces', '', 'WorkSpaces', 'End User Computing', 'computer', 'Managed virtual desktops'],
  ['aws-amplify', 'AWS Amplify', '', 'Amplify', 'Front-End Web & Mobile', 'client', 'Builds and hosts web and mobile apps with a managed backend'],
  ['aws-device-farm', 'AWS Device Farm', '', 'Device Farm', 'Front-End Web & Mobile', 'e2e-tests', 'Tests apps on real phones, tablets and browsers'],
  ['aws-location-service', 'Amazon Location Service', '', 'Location Service', 'Front-End Web & Mobile', 'service', 'Maps, places, routes and tracking for an application'],
  ['aws-gamelift-servers', 'Amazon GameLift Servers', '', 'GameLift Servers', 'Games', 'service', 'Hosts and scales dedicated servers for multiplayer games'],
  ['aws-gamelift-streams', 'Amazon GameLift Streams', '', 'GameLift Streams', 'Games', 'service', 'Streams games to players’ devices from the cloud'],
  ['aws-open-3d-engine', 'Open 3D Engine', '', 'Open 3D Engine', 'Games', 'service', 'An open-source 3D engine for games and simulations'],
  ['aws-freertos', 'FreeRTOS', '', 'FreeRTOS', 'Internet of Things', 'service', 'A real-time operating system for microcontrollers'],
  ['aws-iot-core', 'AWS IoT Core', '', 'IoT Core', 'Internet of Things', 'event-message', 'Connects devices to the cloud and routes their messages'],
  ['aws-iot-device-defender', 'AWS IoT Device Defender', '', 'IoT Device Defender', 'Internet of Things', 'service', 'Audits and monitors the security of a fleet of devices'],
  ['aws-iot-device-management', 'AWS IoT Device Management', '', 'IoT Device Management', 'Internet of Things', 'service', 'Registers, organises and updates devices at scale'],
  ['aws-iot-events', 'AWS IoT Events', '', 'IoT Events', 'Internet of Things', 'event-message', 'Detects events in device data and responds to them'],
  ['aws-iot-expresslink', 'AWS IoT ExpressLink', '', 'IoT ExpressLink', 'Internet of Things', 'service', 'Hardware modules that connect a device to AWS IoT out of the box'],
  ['aws-iot-fleetwise', 'AWS IoT FleetWise', '', 'IoT FleetWise', 'Internet of Things', 'service', 'Collects vehicle data and sends it to the cloud'],
  ['aws-iot-greengrass', 'AWS IoT Greengrass', '', 'IoT Greengrass', 'Internet of Things', 'service', 'Runs code and manages software on edge devices'],
  ['aws-iot-sitewise', 'AWS IoT SiteWise', '', 'IoT SiteWise', 'Internet of Things', 'service', 'Collects and models data from industrial equipment'],
  ['aws-iot-twinmaker', 'AWS IoT TwinMaker', '', 'IoT TwinMaker', 'Internet of Things', 'service', 'Builds digital twins of buildings, factories and equipment'],
  ['aws-cloudwatch', 'Amazon CloudWatch', '', 'CloudWatch', 'Management Tools', 'monitoring', 'Metrics, logs and alarms'],
  ['aws-cloudtrail', 'AWS CloudTrail', '', 'CloudTrail', 'Management Tools', 'audit-log', 'A record of every API call in the account'],
  ['aws-cloudformation', 'AWS CloudFormation', '', 'CloudFormation', 'Management Tools', 'deploy', 'Infrastructure written as templates and deployed as stacks'],
  ['aws-systems-manager', 'AWS Systems Manager', '', 'Systems Manager', 'Management Tools', 'automation', 'Operates fleets: parameters, patches, sessions and runbooks'],
  ['aws-devops-agent', 'AWS DevOps Agent', '', 'DevOps Agent', 'Management Tools', 'always-on-agent', 'An agent that investigates incidents and proposes fixes'],
  ['aws-distro-for-opentelemetry', 'AWS Distro for OpenTelemetry', '', 'ADOT', 'Management Tools', 'traces', 'AWS’s supported build of OpenTelemetry for traces and metrics'],
  ['aws-appconfig', 'AWS AppConfig', '', 'AppConfig', 'Management Tools', 'feature-flag', 'Feature flags and configuration, rolled out safely'],
  ['aws-application-auto-scaling', 'AWS Application Auto Scaling', '', 'Application Auto Scaling', 'Management Tools', 'service', 'Scales resources beyond EC2, such as ECS tasks and DynamoDB tables'],
  ['aws-auto-scaling', 'AWS Auto Scaling', '', 'Auto Scaling', 'Management Tools', 'service', 'Scaling plans across several services from one place'],
  ['aws-backint-agent', 'AWS Backint Agent', '', 'Backint Agent', 'Management Tools', 'service', 'Backs up SAP HANA databases to S3'],
  ['aws-chatbot', 'AWS Chatbot', '', 'Chatbot', 'Management Tools', 'web-chat', 'Sends alerts to Slack and Teams and runs commands from there'],
  ['aws-compute-optimizer', 'AWS Compute Optimizer', '', 'Compute Optimizer', 'Management Tools', 'service', 'Recommends the right size of compute from how it is used'],
  ['aws-config', 'AWS Config', '', 'Config', 'Management Tools', 'service', 'Records how resources are configured and checks them against rules'],
  ['aws-console-mobile-application', 'AWS Console Mobile Application', '', 'Console Mobile Application', 'Management Tools', 'service', 'The AWS console on a phone'],
  ['aws-control-tower', 'AWS Control Tower', '', 'Control Tower', 'Management Tools', 'service', 'Sets up and governs an environment of many accounts'],
  ['aws-health-dashboard', 'AWS Health Dashboard', '', 'Health Dashboard', 'Management Tools', 'monitoring', 'Shows the health of AWS services and events that touch your account'],
  ['aws-launch-wizard', 'AWS Launch Wizard', '', 'Launch Wizard', 'Management Tools', 'service', 'Guided deployment of enterprise software such as SAP and SQL Server'],
  ['aws-license-manager', 'AWS License Manager', '', 'License Manager', 'Management Tools', 'service', 'Tracks and controls software licences'],
  ['aws-managed-grafana', 'Amazon Managed Grafana', '', 'Managed Grafana', 'Management Tools', 'monitoring', 'Managed Grafana dashboards for metrics, logs and traces'],
  ['aws-managed-service-for-prometheus', 'Amazon Managed Service for Prometheus', 'Managed Service for Prometheus', 'Managed Service for Prometheus', 'Management Tools', 'monitoring', 'Managed Prometheus-compatible monitoring for containers'],
  ['aws-management-console', 'AWS Management Console', '', 'Management Console', 'Management Tools', 'service', 'The web interface for managing AWS'],
  ['aws-organizations', 'AWS Organizations', '', 'Organizations', 'Management Tools', 'service', 'Groups accounts and applies policies and billing across them'],
  ['aws-partner-central', 'AWS Partner Central', '', 'Partner Central', 'Management Tools', 'service', 'Where AWS partners manage their partnership'],
  ['aws-proton', 'AWS Proton', '', 'Proton', 'Management Tools', 'deploy', 'Templates by which platform teams provision infrastructure and deploy services'],
  ['aws-resilience-hub', 'AWS Resilience Hub', '', 'Resilience Hub', 'Management Tools', 'service', 'Assesses and tracks how resilient an application is'],
  ['aws-resource-explorer', 'AWS Resource Explorer', '', 'Resource Explorer', 'Management Tools', 'service', 'Searches for resources across Regions and accounts'],
  ['aws-service-catalog', 'AWS Service Catalog', '', 'Service Catalog', 'Management Tools', 'deploy', 'A catalogue of approved products that teams may launch'],
  ['aws-service-management-connector', 'AWS Service Management Connector', 'Service Management Connector', 'Service Management Connector', 'Management Tools', 'service', 'Brings AWS products and operations into ServiceNow and Jira'],
  ['aws-sustainability', 'AWS Sustainability', '', 'Sustainability', 'Management Tools', 'service', ''],
  ['aws-telco-network-builder', 'AWS Telco Network Builder', '', 'Telco Network Builder', 'Management Tools', 'service', 'Deploys and manages telecom networks on AWS'],
  ['aws-trusted-advisor', 'AWS Trusted Advisor', '', 'Trusted Advisor', 'Management Tools', 'service', 'Checks an account against best practices for cost, security and limits'],
  ['aws-user-notifications', 'AWS User Notifications', '', 'User Notifications', 'Management Tools', 'service', 'One place to set up and read notifications from AWS services'],
  ['aws-well-architected-tool', 'AWS Well Architected Tool', '', 'Well Architected Tool', 'Management Tools', 'service', 'Reviews a workload against AWS’s architecture best practices'],
  ['aws-deadline-cloud', 'AWS Deadline Cloud', '', 'Deadline Cloud', 'Media Services', 'service', 'A managed render farm for visual effects and animation'],
  ['aws-elemental-appliances-software', 'AWS Elemental Appliances & Software', '', 'Elemental Appliances & Software', 'Media Services', 'service', 'On-premises video processing hardware and software'],
  ['aws-elemental-conductor', 'AWS Elemental Conductor', '', 'Elemental Conductor', 'Media Services', 'service', 'Manages clusters of AWS Elemental Live and Server nodes from one place'],
  ['aws-elemental-delta', 'AWS Elemental Delta', '', 'Elemental Delta', 'Media Services', 'service', 'On-premises packaging and origin for live and on-demand video'],
  ['aws-elemental-link', 'AWS Elemental Link', '', 'Elemental Link', 'Media Services', 'service', 'A device that sends live video from a camera to MediaLive'],
  ['aws-elemental-live', 'AWS Elemental Live', '', 'Elemental Live', 'Media Services', 'service', 'On-premises encoding of live video'],
  ['aws-elemental-mediaconnect', 'AWS Elemental MediaConnect', '', 'Elemental MediaConnect', 'Media Services', 'service', 'Transports live video reliably into and across the cloud'],
  ['aws-elemental-mediaconvert', 'AWS Elemental MediaConvert', '', 'Elemental MediaConvert', 'Media Services', 'service', 'Converts video files into the formats devices play'],
  ['aws-elemental-medialive', 'AWS Elemental MediaLive', '', 'Elemental MediaLive', 'Media Services', 'service', 'Encodes live video for broadcast and streaming'],
  ['aws-elemental-mediapackage', 'AWS Elemental MediaPackage', '', 'Elemental MediaPackage', 'Media Services', 'service', 'Prepares and protects video for delivery to players'],
  ['aws-elemental-mediastore', 'AWS Elemental MediaStore', '', 'Elemental MediaStore', 'Media Services', 'service', 'Storage made for live video'],
  ['aws-elemental-mediatailor', 'AWS Elemental MediaTailor', '', 'Elemental MediaTailor', 'Media Services', 'service', 'Inserts ads into video streams and assembles channels'],
  ['aws-elemental-server', 'AWS Elemental Server', '', 'Elemental Server', 'Media Services', 'service', 'On-premises conversion of video files'],
  ['aws-interactive-video-service', 'Amazon Interactive Video Service', 'Amazon IVS', 'IVS', 'Media Services', 'service', 'Managed live streaming with low delay for interactive apps'],
  ['aws-thinkbox-deadline', 'AWS Thinkbox Deadline', '', 'Thinkbox Deadline', 'Media Services', 'service', 'Manages a render farm, on your own machines or in the cloud'],
  ['aws-thinkbox-frost', 'AWS Thinkbox Frost', '', 'Thinkbox Frost', 'Media Services', 'service', 'Makes a mesh out of particles, for 3ds Max'],
  ['aws-thinkbox-krakatoa', 'AWS Thinkbox Krakatoa', '', 'Thinkbox Krakatoa', 'Media Services', 'service', 'Renders large volumes of particles'],
  ['aws-thinkbox-stoke', 'AWS Thinkbox Stoke', '', 'Thinkbox Stoke', 'Media Services', 'service', 'Simulates particles and fields, for 3ds Max'],
  ['aws-thinkbox-xmesh', 'AWS Thinkbox XMesh', '', 'Thinkbox XMesh', 'Media Services', 'service', 'Caches animated geometry as files, for 3ds Max, Maya and Nuke'],
  ['aws-transform', 'AWS Transform', '', 'Transform', 'Migration & Modernization', 'always-on-agent', 'Agents that modernise mainframe, VMware and .NET workloads'],
  ['aws-application-discovery-service', 'AWS Application Discovery Service', '', 'Application Discovery Service', 'Migration & Modernization', 'service', 'Collects data about on-premises servers to plan a migration'],
  ['aws-data-transfer-terminal', 'AWS Data Transfer Terminal', '', 'Data Transfer Terminal', 'Migration & Modernization', 'service', 'A place to bring your storage devices and upload their data fast'],
  ['aws-datasync', 'AWS DataSync', '', 'DataSync', 'Migration & Modernization', 'service', 'Copies data between on-premises storage and AWS, and between AWS stores'],
  ['aws-mainframe-modernization', 'AWS Mainframe Modernization', '', 'Mainframe Modernization', 'Migration & Modernization', 'service', 'Migrates and runs mainframe applications on AWS'],
  ['aws-application-migration-service', 'AWS Application Migration Service', 'AWS MGN', 'MGN', 'Migration & Modernization', 'service', 'Moves servers to AWS by replicating them as they run'],
  ['aws-migration-evaluator', 'AWS Migration Evaluator', '', 'Migration Evaluator', 'Migration & Modernization', 'service', 'Builds the business case for a migration from your own usage data'],
  ['aws-transfer-family', 'AWS Transfer Family', '', 'Transfer Family', 'Migration & Modernization', 'service', 'Managed SFTP, FTPS and FTP into and out of S3 and EFS'],
  ['aws-api-gateway', 'Amazon API Gateway', '', 'API Gateway', 'Networking & Content Delivery', 'gateway', 'The front door for APIs: REST, HTTP and WebSocket'],
  ['aws-cloudfront', 'Amazon CloudFront', '', 'CloudFront', 'Networking & Content Delivery', 'gateway', 'A content delivery network in front of your apps and files'],
  ['aws-route-53', 'Amazon Route 53', '', 'Route 53', 'Networking & Content Delivery', 'gateway', 'DNS and domain names'],
  ['aws-elastic-load-balancing', 'Elastic Load Balancing', '', 'ELB', 'Networking & Content Delivery', 'gateway', 'Spreads incoming traffic across targets'],
  ['aws-virtual-private-cloud', 'Amazon Virtual Private Cloud', 'Amazon VPC', 'VPC', 'Networking & Content Delivery', 'service', 'A private network of your own in the cloud'],
  ['aws-app-mesh', 'AWS App Mesh', '', 'App Mesh', 'Networking & Content Delivery', 'service', 'A service mesh that controls how services talk to each other'],
  ['aws-application-recovery-controller', 'Amazon Application Recovery Controller', '', 'Application Recovery Controller', 'Networking & Content Delivery', 'service', 'Checks readiness and shifts traffic to recover from a failure'],
  ['aws-client-vpn', 'AWS Client VPN', '', 'Client VPN', 'Networking & Content Delivery', 'service', 'A managed VPN for people to reach your networks'],
  ['aws-cloud-map', 'AWS Cloud Map', '', 'Cloud Map', 'Networking & Content Delivery', 'service', 'A registry where services find each other by name'],
  ['aws-cloud-wan', 'AWS Cloud WAN', '', 'Cloud WAN', 'Networking & Content Delivery', 'service', 'Builds and runs a global network across Regions and sites'],
  ['aws-direct-connect', 'AWS Direct Connect', '', 'Direct Connect', 'Networking & Content Delivery', 'service', 'A private line from your network to AWS'],
  ['aws-global-accelerator', 'AWS Global Accelerator', '', 'Global Accelerator', 'Networking & Content Delivery', 'gateway', 'Routes users over AWS’s network to the nearest healthy endpoint'],
  ['aws-interconnect', 'AWS Interconnect', '', 'Interconnect', 'Networking & Content Delivery', 'service', 'Private, managed connections between AWS and other clouds'],
  ['aws-privatelink', 'AWS PrivateLink', '', 'PrivateLink', 'Networking & Content Delivery', 'service', 'Reaches services privately, without crossing the internet'],
  ['aws-rtb-fabric', 'AWS RTB Fabric', '', 'RTB Fabric', 'Networking & Content Delivery', 'service', 'A private network for real-time bidding between ad-tech companies'],
  ['aws-site-to-site-vpn', 'AWS Site-to-Site VPN', '', 'Site-to-Site VPN', 'Networking & Content Delivery', 'service', 'Encrypted tunnels between your network and your VPCs'],
  ['aws-transit-gateway', 'AWS Transit Gateway', '', 'Transit Gateway', 'Networking & Content Delivery', 'service', 'A hub that connects VPCs and on-premises networks'],
  ['aws-verified-access', 'AWS Verified Access', '', 'Verified Access', 'Networking & Content Delivery', 'gateway', 'Lets people reach company apps without a VPN, checked request by request'],
  ['aws-vpc-lattice', 'Amazon VPC Lattice', '', 'VPC Lattice', 'Networking & Content Delivery', 'service', 'Connects, secures and monitors services across VPCs and accounts'],
  ['aws-braket', 'Amazon Braket', '', 'Braket', 'Quantum Technologies', 'service', 'Runs quantum algorithms on simulators and on quantum computers'],
  ['aws-ground-station', 'AWS Ground Station', '', 'Ground Station', 'Satellite', 'service', 'Controls satellites and receives their data through managed antennas'],
  ['aws-identity-and-access-management', 'AWS Identity and Access Management', 'AWS IAM', 'IAM', 'Security & Identity', 'access-policy', 'Who may do what: users, roles and policies'],
  ['aws-cognito', 'Amazon Cognito', '', 'Cognito', 'Security & Identity', 'access-policy', 'Sign-up, sign-in and tokens for the users of your app'],
  ['aws-secrets-manager', 'AWS Secrets Manager', '', 'Secrets Manager', 'Security & Identity', 'credential-vault', 'Keeps secrets and rotates them'],
  ['aws-key-management-service', 'AWS Key Management Service', 'AWS KMS', 'KMS', 'Security & Identity', 'credential-vault', 'Creates and controls encryption keys'],
  ['aws-waf', 'AWS WAF', '', 'WAF', 'Security & Identity', 'egress-gateway', 'Filters web requests by rules before they reach your app'],
  ['aws-continuum-code-vulnerabilities', 'AWS Continuum for code vulnerabilities', '', 'Continuum for code vulnerabilities', 'Security & Identity', 'always-on-agent', 'Finds vulnerabilities in your own code and opens pull requests with fixes'],
  ['aws-security-agent', 'AWS Continuum for penetration testing', '', 'Continuum for penetration testing', 'Security & Identity', 'always-on-agent', 'Runs penetration tests on your apps and reports proven weaknesses with fixes'],
  ['aws-continuum-software-supply-chain', 'AWS Continuum for software supply chain', '', 'Continuum for software supply chain', 'Security & Identity', 'always-on-agent', 'Checks open-source packages before install and blocks harmful versions'],
  ['aws-continuum-agents', 'AWS Continuum for agents', '', 'Continuum for agents', 'Security & Identity', 'always-on-agent', 'Finds the AI agents that run in your clouds and flags those with too much access'],
  ['aws-continuum-threats', 'AWS Continuum for threats', '', 'Continuum for threats', 'Security & Identity', 'always-on-agent', 'Detects and investigates threats in production and can ask a person before it acts'],
  ['aws-continuum-web-app', 'AWS Continuum web app', '', 'Continuum web app', 'Security & Identity', 'agent-console', 'One place to chat with Continuum, look into what it found and manage fixes'],
  ['aws-certificate-manager', 'AWS Certificate Manager', '', 'ACM', 'Security & Identity', 'credential-vault', 'Issues and renews TLS certificates for your services'],
  ['aws-artifact', 'AWS Artifact', '', 'Artifact', 'Security & Identity', 'audit-log', 'AWS’s compliance reports and agreements, on demand'],
  ['aws-audit-manager', 'AWS Audit Manager', '', 'Audit Manager', 'Security & Identity', 'audit-log', 'Collects evidence for audits, continuously'],
  ['aws-cloud-directory', 'Amazon Cloud Directory', '', 'Cloud Directory', 'Security & Identity', 'access-policy', 'A directory for data with many hierarchies'],
  ['aws-cloudhsm', 'AWS CloudHSM', '', 'CloudHSM', 'Security & Identity', 'credential-vault', 'Hardware security modules of your own in the cloud'],
  ['aws-detective', 'Amazon Detective', '', 'Detective', 'Security & Identity', 'security-scan', 'Investigates security findings by linking the related activity'],
  ['aws-directory-service', 'AWS Directory Service', '', 'Directory Service', 'Security & Identity', 'access-policy', 'Managed Microsoft Active Directory'],
  ['aws-firewall-manager', 'AWS Firewall Manager', '', 'Firewall Manager', 'Security & Identity', 'egress-gateway', 'Sets firewall rules across accounts from one place'],
  ['aws-guardduty', 'Amazon GuardDuty', '', 'GuardDuty', 'Security & Identity', 'security-scan', 'Detects threats from logs and activity in your accounts'],
  ['aws-iam-identity-center', 'AWS IAM Identity Center', '', 'IAM Identity Center', 'Security & Identity', 'access-policy', 'Single sign-on for people across accounts and applications'],
  ['aws-inspector', 'Amazon Inspector', '', 'Inspector', 'Security & Identity', 'security-scan', 'Scans workloads for software vulnerabilities and exposure'],
  ['aws-macie', 'Amazon Macie', '', 'Macie', 'Security & Identity', 'security-scan', 'Finds sensitive data in S3'],
  ['aws-network-firewall', 'AWS Network Firewall', '', 'Network Firewall', 'Security & Identity', 'egress-gateway', 'A managed firewall for the traffic of a VPC'],
  ['aws-payment-cryptography', 'AWS Payment Cryptography', '', 'Payment Cryptography', 'Security & Identity', 'credential-vault', 'Cryptographic operations and keys for card payments'],
  ['aws-private-certificate-authority', 'AWS Private Certificate Authority', '', 'Private Certificate Authority', 'Security & Identity', 'credential-vault', 'A private certificate authority of your own'],
  ['aws-resource-access-manager', 'AWS Resource Access Manager', 'AWS RAM', 'RAM', 'Security & Identity', 'access-policy', 'Shares resources across accounts'],
  ['aws-security-hub', 'AWS Security Hub', '', 'Security Hub', 'Security & Identity', 'security-scan', 'Gathers security findings and checks from across your accounts'],
  ['aws-security-incident-response', 'AWS Security Incident Response', '', 'Security Incident Response', 'Security & Identity', 'service', 'Helps prepare for, respond to and recover from security incidents'],
  ['aws-security-lake', 'Amazon Security Lake', '', 'Security Lake', 'Security & Identity', 'audit-log', 'Brings security logs into one data lake in an open format'],
  ['aws-shield', 'AWS Shield', '', 'Shield', 'Security & Identity', 'egress-gateway', 'Protection against DDoS attacks'],
  ['aws-signer', 'AWS Signer', '', 'Signer', 'Security & Identity', 'credential-vault', 'Signs code so that what runs can be trusted'],
  ['aws-verified-permissions', 'Amazon Verified Permissions', '', 'Verified Permissions', 'Security & Identity', 'access-policy', 'Fine-grained permissions for your own application, written as policies'],
  ['aws-simple-storage-service', 'Amazon Simple Storage Service', 'Amazon S3', 'S3', 'Storage', 'storage', 'Object storage: buckets of files of any size'],
  ['aws-backup', 'AWS Backup', '', 'Backup', 'Storage', 'service', 'Central, policy-based backups across services'],
  ['aws-elastic-disaster-recovery', 'AWS Elastic Disaster Recovery', 'AWS DRS', 'DRS', 'Storage', 'service', 'Recovers servers into AWS after a disaster, from continuous replication'],
  ['aws-elastic-block-store', 'Amazon Elastic Block Store', 'Amazon EBS', 'EBS', 'Storage', 'storage', 'Block storage volumes for EC2 instances'],
  ['aws-efs', 'Amazon EFS', '', 'EFS', 'Storage', 'storage', 'A shared file system that grows and shrinks by itself'],
  ['aws-file-cache', 'Amazon File Cache', '', 'File Cache', 'Storage', 'storage', 'A fast cache in front of file and object stores'],
  ['aws-fsx', 'Amazon FSx', '', 'FSx', 'Storage', 'storage', 'Managed file systems: Windows, Lustre, NetApp ONTAP and OpenZFS'],
  ['aws-fsx-for-lustre', 'Amazon FSx for Lustre', '', 'FSx for Lustre', 'Storage', 'storage', 'A fast file system for compute-heavy workloads'],
  ['aws-fsx-for-netapp-ontap', 'Amazon FSx for NetApp ONTAP', '', 'FSx for NetApp ONTAP', 'Storage', 'storage', 'Managed NetApp ONTAP file storage'],
  ['aws-fsx-for-openzfs', 'Amazon FSx for OpenZFS', '', 'FSx for OpenZFS', 'Storage', 'storage', 'Managed OpenZFS file storage'],
  ['aws-fsx-for-wfs', 'Amazon FSx for Windows File Server', '', 'FSx for Windows File Server', 'Storage', 'storage', 'Managed Windows file shares'],
  ['aws-simple-storage-service-glacier', 'Amazon Simple Storage Service Glacier', 'Amazon S3 Glacier', 'S3 Glacier', 'Storage', 'storage', 'Low-cost archive storage for data that is rarely read'],
  ['aws-s3-on-outposts', 'Amazon S3 on Outposts', '', 'S3 on Outposts', 'Storage', 'storage', 'S3 object storage on an Outpost in your own data centre'],
  ['aws-snowball', 'AWS Snowball', '', 'Snowball', 'Storage', 'storage', 'A rugged device that ships large amounts of data to and from AWS'],
  ['aws-snowball-edge', 'AWS Snowball Edge', '', 'Snowball Edge', 'Storage', 'storage', 'A Snowball with compute, for work at the edge'],
  ['aws-storage-gateway', 'AWS Storage Gateway', '', 'Storage Gateway', 'Storage', 'storage', 'Gives on-premises applications cloud storage as files, volumes or tapes'],
  ['aws-marketplace', 'AWS Marketplace', '', 'Marketplace', 'General Icons', 'external', 'A catalogue of third-party software, data and services to buy'],
]
