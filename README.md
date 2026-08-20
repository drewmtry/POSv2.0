# POSv2.0

Restaurant POS version 2.0 (subscription).

## Stack choice

This repository now uses a minimal **Vite + React + TypeScript** scaffold as a sensible default for a lightweight frontend that is easy to extend into a restaurant POS application.

## Getting started

From the repository root:

```bash
npm install
npm run dev
```

Vite will start the development server and print the local URL in the terminal.

## Available scripts

- `npm run dev` — start the Vite development server
- `npm run build` — create a production build
- `npm run lint` — run Oxlint on the project

## Project structure

- `src/App.tsx` — starter POS dashboard shell
- `src/main.tsx` — React entry point
- `vite.config.ts` — Vite configuration
- `tsconfig*.json` — TypeScript configuration

## Next steps

The starter UI is intentionally small so it can grow into features such as:

- menu management
- order entry
- table service workflows
- checkout and receipt flows
