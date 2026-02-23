/**
 * Zod schemas for balance and block-related tools
 */

import { z } from "zod";

/**
 * Schema for getting stamps owned by a Bitcoin address
 */
export const GetBalanceParamsSchema = z.object({
  address: z
    .string()
    .min(1, "Address is required")
    .describe("Bitcoin address to check"),
  page: z.number().int().min(1).optional().default(1),
  page_size: z.number().int().min(1).max(100).optional().default(20),
});

export type GetBalanceParams = z.infer<typeof GetBalanceParamsSchema>;

/**
 * Schema for getting stamps from a specific block
 */
export const GetBlockStampsParamsSchema = z.object({
  block_index: z
    .union([z.number(), z.string()])
    .refine(
      (val) => {
        const num = typeof val === "string" ? parseInt(val, 10) : val;
        return !isNaN(num) && num >= 0;
      },
      { message: "block_index must be a non-negative number" },
    )
    .transform((val) => {
      return typeof val === "string" ? parseInt(val, 10) : val;
    }),
});

export type GetBlockStampsParams = z.infer<typeof GetBlockStampsParamsSchema>;

/**
 * Schema for getting SRC-20 token balances for an address
 */
export const GetSrc20BalanceParamsSchema = z.object({
  address: z
    .string()
    .min(1, "Address is required")
    .describe("Bitcoin address to check SRC-20 balances"),
  tick: z
    .string()
    .optional()
    .describe("Optional: specific token ticker to check"),
});

export type GetSrc20BalanceParams = z.infer<typeof GetSrc20BalanceParamsSchema>;
