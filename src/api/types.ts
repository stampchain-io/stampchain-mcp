/**
 * Type definitions for Stampchain API responses
 */

// Market data types for v2.3 (matches actual API response)
export interface StampMarketData {
  // Mapped from the `market_data` object the live API attaches to GET /stamps/{id}
  // (snake_case upstream; camelCase here to keep the tool surface stable).
  floorPriceBTC: number | null;
  floorPriceUSD: number | null;
  recentSalePriceBTC: number | null;
  recentSalePriceUSD: number | null;
  volume24hBTC: number;
  volume24hUSD: number | null;
  volume7dBTC: number;
  volume7dUSD: number | null;
  volume30dBTC: number;
  volume30dUSD: number | null;
  totalVolumeBTC: number;
  totalVolumeUSD: number | null;
  holderCount: number;
  dataQualityScore: number;
  priceSource: string;
  lastPriceUpdate: string | null;
  cacheStatus: string;
  activityLevel: 'HOT' | 'WARM' | 'COOL' | 'DORMANT' | 'COLD' | string;
  dispensers: { openCount: number; closedCount: number; totalCount: number };
  lowestPriceDispenser: Record<string, unknown> | null;
}

/** One row of GET /stamps/search?q= — a lighter record than a full Stamp */
export interface StampSearchResult {
  stamp: number;
  cpid: string;
  preview: string;
  mimetype: string;
  creator: string;
  tx_hash: string;
}

/** GET /src20/tick/{tick}/mintData */
export interface TokenMintData {
  max_supply: string;
  total_minted: string;
  limit: string;
  total_mints: number;
  progress: string;
  decimals: number;
  holders: number;
  tx_hash: string;
  tick: string;
  stamp_url: string;
}

/** One row of GET /src20/search?q= */
export interface TokenSearchResult {
  tick: string;
  tx_hash: string;
  progress: number;
  total_minted: number;
  max_supply: number;
  holders: number;
  total_mints: number;
  max: string | null;
  lim: string | null;
  amt: string | null;
  stamp_url: string;
}

// Dispenser info types for v2.3 (matches actual API response)
export interface DispenserInfo {
  openCount: number;
  closedCount: number;
  totalCount: number;
}

// Cache status types for v2.3
export type CacheStatus = 'fresh' | 'stale' | 'expired';

// Stamp list metadata for v2.3
export interface StampListMetadata {
  btcPrice: number;
  cacheStatus: CacheStatus;
  source: string;
}

// Enhanced transaction details for recent sales

// Recent sales response types

// Stamp related types (updated for v2.3 to match actual API)
export interface Stamp {
  stamp: number | null;
  block_index: number;
  cpid: string;
  creator: string;
  creator_name: string | null;
  divisible: number;
  keyburn: number | null;
  locked: number;
  stamp_url: string;
  stamp_mimetype: string;
  supply: number | null;
  block_time: string; // ISO datetime string
  tx_hash: string;
  tx_index: number;
  ident: 'STAMP' | 'SRC-20' | 'SRC-721';
  stamp_hash: string;
  file_hash: string;
  stamp_base64?: string; // Optional in individual responses
  // Legacy fields (present in v2.3 for compatibility)
  floorPrice: number | string | null; // Can be "priceless" or a number
  floorPriceUSD: number | null;
  marketCapUSD: number | null;
  // v2.3: Market data object
  marketData?: StampMarketData;
  // v2.3: Additional fields
  cacheStatus?: CacheStatus;
  dispenserInfo?: DispenserInfo;
}

// Individual stamp response
export interface StampResponse {
  last_block: number;
  data: {
    stamp: Stamp;
  };
}

// List response (updated for v2.3)
export interface StampListResponse {
  data: Stamp[];
  last_block: number;
  metadata?: StampListMetadata;
  page: number;
  limit: number;
  totalPages: number;
  total: number;
}

// Collection related types (aligned exactly with Stampchain API Collection schema)
export interface CollectionResponse {
  collection_id: string;
  collection_name: string;
  collection_description: string;
  creators: string[];
  stamp_count: number;
  total_editions: number;
  stamps: number[];
}

