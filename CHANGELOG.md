# Changelog

## Unreleased

### Added — 16 read-only tools for what the live API exposes but the server did not

Dispensers & holders: `get_stamp_dispensers`, `get_dispensers_by_address`,
`get_stamp_holders`, `get_stamp_activity`. Wallets: `get_wallet_stamps`,
`get_src20_balance`, `get_wallet_balance`. SRC-20 market & history:
`get_src20_market`, `get_src20_holders`, `get_src20_transactions`,
`get_src20_transaction`. Chain & SRC-101: `get_health`, `get_block`,
`get_stamps_in_block`, `get_src101_deploys`, `get_src101_wallet`.

Every tool is one documented `GET`; none builds, signs or broadcasts a
transaction. They share a small `ApiTool` base (`src/tools/api-tool.ts`) that
holds the client plumbing and error mapping so each tool is just
"validate → call → format". Tool descriptions carry the data caveats (24h
volume reliable, 7d/30d often 0 upstream, null floor = no open dispenser).
Client methods and types for the new routes live in `stampchain-client.ts` /
`types.ts`; tests cover request paths and formatting (27 tools registered).

### Fixed — tools aligned with the live stampchain.io v2 API

Live-tested every tool against `https://stampchain.io/api/v2` (2026-09-15).
Four tools called routes that do not exist and two ignored their query.

- `get_token_info` looked up `/src20/{tick}`, which the API reads as
  `/src20/{op}` (an operation filter), so every lookup returned an unrelated
  transaction ("found mskk instead"). Now reads `/src20/tick/{tick}/deploy` and
  merges the inlined `mint_status` (progress, total minted, mints, holders),
  falling back to `/mintData` when a deployment lacks it.
- `search_tokens` sent `query` to `/src20`, which ignores it, so any search
  returned 500 raw transactions. A query now goes to `/src20/search?q=` (rows
  carry mint progress and holders; `min_holders` filters client-side); without
  a query it lists the newest deployments from `/src20/tick?op=DEPLOY`.
- `search_stamps` sent `query` / `creator` / `cpid` to `/stamps`, which
  ignores them, so every search returned the newest 500 stamps. Those now go
  to `/stamps/search?q=`; paging params are translated to the API's
  `limit` / `page` / `sort`. `is_cursed` is accepted but ignored (`/cursed` is
  deprecated under API v2.3); `collection_id` / `is_btc_stamp` were never
  supported and are documented as ignored.
- `get_stamp_market_data` requested `/stamps/{id}/marketData` (404). The
  market block rides on `/stamps/{id}` as snake_case `market_data`; it is now
  read from there and mapped to the existing camelCase `StampMarketData`
  shape, with `lowestPriceDispenser` attached and an honest "no market data"
  answer when the indexer has not priced the stamp.

### Removed

- `get_recent_sales` — its route (`/stamps/recentSales`) does not exist; the
  documented `/stamps/recent-sales` is served only as an internal endpoint
  (403 to the public). Removed rather than shipped broken.
- `get_market_data` — `/stamps/marketData` does not exist and `/stamps` does
  not return market data in bulk (its market filters are ignored). Removed;
  per-stamp market data lives in `get_stamp_market_data`.

### Internal

- `StampMarketData` and the zod `MarketDataSchema` now describe the fields
  the API returns; the unused v2.3 recent-sales / market-list types and the
  `executeWithFallback` helper are gone.
- Client tests cover the new request paths, the inlined `mint_status` shape,
  the search-result normalisers and the market-data mapping (186 tests).
