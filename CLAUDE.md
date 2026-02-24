# Stampchain MCP Server

**Stampchain MCP Server** is a Model Context Protocol (MCP) server providing MCP-compatible clients (like Claude Code) with tools to query Bitcoin Stamps, collections, and SRC-20 token data via the Stampchain API.

[![CI](https://github.com/stampchain-io/stampchain-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/stampchain-io/stampchain-mcp/actions/workflows/ci.yml)
[![npm version](https://badge.fury.io/js/stampchain-mcp.svg)](https://badge.fury.io/js/stampchain-mcp)
[![TypeScript](https://img.shields.io/badge/%3C%2F%3E-TypeScript-%230074c1.svg)](https://www.typescriptlang.org/)

**Quick Reference Docs**:
- **Main README**: [README.md](mdc:README.md) - Comprehensive installation and usage guide
- **API Reference**: [Stampchain API v2.3](https://stampchain.io/api)

## 🎯 **Project Context**

### **Mission Statement**
Provide MCP-compatible clients with type-safe, validated access to Bitcoin Stamps ecosystem data (stamps, collections, SRC-20 tokens) through a production-ready MCP server implementation.

### **Development Standards**
- **Node.js 18+** (tested on 18.x, 20.x, 22.x)
- **TypeScript** strict mode with comprehensive type safety
- **Zod** for schema validation
- **Vitest** for testing (unit, integration, API validation)
- **MCP SDK 0.5.0** for protocol implementation
- **axios + axios-retry** for robust API calls
- **Cross-platform**: Ubuntu, Windows, macOS support

## 📊 **Architecture Overview**

### **Core Components**

```
stampchain-mcp/
├── src/
│   ├── api/                    # API client and utilities
│   │   ├── client.ts           # Axios client with retry logic
│   │   └── endpoints.ts        # Stampchain API v2.3 endpoints
│   ├── config/                 # Configuration management
│   │   ├── loader.ts           # Config from file/env/CLI
│   │   └── defaults.ts         # Default configuration
│   ├── interfaces/             # TypeScript interfaces
│   │   ├── stamps.ts           # Stamp data types
│   │   ├── collections.ts      # Collection types
│   │   └── tokens.ts           # SRC-20 token types
│   ├── protocol/               # MCP protocol handlers
│   │   ├── handlers.ts         # Request/response handlers
│   │   └── transport.ts        # stdio transport layer
│   ├── schemas/                # Zod validation schemas
│   │   ├── stamps.ts           # Stamp schema validation
│   │   ├── collections.ts      # Collection validation
│   │   └── tokens.ts           # Token validation
│   ├── tools/                  # MCP tool implementations
│   │   ├── stamps.ts           # Stamp query tools
│   │   ├── collections.ts      # Collection tools
│   │   └── tokens.ts           # SRC-20 token tools
│   ├── utils/                  # Utility functions
│   │   ├── logger.ts           # Logging utilities
│   │   └── validators.ts       # Validation helpers
│   ├── index.ts                # Main entry point
│   └── server.ts               # MCP server implementation
├── scripts/
│   ├── validate-api-schema.js  # API v2.3 schema validation
│   └── setup-claude-desktop.js # Claude Desktop config helper
├── .github/workflows/
│   └── ci.yml                  # CI pipeline (Node 18/20/22, cross-platform)
├── dist/                       # Compiled JavaScript output
└── __tests__/                  # Test suites
    ├── unit/                   # Unit tests
    ├── integration/            # Integration tests
    ├── api/                    # API validation tests
    ├── tools/                  # Tool functionality tests
    └── schemas/                # Schema validation tests
```

### **Key Features**

**MCP Tools** (9 total):
- **Bitcoin Stamps**: `get_stamp`, `search_stamps`, `get_recent_stamps`
- **Stamp Collections**: `get_collection`, `search_collections`
- **SRC-20 Tokens**: `get_token_info`, `search_tokens`

**Type Safety**:
- TypeScript strict mode
- Zod runtime validation
- Schema alignment with Stampchain API v2.3

**Testing**:
- ✅ Unit tests (utilities, helpers)
- ✅ Integration tests (MCP server functionality)
- ✅ API validation (v2.3 compatibility)
- ✅ Schema validation (TypeScript/Zod alignment)
- ✅ Cross-platform CI (Ubuntu, Windows, macOS)
- ✅ Multi-version (Node 18.x, 20.x, 22.x)
- ✅ Real API testing (live Stampchain API v2.3)

**Configurability**:
- Configuration file (JSON)
- Environment variables
- Command line arguments

## 🛠️ **Development Workflow**

### **Installation & Setup**

```bash
# Clone repository
git clone https://github.com/stampchain-io/stampchain-mcp.git
cd stampchain-mcp

# Install dependencies
npm install

# Build project
npm run build

# Verify installation
npm run start
```

### **Development Commands**

```bash
# Development
npm run dev                  # Start development server with hot reload
npm run build                # Build TypeScript to dist/
npm run start                # Start built server

# Testing
npm test                     # Run all tests
npm run test:watch           # Run tests in watch mode
npm run test:coverage        # Run tests with coverage report
npm run test:ci              # CI test run (includes coverage)

# Specific test suites
npm run test:unit            # Unit tests only
npm run test:integration     # Integration tests only
npm run test:api             # API validation tests
npm run test:tools           # Tool functionality tests
npm run test:schemas         # Schema validation tests

# Testing UI
npm run test:ui              # Interactive test UI (Vitest UI)

# Code Quality
npm run typecheck            # TypeScript type checking
npm run format               # Format code with Prettier
npm run format:check         # Check formatting
npm run validate             # Full validation (schema + typecheck + format + tests)

# Validation
npm run validate-schema      # Validate API schema alignment
```

### **Pre-commit Hooks**

```bash
# Husky pre-commit hooks configured
# Auto-runs on git commit:
# - Prettier formatting (lint-staged)
```

## 🔌 **MCP Client Integration**

### **Claude Desktop**

**Method 1: Local Installation**

Add to `claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "stampchain": {
      "command": "node",
      "args": ["/absolute/path/to/stampchain-mcp/dist/index.js"],
      "cwd": "/absolute/path/to/stampchain-mcp"
    }
  }
}
```

**Method 2: Using npx (Recommended)**

```json
{
  "mcpServers": {
    "stampchain": {
      "command": "npx",
      "args": ["-y", "stampchain-mcp"]
    }
  }
}
```

### **Other MCP Clients**

This server implements standard MCP protocol and accepts connections via **stdio transport**. Refer to your MCP client's documentation for specific configuration.

## 🧰 **Available MCP Tools**

### **Bitcoin Stamps Tools**

**get_stamp** - Get detailed information about a specific stamp by ID
```typescript
// Parameters
{
  stamp_id: number  // Stamp ID (e.g., 1, 1000, 50000)
}
```

**search_stamps** - Search stamps with filters
```typescript
// Parameters
{
  creator?: string       // Filter by creator address
  collection?: string    // Filter by collection name
  limit?: number        // Results per page (default: 10, max: 100)
  page?: number         // Page number (default: 1)
  sort?: string         // Sort field and direction
}
```

**get_recent_stamps** - Get the most recently created stamps
```typescript
// Parameters
{
  limit?: number        // Number of results (default: 10, max: 100)
}
```

### **Stamp Collections Tools**

**get_collection** - Get detailed information about a collection
```typescript
// Parameters
{
  collection_name: string  // Collection name
}
```

**search_collections** - Search collections with filters
```typescript
// Parameters
{
  limit?: number        // Results per page (default: 10, max: 100)
  page?: number         // Page number (default: 1)
}
```

### **SRC-20 Tokens Tools**

**get_token_info** - Get detailed information about an SRC-20 token
```typescript
// Parameters
{
  tick: string          // Token ticker (e.g., "STAMP", "KEVIN")
}
```

**search_tokens** - Search SRC-20 tokens with filters
```typescript
// Parameters
{
  limit?: number        // Results per page (default: 10, max: 100)
  page?: number         // Page number (default: 1)
  sort?: string         // Sort field and direction
}
```

## 🔧 **Configuration**

### **Configuration File** (JSON)

Create `config.json`:
```json
{
  "api": {
    "baseUrl": "https://stampchain.io/api",
    "timeout": 30000,
    "retries": 3
  },
  "logging": {
    "level": "info"
  },
  "registry": {
    "maxTools": 1000,
    "validateOnRegister": true
  }
}
```

### **Environment Variables**

```bash
# Stampchain API configuration
STAMPCHAIN_API_URL=https://stampchain.io/api
STAMPCHAIN_LOG_LEVEL=info  # debug, info, warn, error
STAMPCHAIN_API_TIMEOUT=30000
```

### **Command Line Arguments**

```bash
# Start with custom config file
npm run start -- --config config.json

# Start with debug logging
npm run start -- --log-level debug

# Show available tools
npm run tools

# Show version information
npm run version
```

## 🧪 **Testing Architecture**

### **Test Coverage**

Comprehensive test suite with multiple layers:

**Unit Tests** (`src/__tests__/unit/`):
- Core utilities
- Helper functions
- Validation logic

**Integration Tests** (`src/__tests__/integration/`):
- MCP server functionality
- Tool registration
- Request/response handling

**API Validation** (`src/__tests__/api/`):
- Stampchain API v2.3 compatibility
- Live API endpoint testing
- Response schema validation

**Tool Tests** (`src/__tests__/tools/`):
- Tool parameter validation
- Tool execution
- Error handling

**Schema Tests** (`src/__tests__/schemas/`):
- TypeScript/Zod alignment
- Schema validation rules
- Type safety verification

### **CI/CD Pipeline**

**GitHub Actions** (`.github/workflows/ci.yml`):
- **Multi-platform**: Ubuntu, Windows, macOS
- **Multi-version**: Node.js 18.x, 20.x, 22.x
- **Test stages**: Lint → Typecheck → Unit → Integration → API
- **Coverage**: Vitest coverage reports

**CI Matrix**:
```yaml
strategy:
  matrix:
    os: [ubuntu-latest, windows-latest, macos-latest]
    node-version: [18.x, 20.x, 22.x]
```

## 🔍 **Debugging**

### **Enable Debug Logging**

```bash
# Start with debug logging
npm run start -- --debug

# Or set log level in config
{
  "logging": {
    "level": "debug"
  }
}

# Or environment variable
STAMPCHAIN_LOG_LEVEL=debug npm run start
```

### **Common Issues**

**Build errors**:
```bash
# Clean and rebuild
rm -rf dist node_modules package-lock.json
npm install
npm run build
```

**Connection issues**:
- Verify Stampchain API is accessible: `curl https://stampchain.io/api`
- Check network/firewall settings
- Enable debug logging for detailed error messages

**MCP client integration**:
- Verify path in config is absolute (not relative)
- Ensure `dist/index.js` exists (run `npm run build`)
- Check MCP client logs for connection errors

## 📋 **API Reference**

### **Tool Response Format**

All tools return structured data:

```typescript
{
  success: boolean,           // Request success status
  data: T,                    // Requested data (stamps, collections, tokens)
  pagination?: {              // Pagination info (when applicable)
    page: number,
    limit: number,
    total: number,
    totalPages: number
  },
  error?: string              // Error details (if failed)
}
```

### **Stampchain API v2.3**

Base URL: `https://stampchain.io/api`

**Endpoints used**:
- `/stamps/:id` - Get stamp by ID
- `/stamps/search` - Search stamps
- `/collections/:name` - Get collection
- `/collections/search` - Search collections
- `/src20/:tick` - Get SRC-20 token
- `/src20/search` - Search tokens

**Rate Limiting**: Respect Stampchain API rate limits (documented at stampchain.io/docs).

## 🤝 **Contributing**

### **Development Checklist**

- [ ] Use TypeScript strict mode
- [ ] Add Zod validation for new schemas
- [ ] Write tests (unit + integration)
- [ ] Run `npm run validate` before committing
- [ ] Update documentation as needed
- [ ] Follow existing code patterns

### **Code Standards**

- **TypeScript**: Strict mode, comprehensive types
- **Testing**: Vitest with coverage >80%
- **Formatting**: Prettier (auto-format on commit)
- **Validation**: TypeScript + Prettier (no ESLint)
- **Commits**: Husky pre-commit hooks

### **Pull Request Process**

1. Fork repository
2. Create feature branch: `git checkout -b feature/new-feature`
3. Make changes and add tests
4. Run validation: `npm run validate`
5. Commit: `git commit -am 'Add new feature'`
6. Push: `git push origin feature/new-feature`
7. Submit pull request

## 📚 **Additional Resources**

### **Documentation**

- **Stampchain API**: [stampchain.io/docs](https://stampchain.io/docs)
- **MCP Protocol**: [modelcontextprotocol.io](https://modelcontextprotocol.io/)
- **Bitcoin Stamps**: [stampchain.io](https://stampchain.io)

### **Community**

- **GitHub Issues**: [stampchain-mcp/issues](https://github.com/stampchain-io/stampchain-mcp/issues)
- **Telegram**: [@BitcoinStamps](https://t.me/BitcoinStamps)

## 📝 **Changelog**

### **v0.2.0** (Current)

- ✅ Stampchain API v2.3 compatibility
- ✅ Enhanced testing (cross-platform CI)
- ✅ Professional README with status badges
- ✅ Simplified validation pipeline (TypeScript + Prettier)
- ✅ Bug fixes and schema validation improvements

### **v0.1.0**

- Initial release
- Basic Bitcoin Stamps, Collections, and SRC-20 tools
- MCP client integration
- Comprehensive test suite

## 📄 **License**

MIT License - see [LICENSE](mdc:LICENSE) file for details.

---

**Stampchain MCP Server** - Bringing Bitcoin Stamps data to MCP-compatible clients 🎨🔌✨
