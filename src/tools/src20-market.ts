/**
 * SRC-20 market table, holder snapshots and transaction history.
 */

import type { z } from 'zod';
import type { Tool as MCPTool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolResponse } from '../interfaces/tool.js';
import { multiResponse, textResponse } from '../interfaces/tool.js';
import { StampchainClient } from '../api/stampchain-client.js';
import type { Src20HolderRow, Src20MarketRow, TokenResponse } from '../api/types.js';
import { createTable } from '../utils/formatters.js';
import { ApiTool, jsonBlock, pagingLine } from './api-tool.js';
import {
  Src20MarketParamsSchema,
  Src20HoldersParamsSchema,
  Src20TransactionsParamsSchema,
  Src20TransactionParamsSchema,
  type Src20MarketParams,
  type Src20HoldersParams,
  type Src20TransactionsParams,
  type Src20TransactionParams,
} from '../schemas/coverage.js';

const VOLUME_NOTE =
  'Note: 7d / 30d / total volumes are frequently 0 or null at the source (the exchange feeds publish 24h only); do not read a zero there as no trading. floor null = no open dispenser.';

const short = (v: unknown) =>
  typeof v === 'string' && v.length > 14 ? `${v.slice(0, 8)}…${v.slice(-4)}` : String(v ?? '');

export class GetSrc20MarketTool extends ApiTool<
  z.input<typeof Src20MarketParamsSchema>,
  Src20MarketParams
> {
  public readonly name = 'get_src20_market';
  public readonly description =
    'SRC-20 market data. With tick: that token (price BTC/USD, dispenser floor, market cap, 24h volume, holders, 24h/7d/30d change, primary exchange, data_quality_score 0-10). Without: the ranked table (sort market_cap_usd | volume_24h_btc | price_change_24h_percent). Multi-period volumes are unreliable upstream — often 0.';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      tick: { type: 'string', description: 'One tick; omit for the ranked table' },
      sort: {
        type: 'string',
        enum: ['market_cap_usd', 'volume_24h_btc', 'price_change_24h_percent'],
        default: 'market_cap_usd',
      },
      order: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
      page: { type: 'number', minimum: 1, default: 1 },
      limit: { type: 'number', minimum: 1, maximum: 500, default: 25 },
    },
    required: [],
  };
  public readonly schema = Src20MarketParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve SRC-20 market data';

  protected async perform(
    params: Src20MarketParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    if (params.tick) {
      const d = await client.getSrc20MarketByTick(params.tick);
      const lines = [
        `Market data for ${d.tick ?? params.tick}:`,
        '---',
        `Price: ${d.price_btc} BTC ($${d.price_usd})`,
        `Floor (dispensers): ${d.floor_price_btc ?? 'none'}`,
        `Market cap: ${d.market_cap_btc} BTC ($${d.market_cap_usd})`,
        `Volume 24h / 7d / 30d / total: ${d.volume_24h_btc} / ${d.volume_7d_btc ?? 'null'} / ${d.volume_30d_btc} / ${d.total_volume_btc} BTC`,
        `Holders: ${d.holder_count} · Circulating: ${d.circulating_supply}`,
        `Change 24h / 7d / 30d: ${d.price_change_24h_percent}% / ${d.price_change_7d_percent}% / ${d.price_change_30d_percent}%`,
        `Source: ${d.primary_exchange} (${d.exchange_sources}) · quality ${d.data_quality_score}/10 · updated ${d.last_updated}`,
        '',
        VOLUME_NOTE,
      ];
      return multiResponse({ type: 'text', text: lines.join('\n') }, jsonBlock(d));
    }
    const res = await client.getSrc20Market(params.sort, params.order, {
      page: params.page,
      limit: params.limit,
    });
    if (!res.data?.length) return textResponse('No SRC-20 market rows');
    const text = [
      `SRC-20 market table — ${res.total ?? res.data.length} tokens, sorted by ${params.sort} ${params.order}`,
      pagingLine(res.page, res.limit, res.total, res.totalPages),
      '---',
      createTable(res.data as Src20MarketRow[], [
        { key: 'tick', label: 'Tick' },
        { key: 'priceBTC', label: 'Price BTC' },
        { key: 'marketCapBTC', label: 'Mcap BTC' },
        { key: 'volume24hBTC', label: 'Vol 24h' },
        { key: 'holderCount', label: 'Holders' },
        { key: 'priceChange24hPercent', label: '24h %' },
        { key: 'primaryExchange', label: 'Exchange' },
        { key: 'dataQualityScore', label: 'Q' },
      ]),
      '',
      VOLUME_NOTE,
    ];
    return multiResponse({ type: 'text', text: text.join('\n') }, jsonBlock(res));
  }
}

export class GetSrc20HoldersTool extends ApiTool<
  z.input<typeof Src20HoldersParamsSchema>,
  Src20HoldersParams
