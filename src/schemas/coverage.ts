/**
 * Parameter schemas for the read-only coverage tools (dispensers, holders,
 * activity, wallets, SRC-20 market / balances / holders / transactions,
 * SRC-101, chain). One schema per tool; all paging is page/limit like the API.
 */

import { z } from 'zod';

const page = z.number().int().positive().max(100000).optional().default(1).describe('Page number');
const limit = (def: number, max = 500) =>
  z
    .number()
    .int()
    .positive()
    .max(max)
    .optional()
    .default(def)
    .describe(`Rows per page (max ${max})`);
const stampId = z
  .union([z.number().int(), z.string().min(1)])
  .describe('Stamp number, tx hash, or CPID');
const address = z.string().min(26).max(90).describe('Bitcoin address');
const tick = z.string().min(1).max(32).describe('SRC-20 tick');

export const StampIdPagedParamsSchema = z.object({ stamp_id: stampId, page, limit: limit(50) });
export type StampIdPagedParams = z.infer<typeof StampIdPagedParamsSchema>;

export const DispensersByAddressParamsSchema = z.object({
  address,
  status: z.enum(['open', 'closed']).optional().describe('Filter by dispenser status'),
  page,
  limit: limit(50),
});
export type DispensersByAddressParams = z.infer<typeof DispensersByAddressParamsSchema>;

export const StampActivityParamsSchema = z.object({
  stamp_id: stampId,
  kind: z
    .enum(['sends', 'dispenses'])
    .optional()
    .default('sends')
    .describe('sends = owner-to-owner transfers; dispenses = purchases from dispensers'),
  page,
  limit: limit(50),
});
export type StampActivityParams = z.infer<typeof StampActivityParamsSchema>;

export const WalletStampsParamsSchema = z.object({
  address,
  sort_by: z
    .enum([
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
    ])
    .optional()
    .default('DESC'),
  page,
  limit: limit(50),
});
export type WalletStampsParams = z.infer<typeof WalletStampsParamsSchema>;

export const WalletBalanceParamsSchema = z.object({ address, page, limit: limit(50) });
export type WalletBalanceParams = z.infer<typeof WalletBalanceParamsSchema>;

export const Src20MarketParamsSchema = z.object({
  tick: tick.optional().describe('One tick; omit for the ranked table'),
  sort: z
    .enum(['market_cap_usd', 'volume_24h_btc', 'price_change_24h_percent'])
    .optional()
    .default('market_cap_usd'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
  page,
  limit: limit(25),
});
export type Src20MarketParams = z.infer<typeof Src20MarketParamsSchema>;

export const Src20BalanceParamsSchema = z.object({
  address,
  tick: tick.optional().describe('One tick; omit for every balance'),
  page,
  limit: limit(100),
});
export type Src20BalanceParams = z.infer<typeof Src20BalanceParamsSchema>;

export const Src20HoldersParamsSchema = z.object({ tick, page, limit: limit(100) });
export type Src20HoldersParams = z.infer<typeof Src20HoldersParamsSchema>;

export const Src20TransactionsParamsSchema = z.object({
  tick: tick.optional(),
  op: z.enum(['DEPLOY', 'MINT', 'TRANSFER']).optional().describe('Operation filter'),
  block_index: z.number().int().nonnegative().optional().describe('Restrict to one block'),
  page,
  limit: limit(25),
});
export type Src20TransactionsParams = z.infer<typeof Src20TransactionsParamsSchema>;

export const Src20TransactionParamsSchema = z.object({
  tx_hash: z.string().regex(/^[0-9a-fA-F]{64}$/, 'tx_hash must be a 64-hex transaction hash'),
});
export type Src20TransactionParams = z.infer<typeof Src20TransactionParamsSchema>;

export const Src101DeploysParamsSchema = z.object({ page, limit: limit(20) });
export type Src101DeploysParams = z.infer<typeof Src101DeploysParamsSchema>;

export const Src101WalletParamsSchema = z.object({
  address,
  deploy_hash: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .optional()
    .describe('Restrict to one SRC-101 root (deploy tx hash)'),
});
export type Src101WalletParams = z.infer<typeof Src101WalletParamsSchema>;

export const GetBlockParamsSchema = z.object({
  block: z
    .union([z.number().int().nonnegative(), z.string().min(1)])
    .optional()
    .describe('Block height or hash'),
  last: z
    .number()
    .int()
    .positive()
    .max(50)
    .optional()
    .describe('Instead of one block: the last N blocks'),
});
export type GetBlockParams = z.infer<typeof GetBlockParamsSchema>;

export const StampsInBlockParamsSchema = z.object({
  block_index: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe('Omit for the latest indexed block'),
});
export type StampsInBlockParams = z.infer<typeof StampsInBlockParamsSchema>;

export const HealthParamsSchema = z.object({});
export type HealthParams = z.infer<typeof HealthParamsSchema>;
