/**
 * Dispensers, holders and transfer activity for a stamp — the market side of
 * a stamp that the explorer exposes but the server did not.
 */

import type { z } from 'zod';
import type { Tool as MCPTool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolResponse, ToolContext } from '../interfaces/tool.js';
import { multiResponse, textResponse } from '../interfaces/tool.js';
import { StampchainClient } from '../api/stampchain-client.js';
import type { DispenserRow, DispenseRow, HolderRow, SendRow } from '../api/types.js';
import { createTable } from '../utils/formatters.js';
import { ApiTool, jsonBlock, pagingLine } from './api-tool.js';
import {
  StampIdPagedParamsSchema,
  DispensersByAddressParamsSchema,
  StampActivityParamsSchema,
  type StampIdPagedParams,
  type DispensersByAddressParams,
  type StampActivityParams,
} from '../schemas/coverage.js';

const short = (v: unknown) =>
  typeof v === 'string' && v.length > 14 ? `${v.slice(0, 8)}…${v.slice(-4)}` : String(v ?? '');

const pagedStampInput = (extra: Record<string, unknown> = {}): MCPTool['inputSchema'] => ({
  type: 'object',
  properties: {
    stamp_id: { type: ['number', 'string'], description: 'Stamp number, tx hash, or CPID' },
    ...extra,
    page: { type: 'number', description: 'Page number', minimum: 1, default: 1 },
    limit: { type: 'number', description: 'Rows per page', minimum: 1, maximum: 500, default: 50 },
  },
  required: ['stamp_id'],
});

function formatDispensers(rows: DispenserRow[]): string {
  return createTable(rows, [
    { key: 'status', label: 'Status' },
    { key: 'btcrate', label: 'BTC/unit' },
    { key: 'give_remaining', label: 'Remaining' },
    { key: 'give_quantity', label: 'Per dispense' },
    { key: 'escrow_quantity', label: 'Escrowed' },
    { key: 'source', label: 'Seller', format: short },
    { key: 'tx_hash', label: 'Dispenser tx', format: short },
  ]);
}

/** Counterparty dispensers for one stamp — the on-chain listings */
export class GetStampDispensersTool extends ApiTool<
  z.input<typeof StampIdPagedParamsSchema>,
  StampIdPagedParams
> {
  public readonly name = 'get_stamp_dispensers';
  public readonly description =
    'Counterparty dispensers for a stamp — the on-chain listings. Each row: seller (source/origin), price per unit in BTC (btcrate) and satoshis (satoshirate), give_remaining, escrow, status open/closed, dispenser tx. An open dispenser with give_remaining > 0 is a live offer; the lowest btcrate among them is the floor. Read-only: buying is a wallet action by the user.';
  public readonly inputSchema = pagedStampInput();
  public readonly schema = StampIdPagedParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve dispensers';

  protected async perform(
    params: StampIdPagedParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const res = await client.getStampDispensers(params.stamp_id, {
      page: params.page,
      limit: params.limit,
    });
    if (!res.data?.length)
      return textResponse(`No dispensers recorded for stamp ${params.stamp_id}`);
    const open = res.data.filter((d) => d.status === 'open' && d.give_remaining > 0);
    const floor = open.length ? Math.min(...open.map((d) => d.btcrate)) : null;
    const head = [
      `Dispensers for stamp ${params.stamp_id}: ${res.total ?? res.data.length} total, ${open.length} open on this page` +
        (floor !== null ? `, floor ${floor} BTC` : ''),
      pagingLine(res.page, res.limit, res.total, res.totalPages),
      '---',
      formatDispensers(res.data),
    ];
    return multiResponse({ type: 'text', text: head.join('\n') }, jsonBlock(res));
  }
}

/** Dispensers opened by an address */
export class GetDispensersByAddressTool extends ApiTool<
  z.input<typeof DispensersByAddressParamsSchema>,
  DispensersByAddressParams
> {
  public readonly name = 'get_dispensers_by_address';
  public readonly description =
    'Every dispenser a Bitcoin address has opened (what a seller currently lists), optionally filtered by status open / closed.';
  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      address: { type: 'string', description: 'Bitcoin address of the seller' },
      status: {
        type: 'string',
        enum: ['open', 'closed'],
        description: 'Filter by dispenser status',
      },
      page: { type: 'number', minimum: 1, default: 1 },
      limit: { type: 'number', minimum: 1, maximum: 500, default: 50 },
    },
    required: ['address'],
  };
  public readonly schema = DispensersByAddressParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve dispensers for address';

  protected async perform(
    params: DispensersByAddressParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const res = await client.getDispensersByAddress(params.address, params.status, {
      page: params.page,
      limit: params.limit,
    });
    if (!res.data?.length)
      return textResponse(
        `No ${params.status ?? ''} dispensers for ${params.address}`.replace('  ', ' ')
      );
    const text = [
      `Dispensers opened by ${params.address}${params.status ? ` (${params.status})` : ''}: ${res.total ?? res.data.length}`,
      pagingLine(res.page, res.limit, res.total, res.totalPages),
      '---',
      createTable(res.data, [
        { key: 'cpid', label: 'CPID' },
        { key: 'status', label: 'Status' },
        { key: 'btcrate', label: 'BTC/unit' },
        { key: 'give_remaining', label: 'Remaining' },
        { key: 'block_index', label: 'Block' },
        { key: 'tx_hash', label: 'Dispenser tx', format: short },
      ]),
    ];
    return multiResponse({ type: 'text', text: text.join('\n') }, jsonBlock(res));
  }
}

