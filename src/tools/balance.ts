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
import { formatStamp } from "../utils/formatters.js";

/**
 * Tool for retrieving stamps owned by a Bitcoin address
 */
export class GetBalanceTool extends BaseTool<
  z.input<typeof GetBalanceParamsSchema>,
  GetBalanceParams
> {
  public readonly name = "get_balance";

  public readonly description =
    "Retrieve all Bitcoin stamps owned by a specific address, including stamp count and collection membership";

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
      );

      if (!balanceData) {
        return textResponse(
          `No data found for address ${validatedParams.address}`,
        );
      }

      const lines = [
        `Address: ${balanceData.address}`,
        `Total Stamps: ${balanceData.stamp_count}`,
        "---",
      ];

      if (balanceData.collections && balanceData.collections.length > 0) {
        lines.push(`Collections: ${balanceData.collections.join(", ")}`);
        lines.push("");
      }

      // Show stamp details
      if (balanceData.stamps && balanceData.stamps.length > 0) {
        lines.push("Stamp Holdings:");
        lines.push("---");

        const startIdx = (validatedParams.page - 1) * validatedParams.page_size;
        const endIdx = startIdx + validatedParams.page_size;
        const pageStamps = balanceData.stamps.slice(startIdx, endIdx);

        pageStamps.forEach((stampData, index) => {
          const stamp = stampData.data?.stamp || stampData;
          lines.push(
            `\n${startIdx + index + 1}. Stamp #${stamp.stamp || "N/A"}`,
          );
          lines.push(`   CPID: ${stamp.cpid || "N/A"}`);
          lines.push(`   Type: ${stamp.ident || "N/A"}`);
          if (stamp.floorPrice) {
            lines.push(`   Floor Price: ${stamp.floorPrice} BTC`);
          }
        });

        const totalPages = Math.ceil(
          balanceData.stamps.length / validatedParams.page_size,
        );
        if (totalPages > 1) {
          lines.push(`\nPage ${validatedParams.page} of ${totalPages}`);
        }
      } else {
        lines.push("No stamps found for this address.");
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
        const tokenBalance = await this.apiClient.getSrc20TokenBalance(
          validatedParams.address,
          validatedParams.tick,
        );

        const lines = [
          `SRC-20 Balance for ${validatedParams.address}`,
          "---",
          `Token: ${tokenBalance.tick}`,
          `Amount: ${tokenBalance.amt}`,
          `Last Updated: ${new Date(tokenBalance.block_time).toLocaleString()}`,
        ];

        return multiResponse(
          { type: "text", text: lines.join("\n") },
          {
            type: "text",
            text: `\n\nRaw Data:\n${JSON.stringify(tokenBalance, null, 2)}`,
          },
        );
      } else {
        // Get all SRC-20 balances
        const balanceData = await this.apiClient.getSrc20Balance(
          validatedParams.address,
        );

        if (
          !balanceData ||
          !balanceData.balances ||
          balanceData.balances.length === 0
        ) {
          return textResponse(
            `No SRC-20 token balances found for address ${validatedParams.address}`,
          );
        }

        const lines = [
          `SRC-20 Balances for ${balanceData.address}`,
          `Total Tokens: ${balanceData.balances.length}`,
          "---",
        ];

        balanceData.balances.forEach((balance, index) => {
          lines.push(`${index + 1}. ${balance.tick}: ${balance.amt}`);
        });

        return multiResponse(
          { type: "text", text: lines.join("\n") },
          {
            type: "text",
            text: `\n\nRaw Data:\n${JSON.stringify(balanceData, null, 2)}`,
          },
        );
      }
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
