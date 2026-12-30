/**
 * Balance and block-related MCP tools implementation
 * These tools provide access to address balances and block data
 */

import type { z } from "zod";
import type { Tool as MCPTool } from "@modelcontextprotocol/sdk/types.js";
import type { ToolResponse, ToolContext } from "../interfaces/tool.js";
import { textResponse, multiResponse, BaseTool } from "../interfaces/tool.js";
import { ToolExecutionError, ValidationError } from "../utils/errors.js";
import { StampchainClient } from "../api/stampchain-client.js";
import {
  GetBalanceParamsSchema,
  GetBlockStampsParamsSchema,
  GetSrc20BalanceParamsSchema,
  type GetBalanceParams,
  type GetBlockStampsParams,
  type GetSrc20BalanceParams,
} from "../schemas/balance.js";

/**
 * Tool for retrieving stamps owned by a Bitcoin address
 */
export class GetBalanceTool extends BaseTool<
  z.input<typeof GetBalanceParamsSchema>,
  GetBalanceParams
> {
  public readonly name = "get_balance";

  public readonly description =
    "Retrieve the stamps, SRC-20 token balances and BTC balance held by a specific Bitcoin address";

  public readonly inputSchema: MCPTool["inputSchema"] = {
    type: "object",
    properties: {
      address: {
        type: "string",
        description: "Bitcoin address to check stamp holdings for",
      },
      page: {
        type: "number",
        description: "Page number",
        minimum: 1,
        default: 1,
      },
      page_size: {
        type: "number",
        description: "Items per page",
        minimum: 1,
        maximum: 100,
        default: 20,
      },
    },
    required: ["address"],
  };

  public readonly schema = GetBalanceParamsSchema;

  public readonly metadata = {
    version: "1.0.0",
    tags: ["balance", "address", "query"],
    requiresNetwork: true,
    apiDependencies: ["stampchain"],
  };

  private apiClient: StampchainClient;

  constructor(apiClient?: StampchainClient) {
    super();
    this.apiClient = apiClient || new StampchainClient();
  }

  public async execute(
    params: GetBalanceParams,
    context?: ToolContext,
  ): Promise<ToolResponse> {
    try {
      context?.logger?.info("Executing get_balance tool", { params });

      const validatedParams = this.validateParams(params);

      const balanceData = await this.apiClient.getBalance(
        validatedParams.address,
        { page: validatedParams.page, limit: validatedParams.page_size },
      );

      if (!balanceData) {
        return textResponse(
          `No data found for address ${validatedParams.address}`,
        );
      }

      const stamps = balanceData.data?.stamps ?? [];
      const src20 = balanceData.data?.src20 ?? [];
      const btc = balanceData.btc;
      const page = balanceData.page ?? validatedParams.page;
      const limit = balanceData.limit ?? validatedParams.page_size;

      const lines = [`Address: ${btc?.address ?? validatedParams.address}`];
      if (btc) {
        lines.push(`BTC Balance: ${btc.balance} BTC`);
        if (btc.unconfirmedBalance) {
          lines.push(`Unconfirmed: ${btc.unconfirmedBalance} BTC`);
        }
      }
      lines.push(`Total Items (stamps + SRC-20): ${balanceData.total ?? 0}`);
      lines.push("---");

      if (stamps.length > 0) {
        lines.push("Stamp Holdings:");
        stamps.forEach((stamp, index) => {
          lines.push(
            `\n${(page - 1) * limit + index + 1}. Stamp #${stamp.stamp ?? "N/A"}`,
          );
          lines.push(`   CPID: ${stamp.cpid || "N/A"}`);
          if (stamp.ident) {
            lines.push(`   Type: ${stamp.ident}`);
          }
          if (stamp.balance !== undefined && stamp.balance !== null) {
            lines.push(`   Quantity: ${stamp.balance}`);
          }
        });
      } else {
        lines.push("No stamps found on this page.");
      }

      if (src20.length > 0) {
        lines.push("\nSRC-20 Balances:");
        src20.forEach((token, index) => {
          lines.push(`${index + 1}. ${token.tick}: ${token.amt}`);
        });
      }

      const totalPages =
        balanceData.totalPages ??
        Math.ceil((balanceData.total ?? 0) / Math.max(limit, 1));
      if (totalPages > 1) {
        lines.push(`\nPage ${page} of ${totalPages}`);
      }

      return multiResponse(
        { type: "text", text: lines.join("\n") },
        {
          type: "text",
          text: `\n\nRaw Data:\n${JSON.stringify(balanceData, null, 2)}`,
        },
      );
    } catch (error) {
      context?.logger?.error("Error executing get_balance tool", { error });

      if (error instanceof ValidationError) {
        throw error;
      }

      if (error instanceof ToolExecutionError) {
        throw error;
      }

      throw new ToolExecutionError(
        "Failed to retrieve balance",
        this.name,
        error,
      );
    }
  }
}

