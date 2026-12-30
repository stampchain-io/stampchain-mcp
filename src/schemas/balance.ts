/**
 * Zod schemas for balance and block-related tools
 */

import { z } from "zod";

/**
 * Mainnet Bitcoin address: bech32 segwit / taproot (bc1q..., bc1p...),
 * legacy P2PKH (1...) or P2SH (3...).
 */
export const BITCOIN_ADDRESS_REGEX =
  /^(?:bc1[qp][ac-hj-np-z02-9]{38,58}|BC1[QP][AC-HJ-NP-Z02-9]{38,58}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/;

const BitcoinAddressSchema = z
  .string()
  .min(1, "Address is required")
  .regex(BITCOIN_ADDRESS_REGEX, "Invalid Bitcoin address format");

/**
 * Schema for getting stamps owned by a Bitcoin address
 */
export const GetBalanceParamsSchema = z.object({
  address: BitcoinAddressSchema.describe("Bitcoin address to check"),
  page: z.number().int().min(1).optional().default(1),
  page_size: z.number().int().min(1).max(100).optional().default(20),
});

export type GetBalanceParams = z.infer<typeof GetBalanceParamsSchema>;

/**
 * Schema for getting stamps from a specific block
 */
export const GetBlockStampsParamsSchema = z.object({
  block_index: z
    .union([
      z.number().int().nonnegative(),
      z.string().regex(/^\d+$/, "block_index must be a non-negative integer"),
    ])
    .transform((val) => (typeof val === "string" ? parseInt(val, 10) : val)),
});

export type GetBlockStampsParams = z.infer<typeof GetBlockStampsParamsSchema>;

/**
 * Schema for getting SRC-20 token balances for an address
 */
export const GetSrc20BalanceParamsSchema = z.object({
  address: BitcoinAddressSchema.describe(
    "Bitcoin address to check SRC-20 balances",
  ),
  tick: z
    .string()
    .min(1)
    .optional()
    .describe("Optional: specific token ticker to check"),
  page: z.number().int().min(1).optional().default(1),
  page_size: z.number().int().min(1).max(100).optional().default(20),
});

export type GetSrc20BalanceParams = z.infer<typeof GetSrc20BalanceParamsSchema>;
