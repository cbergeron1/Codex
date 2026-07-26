# Material Ledger

Material Ledger is a Sites-hosted vinext/React application for planning Archaeology material requirements.

The application is self-contained: its artifact, collection, and material data lives in `src/data/` and is bundled into the frontend at build time. It does not use a Go API, PostgreSQL, Docker Compose, or a separate backend runtime.

## Development

```bash
npm ci
npm run dev
```

## Validation

```bash
npm run lint
npm run verify:data
npx tsc --noEmit
npm run build
```

## Sites deployment

The project is configured for Sites through `.openai/hosting.json`. Deploy the validated frontend source through the Sites workflow; the deployment packages the generated `dist/` output and does not require a backend service.

To update the data, edit the JSON files in `src/data/`, rerun validation, and publish a new Sites version.