/** Holders of a stamp */
export class GetStampHoldersTool extends ApiTool<
  z.input<typeof StampIdPagedParamsSchema>,
  StampIdPagedParams
> {
  public readonly name = 'get_stamp_holders';
  public readonly description =
    'Who holds a stamp: address, amount held and percentage of supply. Art stamps usually have supply 1; SRC-721 and editioned stamps spread across many holders.';
  public readonly inputSchema = pagedStampInput();
  public readonly schema = StampIdPagedParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve holders';

  protected async perform(
    params: StampIdPagedParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const res = await client.getStampHolders(params.stamp_id, {
      page: params.page,
      limit: params.limit,
    });
    if (!res.data?.length) return textResponse(`No holders recorded for stamp ${params.stamp_id}`);
    const text = [
      `Holders of stamp ${params.stamp_id}: ${res.total ?? res.data.length}`,
      pagingLine(res.page, res.limit, res.total, res.totalPages),
      '---',
      createTable(res.data as HolderRow[], [
        { key: 'address', label: 'Address' },
        { key: 'amt', label: 'Amount' },
        { key: 'percentage', label: '% of supply', format: (v) => `${v}%` },
      ]),
    ];
    return multiResponse({ type: 'text', text: text.join('\n') }, jsonBlock(res));
  }
}

/** Sends or dispenses history */
export class GetStampActivityTool extends ApiTool<
  z.input<typeof StampActivityParamsSchema>,
  StampActivityParams
> {
  public readonly name = 'get_stamp_activity';
  public readonly description =
    "Transfer history for a stamp. kind='sends' = Counterparty sends (owner to owner); kind='dispenses' = purchases from dispensers, with the BTC paid. Newest first.";
  public readonly inputSchema = pagedStampInput({
    kind: {
      type: 'string',
      enum: ['sends', 'dispenses'],
      description: 'sends (default) or dispenses',
      default: 'sends',
    },
  });
  public readonly schema = StampActivityParamsSchema;
  protected readonly fallbackMessage = 'Failed to retrieve stamp activity';

  protected async perform(
    params: StampActivityParams,
    client: StampchainClient
  ): Promise<ToolResponse> {
    const paging = { page: params.page, limit: params.limit };
    if (params.kind === 'dispenses') {
      const res = await client.getStampDispenses(params.stamp_id, paging);
      if (!res.data?.length)
        return textResponse(`No dispenses recorded for stamp ${params.stamp_id}`);
      const text = [
        `Dispenses (purchases) of stamp ${params.stamp_id}: ${res.total ?? res.data.length}`,
        pagingLine(res.page, res.limit, res.total, res.totalPages),
        '---',
        createTable(res.data as DispenseRow[], [
          { key: 'block_index', label: 'Block' },
          { key: 'btc_amount', label: 'BTC paid' },
          { key: 'dispense_quantity', label: 'Qty' },
          { key: 'destination', label: 'Buyer', format: short },
          { key: 'source', label: 'Seller', format: short },
          { key: 'tx_hash', label: 'Tx', format: short },
        ]),
      ];
      return multiResponse({ type: 'text', text: text.join('\n') }, jsonBlock(res));
    }
    const res = await client.getStampSends(params.stamp_id, paging);
    if (!res.data?.length) return textResponse(`No sends recorded for stamp ${params.stamp_id}`);
    const text = [
      `Sends of stamp ${params.stamp_id}: ${res.total ?? res.data.length}`,
      pagingLine(res.page, res.limit, res.total, res.totalPages),
      '---',
      createTable(res.data as SendRow[], [
        { key: 'block_index', label: 'Block' },
        { key: 'block_time', label: 'Time', format: (v) => String(v ?? '').slice(0, 10) },
        { key: 'quantity', label: 'Qty' },
        { key: 'source', label: 'From', format: short },
        { key: 'destination', label: 'To', format: short },
        { key: 'status', label: 'Status' },
        { key: 'tx_hash', label: 'Tx', format: short },
      ]),
    ];
    return multiResponse({ type: 'text', text: text.join('\n') }, jsonBlock(res));
  }
}

export const dispenserTools = {
  get_stamp_dispensers: GetStampDispensersTool,
  get_dispensers_by_address: GetDispensersByAddressTool,
  get_stamp_holders: GetStampHoldersTool,
  get_stamp_activity: GetStampActivityTool,
};

export function createDispenserTools(apiClient?: StampchainClient) {
  return {
    get_stamp_dispensers: new GetStampDispensersTool(apiClient),
    get_dispensers_by_address: new GetDispensersByAddressTool(apiClient),
    get_stamp_holders: new GetStampHoldersTool(apiClient),
    get_stamp_activity: new GetStampActivityTool(apiClient),
  };
}
