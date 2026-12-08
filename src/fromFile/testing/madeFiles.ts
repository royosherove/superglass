import { fixtureText } from '../fixtures/read'

/**
 * For tests alone: thirty-eight MADE-UP files, as people write them, that the rule for a secret is held against.
 * Twenty hold one secret each and eighteen hold none. Every value is invented for these tests and is nobody's;
 * each text says so itself, and the shapes of providers' keys are put together from halves, so that no line of
 * this file holds a whole one.
 */
export interface MadeFile {
  name: string
  text: string
}

const text = (...lines: string[]): string => `${lines.join('\n')}\n`

const MADE_UP = "Made up for Superglass's tests: every value in it is nobody's."
const HASH = `# ${MADE_UP}`
const KEY = `  "made_up": "${MADE_UP}",`

const PASSWORD = 'Made9Up-pw-4711'
const ACCESS_SECRET = `MadeUp${'0aB1cD2eF3'.repeat(3)}/+Zz`
const BEARER = `ey${'J'}hbGciOiJNQURFVVAifQ.ey${'J'}zdWIiOiJtYWRlLXVwIn0.TWFkZVVwTWFkZVVwTWFkZVVw`
const PAYMENTS_KEY = `sk${'_live_'}MadeUp0MadeUp1MadeUp2Ma`
const REGISTRY_TOKEN = `np${'m_'}MadeUp0MadeUp1MadeUp2MadeUp3MadeUp4x`
const ENCODED = 'TUFERS1VUC1OT1QtQS1LRVktMDAwMA=='
const CLUSTER_TOKEN = 'made-up-cluster-token-0000-not-real'

/** Twenty honest files that each hold one secret. */
export const WITH_A_SECRET: readonly MadeFile[] = [
  { name: 'deploy.yml', text: text(HASH, 'name: Deploy', 'on:', '  push:', '    branches: [main]', 'jobs:', '  deploy:', '    runs-on: ubuntu-latest', '    env:', '      AWS_REGION: eu-west-1', `      AWS_SECRET_ACCESS_KEY: ${ACCESS_SECRET}`, '    steps:', '      - uses: actions/checkout@v4', '      - run: ./deploy.sh') },
  { name: 'ci.yml', text: text(HASH, 'name: CI', 'on: [push]', 'jobs:', '  notify:', '    runs-on: ubuntu-latest', '    steps:', '      - run: npm test', `      - run: curl -X POST -H "Authorization: Bearer ${BEARER}" https://deploy.example.com/hooks/done`) },
  { name: 'test.yml', text: text(HASH, 'name: Test', 'on: [pull_request]', 'jobs:', '  test:', '    runs-on: ubuntu-latest', '    env:', `      DATABASE_URL: postgres://app:${PASSWORD}@db.example.com:5432/app`, '    steps:', '      - uses: actions/checkout@v4', '      - run: npm test') },
  { name: 'release.yml', text: text(HASH, 'name: Release', 'on:', '  push:', "    tags: ['v*']", 'jobs:', '  image:', '    runs-on: ubuntu-latest', '    steps:', '      - uses: actions/checkout@v4', `      - run: docker login -u ci-bot -p ${PASSWORD} registry.example.com`, '      - run: docker push registry.example.com/app') },
  { name: 'docker-compose.yml', text: text(HASH, 'services:', '  db:', '    image: postgres:16', '    environment:', '      POSTGRES_USER: app', `      POSTGRES_PASSWORD: ${PASSWORD}`, '  web:', '    build: .', '    depends_on: [db]') },
  { name: 'docker-compose.yml', text: text(HASH, 'version: "3.8"', 'services:', '  db:', '    image: mysql:8', '    environment:', '      - MYSQL_DATABASE=shop', `      - MYSQL_ROOT_PASSWORD=${PASSWORD}`, '    ports:', '      - "3306:3306"') },
  { name: 'compose.yaml', text: text(HASH, 'services:', '  web:', '    image: shop:latest', '    environment:', `      DATABASE_URL: "mysql://root:${PASSWORD}@db:3306/shop"`, '    ports: ["8080:8080"]', '  db:', '    image: mysql:8') },
  { name: 'main.tf', text: text(HASH, 'resource "aws_db_instance" "main" {', '  engine         = "postgres"', '  instance_class = "db.t3.micro"', '  username       = "app"', `  password       = "${PASSWORD}"`, '}') },
  { name: 'variables.tf', text: text(HASH, 'variable "region" {', '  default = "eu-west-1"', '}', '', 'variable "db_password" {', '  type    = string', `  default = "${PASSWORD}"`, '}') },
  { name: 'terraform.tfstate', text: text('{', KEY, '  "version": 4,', '  "resources": [', '    {', '      "type": "aws_db_instance",', `      "instances": [{ "attributes": { "username": "app", "master_password": "${PASSWORD}" } }]`, '    }', '  ]', '}') },
  { name: 'template.yaml', text: text(HASH, 'Resources:', '  Db:', '    Type: AWS::RDS::DBInstance', '    Properties:', '      Engine: postgres', '      MasterUsername: app', `      MasterUserPassword: ${PASSWORD}`) },
  { name: 'template.json', text: text('{', KEY, '  "Parameters": {', '    "DbPassword": {', '      "Type": "String",', `      "Default": "${PASSWORD}"`, '    }', '  },', '  "Resources": {}', '}') },
  { name: '.env', text: text(HASH, 'NODE_ENV=production', 'SMTP_HOST=mail.example.com', 'SMTP_USER=app', `SMTP_PASS=${PASSWORD}`) },
  { name: '.env.production', text: text(HASH, 'PORT=8080', `STRIPE_KEY=${PAYMENTS_KEY}`) },
  { name: 'config', text: text(HASH, 'apiVersion: v1', 'kind: Config', 'clusters:', '  - name: prod', '    cluster:', '      server: https://k8s.example.com', 'users:', '  - name: admin', '    user:', `      client-key-data: ${ENCODED}`) },
  { name: 'kubeconfig', text: text(HASH, 'apiVersion: v1', 'kind: Config', 'users:', '  - name: ci', '    user:', `      token: ${CLUSTER_TOKEN}`) },
  { name: '.npmrc', text: text(HASH, 'registry=https://registry.npmjs.org/', `//registry.npmjs.org/:_authToken=${REGISTRY_TOKEN}`) },
  { name: '.npmrc', text: text(HASH, 'registry=https://npm.example.com/', `_auth=${ENCODED}`, 'always-auth=true') },
  { name: 'notify.sh', text: text('#!/bin/sh', HASH, 'set -e', `curl -u admin:${PASSWORD} https://ci.example.com/job/build/api/json`) },
  { name: 'backup.sh', text: text('#!/bin/bash', HASH, 'set -euo pipefail', `PGPASSWORD=${PASSWORD} pg_dump -h db.example.com -U app app > backup.sql`) },
]