export interface CollectionListResponse {
  data: CollectionResponse[];
  last_block: number;
  metadata?: StampListMetadata; // v2.3: Optional metadata
  page: number;
  limit: number;
  totalPages: number;
  total: number;
}

// Token related types (aligned with Stampchain API Src20Detail)
export interface TokenResponse {
  tx_hash: string;
  block_index: number;
  p: string; // protocol
  op: string; // operation
  tick: string;
  creator: string;
  amt: number | null;
  deci: number;
  lim: string;
  max: string;
  destination: string;
  block_time: string; // date-time string
  creator_name: string | null;
  destination_name: string | null;
  // Enrichment from GET /src20/tick/{tick}/mintData (present on getToken results)
  holders?: number;
  total_minted?: string;
  percent_minted?: number;
  total_mints?: number;
  stamp_url?: string;
}

export interface TokenListResponse {
  data: TokenResponse[];
  last_block: number;
  metadata?: StampListMetadata; // v2.3: Optional metadata
  page: number;
  limit: number;
  totalPages: number;
  total: number;
}

// Block related types
export interface BlockResponse {
  block_index: number;
  block_hash: string;
  block_time: string;
  stamps: StampResponse[];
  stamp_count: number;
}

// Balance related types
export interface BalanceResponse {
  address: string;
  stamps: StampResponse[];
  stamp_count: number;
  collections: string[];
}

// API Error response
export interface APIErrorResponse {
  error: string;
  message: string;
  statusCode: number;
  timestamp: string;
}

// Query parameters (updated for v2.3)
export interface StampQueryParams {
  query?: string;
  creator?: string;
  collection_id?: string;
  cpid?: string;
  is_btc_stamp?: boolean;
  is_cursed?: boolean;
  sort_order?: 'ASC' | 'DESC';
  page?: number;
  page_size?: number;
  limit?: number;
  // v2.3: New date filtering parameters
  from_timestamp?: number;
  to_timestamp?: number;
  // v2.3: Market data filtering
  min_floor_price?: number;
  max_floor_price?: number;
  activity_level?: 'HOT' | 'WARM' | 'COOL' | 'DORMANT' | 'COLD';
  include_market_data?: boolean;
  include_dispenser_info?: boolean;
}

export interface CollectionQueryParams {
  query?: string;
  creator?: string;
  sort_by?: 'created_at' | 'stamp_count' | 'name';
  sort_order?: 'ASC' | 'DESC';
  page?: number;
  page_size?: number;
  // v2.3: Enhanced filtering
  from_timestamp?: number;
  to_timestamp?: number;
  min_stamp_count?: number;
  max_stamp_count?: number;
}

export interface TokenQueryParams {
  query?: string;
  deployer?: string;
  sort_by?: 'deploy_timestamp' | 'holders' | 'percent_minted';
  sort_order?: 'ASC' | 'DESC';
  page?: number;
  page_size?: number;
  // v2.3: Enhanced filtering
  from_timestamp?: number;
  to_timestamp?: number;
  min_holders?: number;
  max_holders?: number;
}

// v2.3: New query parameters for recent sales

// v2.3: Market data query parameters

// ── Coverage types (live v2 shapes, added 2026-09) ─────────────────────────

export interface Paging {
  page?: number;
  limit?: number;
}

export interface PagedResponse<T> {
  data: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  last_block?: number;
  [key: string]: unknown;
}

/** GET /stamps/{id}/dispensers and /stamps/dispensers/{address} */
export interface DispenserRow {
  tx_hash: string;
  block_index: number;
  source: string;
  origin: string;
  cpid: string;
  give_quantity: number;
  give_remaining: number;
  escrow_quantity: number;
  satoshirate: number;
  btcrate: number;
  close_block_index: number | null;
  status: 'open' | 'closed' | string;
  [key: string]: unknown;
}

/** GET /stamps/{id}/holders */
export interface HolderRow {
  address: string;
  amt: number;
  percentage: number;
}