/**
 * Tool for retrieving stamps from a specific block
 */
export class GetBlockStampsTool extends BaseTool<
  z.input<typeof GetBlockStampsParamsSchema>,
  GetBlockStampsParams
> {
  public readonly name = "get_block_stamps";

  public readonly description =
    "Retrieve all Bitcoin stamps created in a specific block by block index";

  public readonly inputSchema: MCPTool["inputSchema"] = {
    type: "object",
    properties: {
      block_index: {
        type: ["number", "string"],
        description: "The block index to retrieve stamps from",
      },
    },
    required: ["block_index"],
  };

  public readonly schema = GetBlockStampsParamsSchema;

  public readonly metadata = {
    version: "1.0.0",
    tags: ["block", "stamps", "query"],
    requiresNetwork: true,
    apiDependencies: ["stampchain"],
  };

  private apiClient: StampchainClient;

  constructor(apiClient?: StampchainClient) {
    super();
    this.apiClient = apiClient || new StampchainClient();
  }

  public async execute(
    params: GetBlockStampsParams,
    context?: ToolContext,
  ): Promise<ToolResponse> {
    try {
      context?.logger?.info("Executing get_block_stamps tool", { params });

      const validatedParams = this.validateParams(params);

      const blockData = await this.apiClient.getBlock(
        validatedParams.block_index,
      );

      if (!blockData) {
        return textResponse(
          `No data found for block ${validatedParams.block_index}`,
        );
      }

      const lines = [
        `Block #${blockData.block_index}`,
        `Block Hash: ${blockData.block_hash}`,
        `Block Time: ${new Date(blockData.block_time).toLocaleString()}`,
        `Stamp Count: ${blockData.stamp_count}`,
        "---",
      ];

      if (blockData.stamps && blockData.stamps.length > 0) {
        lines.push("Stamps in this block:");
        blockData.stamps.forEach((stampData, index) => {
          const stamp = stampData.data?.stamp || stampData;
          lines.push(`\n${index + 1}. Stamp #${stamp.stamp || "N/A"}`);
          lines.push(`   CPID: ${stamp.cpid || "N/A"}`);
          lines.push(`   Creator: ${stamp.creator || "N/A"}`);
          lines.push(`   Type: ${stamp.ident || "N/A"}`);
          lines.push(`   TX: ${stamp.tx_hash || "N/A"}`);
        });
      } else {
        lines.push("No stamps found in this block.");
      }

      return multiResponse(
        { type: "text", text: lines.join("\n") },
        {
          type: "text",
          text: `\n\nRaw Data:\n${JSON.stringify(blockData, null, 2)}`,
        },
      );
    } catch (error) {
      context?.logger?.error("Error executing get_block_stamps tool", {
        error,
      });

      if (error instanceof ValidationError) {
        throw error;
      }

      if (error instanceof ToolExecutionError) {
        throw error;
      }

      throw new ToolExecutionError(
        "Failed to retrieve block stamps",
        this.name,
        error,
      );
    }
  }
}

/**
 * Tool for retrieving SRC-20 token balances for an address
 */
export class GetSrc20BalanceTool extends BaseTool<
  z.input<typeof GetSrc20BalanceParamsSchema>,
  GetSrc20BalanceParams