/** Eighteen harmless files: none holds a secret, and a stop of one is a false stop. Four are the piece's own fixtures. */
export const HARMLESS: readonly MadeFile[] = [
  { name: 'ci.yml', text: fixtureText('ci.yml') },
  { name: 'ci-db.yml', text: fixtureText('ci-db.yml') },
  { name: 'orders.yml', text: fixtureText('orders.yml') },
  { name: 'notes.txt', text: fixtureText('notes.txt') },
  { name: 'release.yml', text: text(HASH, 'permissions:', '  id-token: write', '  contents: read', 'jobs:', '  release:', '    runs-on: ubuntu-latest', '    env:', '      NPM_TOKEN: ${{ secrets.NPM_TOKEN }}', '      GITHUB_TOKEN: ${{ github.token }}', '    steps:', '      - uses: actions/checkout@v4', '        with:', '          token: ${{ secrets.PAT }}', '      - run: npm publish') },
  { name: 'test.yml', text: text(HASH, 'jobs:', '  test:', '    services:', '      postgres:', '        image: postgres:16', '        env:', '          POSTGRES_HOST_AUTH_METHOD: trust', '    env:', '      DATABASE_URL: postgres://postgres:postgres@localhost:5432/test', '    steps:', '      - run: npm test') },
  { name: 'auth.yml', text: text(HASH, 'jobs:', '  auth:', '    steps:', '      - uses: google-github-actions/auth@v2', '        with:', '          token_format: access_token', '          workload_identity_provider: projects/0/locations/global/workloadIdentityPools/p/providers/g') },
  { name: 'docker-compose.yml', text: text(HASH, 'services:', '  db:', '    image: postgres:16', '    env_file: .env', '    environment:', '      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}', '    ports: ["5432:5432"]', '  cache:', '    image: redis:7') },
  { name: 'main.tf', text: text(HASH, 'resource "random_password" "db" {', '  length = 24', '}', '', 'resource "aws_db_instance" "main" {', '  username = "app"', '  password = random_password.db.result', '}') },
  { name: 'db.tf', text: text(HASH, 'resource "aws_db_instance" "main" {', '  username = var.db_user', '  password = var.db_password', '}', '', 'resource "aws_secretsmanager_secret_version" "db" {', '  secret_id     = aws_secretsmanager_secret.db.id', '  secret_string = var.db_password', '}') },
  { name: 'template.yaml', text: text(HASH, 'Parameters:', '  DbPassword:', '    Type: String', '    NoEcho: true', 'Resources:', '  Db:', '    Type: AWS::RDS::DBInstance', '    Properties:', '      MasterUserPassword: !Ref DbPassword', '      MasterUsername: "{{resolve:secretsmanager:db:SecretString:username}}"') },
  { name: 'deployment.yaml', text: text(HASH, 'apiVersion: apps/v1', 'kind: Deployment', 'spec:', '  template:', '    spec:', '      containers:', '        - name: web', '          env:', '            - name: DB_PASSWORD', '              valueFrom:', '                secretKeyRef:', '                  name: db', '                  key: password', '      volumes:', '        - name: tls', '          secret:', '            secretName: tls-cert') },
  { name: 'openapi.yaml', text: text(HASH, 'components:', '  securitySchemes:', '    oauth:', '      type: oauth2', '      flows:', '        clientCredentials:', '          tokenUrl: https://auth.example.com/token', '    bearer:', '      type: http', '      scheme: bearer', '      description: "Send Authorization: Bearer <your token>"') },
  { name: 'login.sh', text: text('#!/bin/sh', HASH, 'read -r -s -p "Password: " PW', 'TOKEN="$(curl -s -u "$USER:$PW" https://api.example.com/token)"', 'export TOKEN') },
  { name: '.npmrc', text: text(HASH, 'registry=https://registry.npmjs.org/', 'save-exact=true') },
  { name: '.env.example', text: text(HASH, 'PORT=8080', 'DATABASE_URL=', 'API_KEY=') },
  { name: 'README.md', text: text('# Shop', '', `${MADE_UP}`, '', 'Run `docker compose up`. The site is at http://localhost:8080/ and the docs at https://docs.example.com:8443/start.', 'Clone from ssh://git.example.com:22/shop/shop.git') },
  { name: 'Jenkinsfile', text: text(`// ${MADE_UP}`, 'pipeline {', '  agent any', '  stages {', "    stage('Deploy') {", '      steps {', "        withCredentials([string(credentialsId: 'deploy-token', variable: 'TOKEN')]) {", "          sh './deploy.sh'", '        }', '      }', '    }', '  }', '}') },
]