/** GET /stamps/{id}/sends */
export interface SendRow {
  tx_hash: string;
  block_index: number;
  block_time: string;
  source: string;
  destination: string;
  quantity: number;
  cpid: string;
  status: string;
  memo: string | null;
  [key: string]: unknown;
}

/** GET /stamps/{id}/dispenses */
export interface DispenseRow {
  tx_hash: string;
  block_index: number;
  block_time: string | number;
  cpid: string;
  source: string;
  destination: string;
  dispenser_tx_hash: string;
  dispense_quantity: number;
  btc_amount: string;
  [key: string]: unknown;
}

/** GET /stamps/balance/{address} rows */
export interface WalletStampRow {
  stamp: number;
  tx_hash: string;
  cpid: string;
  stamp_url: string;
  stamp_mimetype: string;
  divisible: number;
  supply: number;
  locked: number;
  creator: string;
  block_index: number;
  block_time?: string;
  balance?: number;
  unbound_quantity?: number;
  [key: string]: unknown;
}

/** GET /balance/{address} */
export interface WalletBalanceResponse {
  page: number;
  limit: number;
  totalPages: number;
  total: number;
  last_block: number;
  btc: Record<string, unknown> | null;
  data: { stamps: WalletStampRow[]; src20: Src20BalanceRow[]; [key: string]: unknown };
}

/** GET /src20/market rows (camelCase upstream) */
export interface Src20MarketRow {
  tick: string;
  priceBTC: number;
  priceUSD: number;
  floorPriceBTC: number;
  marketCapBTC: number;
  volume24hBTC: number;
  volume7dBTC: number;
  volume30dBTC: number;
  totalVolumeBTC: number;
  holderCount: number;
  circulatingSupply: string;
  priceChange24hPercent: number;
  priceChange7dPercent: number;
  priceChange30dPercent: number;
  primaryExchange: string;
  exchangeSources: string[];
  dataQualityScore: number;
  lastUpdated: string;
  [key: string]: unknown;
}

/** GET /src20/market/{tick} (snake_case upstream, numbers as strings) */
export interface Src20MarketDetail {
  tick: string;
  price_btc: string;
  price_usd: string;
  floor_price_btc: string | null;
  market_cap_btc: string;
  market_cap_usd: string;
  volume_24h_btc: string;
  volume_7d_btc: string | null;
  volume_30d_btc: string;
  total_volume_btc: string;
  holder_count: number;
  circulating_supply: string;
  price_change_24h_percent: string;
  price_change_7d_percent: string;
  price_change_30d_percent: string;
  primary_exchange: string;
  exchange_sources: string;
  data_quality_score: string;
  last_updated: string;
  [key: string]: unknown;
}

/** GET /src20/balance/{address} rows */
export interface Src20BalanceRow {
  address: string;
  p: string;
  tick: string;
  amt: string;
  block_time: string;
  last_update: number;
  deploy_tx: string;
  deploy_img?: string;
  market_data?: Record<string, unknown> | null;
  [key: string]: unknown;
}

/** GET /src20/balance/snapshot/{tick} rows */
export interface Src20HolderRow {
  tick: string;
  address: string;
  balance: string;
}

/** GET /src101 rows */
export interface Src101DeployRow {
  tx_hash: string;
  block_index: number;
  p: string;
  op: string;
  name: string | null;
  tick: string | null;
  description: string | null;
  creator: string;
  pri: string | null;
  lim: number | null;
  mintstart: number | null;
  mintend: number | null;
  imglp: string | null;
  [key: string]: unknown;
}

/** GET /health */
export interface HealthResponse {
  status: string;
  services: {
    api: boolean;
    indexer: boolean;
    mempool: boolean;
    database: boolean;
    xcp: boolean;
    blockSync: { indexed: number; network: number; isSynced: boolean };
    stats: { src20Deployments: number; totalStamps: number };
    circuitBreaker?: { state: string; isHealthy: boolean };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/** GET /block/{index} and /block/block_count/{n} rows */
export interface BlockRow {
  block_index: number;
  block_time: string;
  block_hash: string;
  previous_block_hash: string;
  tx_count: number;
  [key: string]: unknown;
}
