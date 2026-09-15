/**
 * Wallet views: stamps held, SRC-20 balances, and the combined balance call.
 */

import type { z } from 'zod';
import type { Tool as MCPTool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolResponse } from '../interfaces/tool.js';
import { multiResponse, textResponse } from '../interfaces/tool.js';
import { StampchainClient } from '../api/stampchain-client.js';
import type { Src20BalanceRow, WalletStampRow } from '../api/types.js';
import { createTable } from '../utils/formatters.js';
import { ApiTool, jsonBlock, pagingLine } from './api-tool.js';
import {
  WalletStampsParamsSchema,
  WalletBalanceParamsSchema,
  Src20BalanceParamsSchema,
  type WalletStampsParams,
  type WalletBalanceParams,
  type Src20BalanceParams,
} from '../schemas/coverage.js';

const stampsTable = (rows: WalletStampRow[]) =>
  createTable(rows, [
    { key: 'stamp', label: 'Stamp' },
    { key: 'cpid', label: 'CPID' },
    { key: 'balance', label: 'Held', format: (v) => String(v ?? '') },
    { key: 'supply', label: 'Supply' },
    { key: 'stamp_mimetype', label: 'Type' },
    { key: 'block_index', label: 'Block' },
  ]);

const src20Table = (rows: Src20BalanceRow[]) =>
  createTable(rows, [
    { key: 'tick', label: 'Tick' },
    { key: 'amt', label: 'Amount', format: (v) => String(v ?? '').replace(/\.?0+$/, '') },
    { key: 'last_update', label: 'Last update block' },
  ]);

export class GetWalletStampsTool extends ApiTool<
  z.input<typeof WalletStampsParamsSchema>,
  WalletStampsParams
> {
  public readonly name = 'get_wallet_stamps';
  public readonly description =
    'Stamps held by a Bitcoin address with per-stamp balance and, when the indexer has it, value. sort_by: DESC/ASC by stamp number, value_desc, value_asc, quantity_desc, quantity_asc, recent_desc, recent_asc.';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      address: { type: 'string', description: 'Bitcoin address' },
      sort_by: {
        type: 'string',
        enum: [
          'DESC',
          'ASC',
          'value_desc',
          'value_asc',
          'quantity_desc',
          'quantity_asc',
          'stamp_desc',
          'stamp_asc',
          'recent_desc',
          'recent_asc',
        ],
        default: 'DESC',
      },
      page: { type: 'number', minimum: 1, default: 1 },
      limit: { type: 'number', minimum: 1, maximum: 500, default: 50 },
    },
    required: ['address'],
  };
  public readonly schema = WalletStampsParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve wallet stamps';

  protected async perform(
    params: WalletStampsParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const res = await client.getWalletStamps(params.address, params.sort_by, {
      page: params.page,
      limit: params.limit,
    });
    if (!res.data?.length) return textResponse(`${params.address} holds no stamps`);
    const text = [
      `Stamps held by ${params.address}: ${res.total ?? res.data.length}`,
      pagingLine(res.page, res.limit, res.total, res.totalPages),
      '---',
      stampsTable(res.data),
    ];
    return multiResponse({ type: 'text', text: text.join('\n') }, jsonBlock(res));
  }
}

export class GetSrc20BalanceTool extends ApiTool<
  z.input<typeof Src20BalanceParamsSchema>,
  Src20BalanceParams
> {
  public readonly name = 'get_src20_balance';
  public readonly description =
    'SRC-20 token balances of a Bitcoin address — every tick, or one tick when given. Amounts are token units (see the deploy for decimals).';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      address: { type: 'string', description: 'Bitcoin address' },
      tick: { type: 'string', description: 'One tick; omit for all balances' },
      page: { type: 'number', minimum: 1, default: 1 },
      limit: { type: 'number', minimum: 1, maximum: 500, default: 100 },
    },
    required: ['address'],
  };
  public readonly schema = Src20BalanceParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve SRC-20 balances';

  protected async perform(
    params: Src20BalanceParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const res = await client.getSrc20Balance(params.address, params.tick, {
      page: params.page,
      limit: params.limit,
    });
    if (!res.data?.length) {
      return textResponse(
        params.tick
          ? `${params.address} holds no ${params.tick}`
          : `${params.address} holds no SRC-20 tokens`
      );
    }
    const text = [
      `SRC-20 balances of ${params.address}${params.tick ? ` (${params.tick})` : ''}: ${res.total ?? res.data.length}`,
      pagingLine(res.page, res.limit, res.total, res.totalPages),
      '---',
      src20Table(res.data),
    ];
    return multiResponse({ type: 'text', text: text.join('\n') }, jsonBlock(res));
  }
}

export class GetWalletBalanceTool extends ApiTool<
  z.input<typeof WalletBalanceParamsSchema>,
  WalletBalanceParams
> {
  public readonly name = 'get_wallet_balance';
  public readonly description =
    'Combined view of a Bitcoin address in one call: BTC balance, stamps held (with UTXO binding info) and SRC-20 balances.';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      address: { type: 'string', description: 'Bitcoin address' },
      page: { type: 'number', minimum: 1, default: 1 },
      limit: { type: 'number', minimum: 1, maximum: 500, default: 50 },
    },
    required: ['address'],
  };
  public readonly schema = WalletBalanceParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve wallet balance';

  protected async perform(
    params: WalletBalanceParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const res = await client.getWalletBalance(params.address, {
      page: params.page,
      limit: params.limit,
    });
    const stamps = res.data?.stamps ?? [];
    const src20 = res.data?.src20 ?? [];
    const lines = [`Balance of ${params.address} (block ${res.last_block ?? '?'})`, '---'];
    lines.push(`BTC: ${res.btc ? JSON.stringify(res.btc) : 'not reported'}`);
    lines.push(
      `Stamps: ${res.total ?? stamps.length}${stamps.length ? `\n${stampsTable(stamps)}` : ''}`
    );
    lines.push(`SRC-20 tokens: ${src20.length}${src20.length ? `\n${src20Table(src20)}` : ''}`);
    lines.push(pagingLine(res.page, res.limit, res.total, res.totalPages));
    return multiResponse({ type: 'text', text: lines.join('\n') }, jsonBlock(res));
  }
}

export const walletTools = {
  get_wallet_stamps: GetWalletStampsTool,
  get_src20_balance: GetSrc20BalanceTool,
  get_wallet_balance: GetWalletBalanceTool,
};

export function createWalletTools(apiClient?: StampchainClient) {
  return {
    get_wallet_stamps: new GetWalletStampsTool(apiClient),
    get_src20_balance: new GetSrc20BalanceTool(apiClient),
    get_wallet_balance: new GetWalletBalanceTool(apiClient),
  };
}
