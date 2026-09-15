/**
 * Chain-level reads: health, blocks, stamps in a block, and SRC-101 names.
 */

import type { z } from 'zod';
import type { Tool as MCPTool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolResponse } from '../interfaces/tool.js';
import { multiResponse, textResponse } from '../interfaces/tool.js';
import { StampchainClient } from '../api/stampchain-client.js';
import type { BlockRow, Src101DeployRow } from '../api/types.js';
import { createTable, formatStampList } from '../utils/formatters.js';
import { ApiTool, jsonBlock, pagingLine } from './api-tool.js';
import {
  HealthParamsSchema,
  GetBlockParamsSchema,
  StampsInBlockParamsSchema,
  Src101DeploysParamsSchema,
  Src101WalletParamsSchema,
  type HealthParams,
  type GetBlockParams,
  type StampsInBlockParams,
  type Src101DeploysParams,
  type Src101WalletParams,
} from '../schemas/coverage.js';

const short = (v: unknown) =>
  typeof v === 'string' && v.length > 14 ? `${v.slice(0, 8)}…${v.slice(-4)}` : String(v ?? '');

export class GetHealthTool extends ApiTool<z.input<typeof HealthParamsSchema>, HealthParams> {
  public readonly name = 'get_health';
  public readonly description =
    'Health of stampchain.io and its indexer: API / DB / mempool / Counterparty status, indexed vs network block height (isSynced), total stamps and SRC-20 deployments. Call first when other tools error.';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {},
    required: [],
  };
  public readonly schema = HealthParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve health';

  protected async perform(_params: HealthParams, client: StampchainClient): Promise<ToolResponse> {
    const h = await client.getHealth();
    const s = h.services;
    const lines = [
      `stampchain.io: ${h.status}`,
      '---',
      `API ${s.api ? 'ok' : 'DOWN'} · indexer ${s.indexer ? 'ok' : 'DOWN'} · database ${s.database ? 'ok' : 'DOWN'} · mempool ${s.mempool ? 'ok' : 'DOWN'} · counterparty ${s.xcp ? 'ok' : 'DOWN'}`,
      `Blocks: indexed ${s.blockSync?.indexed} / network ${s.blockSync?.network} (${s.blockSync?.isSynced ? 'synced' : 'BEHIND'})`,
      `Totals: ${s.stats?.totalStamps?.toLocaleString()} stamps · ${s.stats?.src20Deployments?.toLocaleString()} SRC-20 deployments`,
    ];
    if (s.circuitBreaker)
      lines.push(
        `Circuit breaker: ${s.circuitBreaker.state} (${s.circuitBreaker.isHealthy ? 'healthy' : 'unhealthy'})`
      );
    return multiResponse({ type: 'text', text: lines.join('\n') }, jsonBlock(h));
  }
}

export class GetBlockTool extends ApiTool<z.input<typeof GetBlockParamsSchema>, GetBlockParams> {
  public readonly name = 'get_block';
  public readonly description =
    'A Bitcoin block as the Stamps indexer sees it, by height or hash; or, with last=N (1-50) and no block, the most recent N blocks. Returns block_time, hashes and tx_count.';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      block: { type: ['number', 'string'], description: 'Block height or block hash' },
      last: {
        type: 'number',
        minimum: 1,
        maximum: 50,
        description: 'The last N blocks instead of one block',
      },
    },
    required: [],
  };
  public readonly schema = GetBlockParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve block';

  protected async perform(params: GetBlockParams, client: StampchainClient): Promise<ToolResponse> {
    if (params.block !== undefined && params.block !== '') {
      const b = await client.getBlock(params.block as unknown as number);
      return multiResponse({ type: 'text', text: `Block ${params.block}` }, jsonBlock(b));
    }
    const rows = await client.getRecentBlocks(params.last ?? 1);
    if (!rows?.length) return textResponse('No blocks returned');
    const text = [
      `Last ${rows.length} block(s):`,
      '---',
      createTable(rows as BlockRow[], [
        { key: 'block_index', label: 'Height' },
        { key: 'block_time', label: 'Time' },
        { key: 'tx_count', label: 'Stamp txs' },
        { key: 'block_hash', label: 'Hash', format: short },
      ]),
    ];
    return multiResponse({ type: 'text', text: text.join('\n') }, jsonBlock(rows));
  }
}