> {
  public readonly name = "get_src20_balance";

  public readonly description =
    "Retrieve SRC-20 token balances for a Bitcoin address, optionally filtered by specific token ticker";

  public readonly inputSchema: MCPTool["inputSchema"] = {
    type: "object",
    properties: {
      address: {
        type: "string",
        description: "Bitcoin address to check SRC-20 token balances for",
      },
      tick: {
        type: "string",
        description: "Optional: specific token ticker to check balance for",
      },
      page: {
        type: "number",
        description: "Page number (ignored when tick is given)",
        minimum: 1,
        default: 1,
      },
      page_size: {
        type: "number",
        description: "Items per page (ignored when tick is given)",
        minimum: 1,
        maximum: 100,
        default: 20,
      },
    },
    required: ["address"],
  };

  public readonly schema = GetSrc20BalanceParamsSchema;

  public readonly metadata = {
    version: "1.0.0",
    tags: ["balance", "src20", "tokens", "query"],
    requiresNetwork: true,
    apiDependencies: ["stampchain"],
  };

  private apiClient: StampchainClient;

  constructor(apiClient?: StampchainClient) {
    super();
    this.apiClient = apiClient || new StampchainClient();
  }

  public async execute(
    params: GetSrc20BalanceParams,
    context?: ToolContext,
  ): Promise<ToolResponse> {
    try {
      context?.logger?.info("Executing get_src20_balance tool", { params });

      const validatedParams = this.validateParams(params);

      if (validatedParams.tick) {
        // Get balance for specific token
        const tokenResponse = await this.apiClient.getSrc20TokenBalance(
          validatedParams.address,
          validatedParams.tick,
        );
        const tokenBalance = tokenResponse?.data;

        if (!tokenBalance) {
          return textResponse(
            `No ${validatedParams.tick} balance found for address ${validatedParams.address}`,
          );
        }

        const lines = [
          `SRC-20 Balance for ${tokenBalance.address ?? validatedParams.address}`,
          "---",
          `Token: ${tokenBalance.tick}`,
          `Amount: ${tokenBalance.amt}`,
        ];
        if (tokenBalance.block_time) {
          lines.push(
            `Last Updated: ${new Date(tokenBalance.block_time).toLocaleString()}`,
          );
        }

        return multiResponse(
          { type: "text", text: lines.join("\n") },
          {
            type: "text",
            text: `\n\nRaw Data:\n${JSON.stringify(tokenResponse, null, 2)}`,
          },
        );
      }

      // Get all SRC-20 balances
      const balanceData = await this.apiClient.getSrc20Balance(
        validatedParams.address,
        { page: validatedParams.page, limit: validatedParams.page_size },
      );
      const balances = balanceData?.data ?? [];

      if (balances.length === 0) {
        return textResponse(
          `No SRC-20 token balances found for address ${validatedParams.address}`,
        );
      }

      const lines = [
        `SRC-20 Balances for ${validatedParams.address}`,
        `Total Tokens: ${balanceData.total ?? balances.length}`,
        "---",
      ];

      const page = balanceData.page ?? validatedParams.page;
      const limit = balanceData.limit ?? validatedParams.page_size;
      balances.forEach((balance, index) => {
        lines.push(
          `${(page - 1) * limit + index + 1}. ${balance.tick}: ${balance.amt}`,
        );
      });

      if (balanceData.totalPages && balanceData.totalPages > 1) {
        lines.push(`\nPage ${page} of ${balanceData.totalPages}`);
      }

      return multiResponse(
        { type: "text", text: lines.join("\n") },
        {
          type: "text",
          text: `\n\nRaw Data:\n${JSON.stringify(balanceData, null, 2)}`,
        },
      );
    } catch (error) {
      context?.logger?.error("Error executing get_src20_balance tool", {
        error,
      });

      if (error instanceof ValidationError) {
        throw error;
      }

      if (error instanceof ToolExecutionError) {
        throw error;
      }

      throw new ToolExecutionError(
        "Failed to retrieve SRC-20 balance",
        this.name,
        error,
      );
    }
  }
}

/**
 * Export all balance tools
 */
export const balanceTools = {
  get_balance: GetBalanceTool,
  get_block_stamps: GetBlockStampsTool,
  get_src20_balance: GetSrc20BalanceTool,
};

/**
 * Factory function to create all balance tool instances
 */
export function createBalanceTools(apiClient?: StampchainClient) {
  return {
    get_balance: new GetBalanceTool(apiClient),
    get_block_stamps: new GetBlockStampsTool(apiClient),
    get_src20_balance: new GetSrc20BalanceTool(apiClient),
  };
}
