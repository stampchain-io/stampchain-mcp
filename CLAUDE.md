# Stampchain MCP Server

MCP server providing Claude Code and other MCP clients with tools to query Bitcoin Stamps, collections, and SRC-20 token data via the Stampchain API.

**Docs**: [README.md](mdc:README.md)

## Architecture

- **Node.js 18+** (tested on 18.x, 20.x, 22.x), TypeScript strict mode
- **MCP SDK 0.5.0** with stdio transport
- **Zod** for runtime schema validation
- **axios + axios-retry** for API calls with retry logic
- **Cross-platform**: Ubuntu, Windows, macOS CI matrix

```
src/
├── api/          # Axios client + Stampchain API v2.3 endpoints
├── config/       # Config from file/env/CLI
├── interfaces/   # TypeScript interfaces (stamps, collections, tokens)
├── protocol/     # MCP request/response handlers + stdio transport
├── schemas/      # Zod validation schemas
├── tools/        # MCP tool implementations (stamps, collections, tokens)
├── utils/        # Logger, validators
├── index.ts      # Entry point
└── server.ts     # MCP server implementation
```

## MCP Tools (7 total)

- **Bitcoin Stamps**: `get_stamp`, `search_stamps`, `get_recent_stamps`
- **Collections**: `get_collection`, `search_collections`
- **SRC-20 Tokens**: `get_token_info`, `search_tokens`

All tools return `{ success, data, pagination?, error? }` format.

## Key Commands

```bash
npm run dev              # Dev server with hot reload
npm run build            # Build TypeScript to dist/
npm test                 # All tests (unit, integration, API, schema)
npm run test:ci          # CI test run with coverage
npm run typecheck        # TypeScript type checking
npm run validate         # Full validation (schema + typecheck + format + tests)
npm run validate-schema  # Validate API schema alignment with Stampchain v2.3
```

## Project-Specific Rules

- **API v2.3 alignment**: All schemas must match Stampchain API v2.3 (validated by `scripts/validate-api-schema.js`)
- **Type safety**: Zod schemas MUST align with TypeScript interfaces — if one changes, update both
- **No ESLint**: Validation is TypeScript + Prettier only (Husky pre-commit runs Prettier via lint-staged)
- **stdio transport only**: MCP communication is via stdio, not HTTP
- **Base URL**: `https://stampchain.io/api` (configurable via env/config/CLI)

## Configuration

Three sources (priority order): CLI args > env vars > config file

**Env vars**: `STAMPCHAIN_API_URL`, `STAMPCHAIN_LOG_LEVEL`, `STAMPCHAIN_API_TIMEOUT`

## Do Not Touch

- `dist/` - Build output (auto-generated)
- `.github/workflows/ci.yml` - CI pipeline
- `package-lock.json` - Auto-managed