export class GetStampsInBlockTool extends ApiTool<
  z.input<typeof StampsInBlockParamsSchema>,
  StampsInBlockParams
> {
  public readonly name = 'get_stamps_in_block';
  public readonly description =
    'Stamps minted in a block — the latest indexed block when block_index is omitted. Good for "what just got stamped".';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      block_index: { type: 'number', minimum: 0, description: 'Omit for the latest indexed block' },
    },
    required: [],
  };
  public readonly schema = StampsInBlockParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve stamps in block';

  protected async perform(
    params: StampsInBlockParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const res = await client.getStampsInBlock(params.block_index);
    const which = params.block_index ?? res.last_block;
    if (!res.data?.length) return textResponse(`No stamps in block ${which}`);
    return multiResponse(
      {
        type: 'text',
        text: `Block ${which}: ${res.data.length} stamp(s)\n${formatStampList(res.data, res.data.length, 1, res.data.length)}`,
      },
      jsonBlock(res)
    );
  }
}

export class GetSrc101DeploysTool extends ApiTool<
  z.input<typeof Src101DeploysParamsSchema>,
  Src101DeploysParams
> {
  public readonly name = 'get_src101_deploys';
  public readonly description =
    'SRC-101 deployments — the Bitcoin Name Service roots (e.g. BitNameService "btc" names): deploy tx, root/tick, name, pricing tiers (pri), mint limits, creator.';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      page: { type: 'number', minimum: 1, default: 1 },
      limit: { type: 'number', minimum: 1, maximum: 500, default: 20 },
    },
    required: [],
  };
  public readonly schema = Src101DeploysParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve SRC-101 deployments';

  protected async perform(
    params: Src101DeploysParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const res = await client.getSrc101Deploys({ page: params.page, limit: params.limit });
    if (!res.data?.length) return textResponse('No SRC-101 deployments');
    const text = [
      `SRC-101 deployments: ${res.total ?? res.data.length}`,
      pagingLine(res.page, res.limit, res.total, res.totalPages),
      '---',
      createTable(res.data as Src101DeployRow[], [
        { key: 'name', label: 'Name', format: (v) => String(v ?? '') },
        { key: 'tick', label: 'Root', format: (v) => String(v ?? '') },
        { key: 'block_index', label: 'Block' },
        { key: 'creator', label: 'Creator', format: short },
        { key: 'tx_hash', label: 'Deploy tx', format: short },
      ]),
    ];
    return multiResponse({ type: 'text', text: text.join('\n') }, jsonBlock(res));
  }
}

export class GetSrc101WalletTool extends ApiTool<
  z.input<typeof Src101WalletParamsSchema>,
  Src101WalletParams
> {
  public readonly name = 'get_src101_wallet';
  public readonly description =
    'SRC-101 names (Bitcoin Name Service tokens) held by an address. With deploy_hash: names under that root (primary first). Without: every SRC-101 balance the indexer has for the address.';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      address: { type: 'string', description: 'Bitcoin address' },
      deploy_hash: { type: 'string', description: 'Restrict to one SRC-101 root (deploy tx hash)' },
    },
    required: ['address'],
  };
  public readonly schema = Src101WalletParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve SRC-101 names';

  protected async perform(
    params: Src101WalletParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const res = await client.getSrc101Wallet(params.address, params.deploy_hash);
    const rows = Array.isArray(res.data) ? (res.data as Record<string, unknown>[]) : [];
    if (!rows.length)
      return textResponse(
        `No SRC-101 names recorded for ${params.address}${params.deploy_hash ? ` under ${params.deploy_hash}` : ''}`
      );
    return multiResponse(
      { type: 'text', text: `SRC-101 names held by ${params.address}: ${rows.length}` },
      jsonBlock(res)
    );
  }
}

export const chainTools = {
  get_health: GetHealthTool,
  get_block: GetBlockTool,
  get_stamps_in_block: GetStampsInBlockTool,
  get_src101_deploys: GetSrc101DeploysTool,
  get_src101_wallet: GetSrc101WalletTool,
};

export function createChainTools(apiClient?: StampchainClient) {
  return {
    get_health: new GetHealthTool(apiClient),
    get_block: new GetBlockTool(apiClient),
    get_stamps_in_block: new GetStampsInBlockTool(apiClient),
    get_src101_deploys: new GetSrc101DeploysTool(apiClient),
    get_src101_wallet: new GetSrc101WalletTool(apiClient),
  };
}