> {
  public readonly name = 'get_src20_holders';
  public readonly description =
    'Holder snapshot of an SRC-20 tick at the current block: address and balance, largest first. Use it for concentration checks (top-10 share).';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      tick: { type: 'string', description: 'SRC-20 tick' },
      page: { type: 'number', minimum: 1, default: 1 },
      limit: { type: 'number', minimum: 1, maximum: 500, default: 100 },
    },
    required: ['tick'],
  };
  public readonly schema = Src20HoldersParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve SRC-20 holders';

  protected async perform(
    params: Src20HoldersParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const res = await client.getSrc20Holders(params.tick, {
      page: params.page,
      limit: params.limit,
    });
    if (!res.data?.length) return textResponse(`No holders recorded for ${params.tick}`);
    const text = [
      `Holders of ${params.tick} at block ${(res as { snapshot_block?: number }).snapshot_block ?? '?'}: ${res.total ?? res.data.length}`,
      pagingLine(res.page, res.limit, res.total, res.totalPages),
      '---',
      createTable(res.data as Src20HolderRow[], [
        { key: 'address', label: 'Address' },
        { key: 'balance', label: 'Balance' },
      ]),
    ];
    return multiResponse({ type: 'text', text: text.join('\n') }, jsonBlock(res));
  }
}

const txTable = (rows: TokenResponse[]) =>
  createTable(rows, [
    { key: 'op', label: 'Op' },
    { key: 'tick', label: 'Tick' },
    { key: 'amt', label: 'Amount', format: (v) => String(v ?? '') },
    { key: 'creator', label: 'From', format: short },
    { key: 'destination', label: 'To', format: short },
    { key: 'block_index', label: 'Block' },
    { key: 'tx_hash', label: 'Tx', format: short },
  ]);

export class GetSrc20TransactionsTool extends ApiTool<
  z.input<typeof Src20TransactionsParamsSchema>,
  Src20TransactionsParams
> {
  public readonly name = 'get_src20_transactions';
  public readonly description =
    'Valid SRC-20 transactions (DEPLOY / MINT / TRANSFER), newest first. Filter by tick, op and/or block_index; with a tick and no op, mints are shown.';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      tick: { type: 'string' },
      op: { type: 'string', enum: ['DEPLOY', 'MINT', 'TRANSFER'] },
      block_index: { type: 'number', minimum: 0 },
      page: { type: 'number', minimum: 1, default: 1 },
      limit: { type: 'number', minimum: 1, maximum: 500, default: 25 },
    },
    required: [],
  };
  public readonly schema = Src20TransactionsParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve SRC-20 transactions';

  protected async perform(
    params: Src20TransactionsParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const res = await client.getSrc20Transactions(
      { tick: params.tick, op: params.op, block_index: params.block_index },
      { page: params.page, limit: params.limit }
    );
    if (!res.data?.length) return textResponse('No SRC-20 transactions match');
    const scope = [
      params.tick && `tick ${params.tick}`,
      params.op && `op ${params.op}`,
      params.block_index !== undefined && `block ${params.block_index}`,
    ]
      .filter(Boolean)
      .join(', ');
    const text = [
      `SRC-20 transactions${scope ? ` (${scope})` : ''}: ${res.total ?? res.data.length}`,
      pagingLine(res.page, res.limit, res.total, res.totalPages),
      '---',
      txTable(res.data),
    ];
    return multiResponse({ type: 'text', text: text.join('\n') }, jsonBlock(res));
  }
}

export class GetSrc20TransactionTool extends ApiTool<
  z.input<typeof Src20TransactionParamsSchema>,
  Src20TransactionParams
> {
  public readonly name = 'get_src20_transaction';
  public readonly description =
    'Decode one SRC-20 transaction by its Bitcoin tx hash: op, tick, amount, creator, destination, block.';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: { tx_hash: { type: 'string', description: '64-hex Bitcoin transaction hash' } },
    required: ['tx_hash'],
  };
  public readonly schema = Src20TransactionParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve SRC-20 transaction';

  protected async perform(
    params: Src20TransactionParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const t = await client.getSrc20Transaction(params.tx_hash);
    if (!t) return textResponse(`No SRC-20 transaction ${params.tx_hash}`);
    const lines = [
      `SRC-20 ${t.op} — ${t.tick}`,
      '---',
      `Tx: ${t.tx_hash}`,
      `Block: ${t.block_index} (${t.block_time})`,
      `From: ${t.creator}${t.creator_name ? ` (${t.creator_name})` : ''}`,
      `To: ${t.destination}${t.destination_name ? ` (${t.destination_name})` : ''}`,
      `Amount: ${t.amt ?? 'n/a'} · Max: ${t.max ?? 'n/a'} · Limit: ${t.lim ?? 'n/a'} · Decimals: ${t.deci ?? 'n/a'}`,
    ];
    return multiResponse({ type: 'text', text: lines.join('\n') }, jsonBlock(t));
  }
}

export const src20MarketTools = {
  get_src20_market: GetSrc20MarketTool,
  get_src20_holders: GetSrc20HoldersTool,
  get_src20_transactions: GetSrc20TransactionsTool,
  get_src20_transaction: GetSrc20TransactionTool,
};

export function createSrc20MarketTools(apiClient?: StampchainClient) {
  return {
    get_src20_market: new GetSrc20MarketTool(apiClient),
    get_src20_holders: new GetSrc20HoldersTool(apiClient),
    get_src20_transactions: new GetSrc20TransactionsTool(apiClient),
    get_src20_transaction: new GetSrc20TransactionTool(apiClient),
  };
}
