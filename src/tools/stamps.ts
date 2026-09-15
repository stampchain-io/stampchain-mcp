/**
 * Stamp-related MCP tools implementation
 * These tools provide access to Bitcoin stamp information
 */

import type { z } from 'zod';
import type { Tool as MCPTool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolResponse, ToolContext } from '../interfaces/tool.js';
import { textResponse, multiResponse, BaseTool } from '../interfaces/tool.js';
import { ToolExecutionError, ValidationError } from '../utils/errors.js';
import { StampchainClient } from '../api/stampchain-client.js';
import type { Stamp, StampMarketData } from '../api/types.js';
import {
  GetStampParamsSchema,
  SearchStampsParamsSchema,
  GetRecentStampsParamsSchema,
  GetStampMarketDataParamsSchema,
  type GetStampParams,
  type SearchStampsParams,
  type GetRecentStampsParams,
  type GetStampMarketDataParams,
} from '../schemas/stamps.js';
import { formatStamp, formatStampList, stampToJSON } from '../utils/formatters.js';
import { parseStampId } from '../utils/validators.js';

/**
 * Tool for retrieving detailed information about a specific Bitcoin stamp
 */
export class GetStampTool extends BaseTool<z.input<typeof GetStampParamsSchema>, GetStampParams> {
  public readonly name = 'get_stamp';

  public readonly description =
    'Retrieve detailed information about a specific Bitcoin stamp by its ID';

  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      stamp_id: {
        type: ['number', 'string'],
        description: 'The ID of the stamp to retrieve',
      },
      include_base64: {
        type: 'boolean',
        description: 'Whether to include base64 image data',
        default: false,
      },
    },
    required: ['stamp_id'],
  };

  public readonly schema = GetStampParamsSchema;

  public readonly metadata = {
    version: '1.0.0',
    tags: ['stamps', 'query'],
    requiresNetwork: true,
    apiDependencies: ['stampchain'],
  };

  private apiClient: StampchainClient;

  constructor(apiClient?: StampchainClient) {
    super();
    this.apiClient = apiClient || new StampchainClient();
  }

  public async execute(params: GetStampParams, context?: ToolContext): Promise<ToolResponse> {
    try {
      context?.logger?.info('Executing get_stamp tool', { params });

      // Validate parameters
      const validatedParams = this.validateParams(params);
      const stampId = parseStampId(validatedParams.stamp_id);

      // Use API client from context if available, otherwise use instance client
      const client = context?.apiClient || this.apiClient;

      // Fetch stamp data
      const stamp: Stamp = await client.getStamp(stampId);

      if (!stamp) {
        throw new ToolExecutionError(`Stamp with ID ${stampId} not found`, this.name, { stampId });
      }

      // Format the response
      const formattedStamp = formatStamp(stamp, {
        includeBase64: validatedParams.include_base64,
      });

      // Return both formatted text and JSON data
      return multiResponse({ type: 'text', text: formattedStamp }, stampToJSON(stamp));
    } catch (error) {
      context?.logger?.error('Error executing get_stamp tool', { error });

      if (error instanceof ValidationError) {
        throw error;
      }

      if (error instanceof ToolExecutionError) {
        throw error;
      }

      // Pass through the original error message for API errors
      if (error instanceof Error) {
        throw new ToolExecutionError(error.message, this.name, error);
      }

      throw new ToolExecutionError('Failed to retrieve stamp information', this.name, error);
    }
  }
}

/**
 * Tool for searching stamps with various filtering criteria
 */
export class SearchStampsTool extends BaseTool<
  z.input<typeof SearchStampsParamsSchema>,
  SearchStampsParams
> {
  public readonly name = 'search_stamps';

  public readonly description =
    'Search for Bitcoin stamps. With a query / creator / cpid the API text-search is used (matches creator, CPID or asset name, stamp number, tx hash); without one it lists stamps newest-first (or cursed stamps with is_cursed). collection_id and is_btc_stamp are not supported by the live API and are ignored.';

  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Search query string',
      },
      creator: {
        type: 'string',
        description: 'Filter by creator address',
      },
      collection_id: {
        type: 'string',
        description: 'Filter by collection ID',
      },
      cpid: {
        type: 'string',
        description: 'Filter by CPID',
      },
      is_btc_stamp: {
        type: 'boolean',
        description: 'Filter for BTC stamps only',
      },
      is_cursed: {
        type: 'boolean',
        description: 'Filter for cursed stamps only',
      },
      sort_order: {
        type: 'string',
        enum: ['ASC', 'DESC'],
        description: 'Sort order by stamp ID',
        default: 'DESC',
      },
      page: {
        type: 'number',
        description: 'Page number',
        minimum: 1,
        default: 1,
      },
      page_size: {
        type: 'number',
        description: 'Items per page',
        minimum: 1,
        maximum: 100,
        default: 20,
      },
    },
    required: [],
  };

  public readonly schema = SearchStampsParamsSchema;

  public readonly metadata = {
    version: '1.0.0',
    tags: ['stamps', 'search', 'query'],
    requiresNetwork: true,
    apiDependencies: ['stampchain'],
  };

  private apiClient: StampchainClient;

  constructor(apiClient?: StampchainClient) {
    super();
    this.apiClient = apiClient || new StampchainClient();
  }

  public async execute(params: SearchStampsParams, context?: ToolContext): Promise<ToolResponse> {
    try {
      context?.logger?.info('Executing search_stamps tool', { params });

      // Validate parameters
      const validatedParams = this.validateParams(params);

      // Build query parameters
      const queryParams = {
        query: validatedParams.query,
        creator: validatedParams.creator,
        collection_id: validatedParams.collection_id,
        cpid: validatedParams.cpid,
        is_btc_stamp: validatedParams.is_btc_stamp,
        is_cursed: validatedParams.is_cursed,
        sort_order: validatedParams.sort_order,
        page: validatedParams.page,
        page_size: validatedParams.page_size,
      };

      // Remove undefined values
      Object.keys(queryParams).forEach((key) => {
        if (queryParams[key as keyof typeof queryParams] === undefined) {
          delete queryParams[key as keyof typeof queryParams];
        }
      });

      // Use API client from context if available, otherwise use instance client
      const client = context?.apiClient || this.apiClient;

      // Search stamps
      const stamps: Stamp[] = await client.searchStamps(queryParams);

      if (!stamps || stamps.length === 0) {
        return textResponse('No stamps found matching the search criteria');
      }

      // Since the API returns an array, we need to handle pagination info differently
      const total = stamps.length;
      const page = validatedParams.page || 1;
      const limit = validatedParams.page_size || 20;

      // Format the response
      const formattedList = formatStampList(stamps, total, page, limit);

      // Include metadata about the search
      const metadata = {
        total_results: total,
        current_page: page,
        page_size: limit,
        total_pages: Math.ceil(total / limit),
        query_params: queryParams,
      };

      return multiResponse(
        { type: 'text', text: formattedList },
        {
          type: 'text',
          text: `\nSearch Metadata:\n${JSON.stringify(metadata, null, 2)}`,
        }
      );
    } catch (error) {
      context?.logger?.error('Error executing search_stamps tool', { error });

      if (error instanceof ValidationError) {
        throw error;
      }

      if (error instanceof ToolExecutionError) {
        throw error;
      }

      // Pass through the original error message for API errors
      if (error instanceof Error) {
        throw new ToolExecutionError(error.message, this.name, error);
      }

      throw new ToolExecutionError('Failed to search stamps', this.name, error);
    }
  }
}

/**
 * Tool for retrieving recently created stamps
 */
export class GetRecentStampsTool extends BaseTool<
  z.input<typeof GetRecentStampsParamsSchema>,
  GetRecentStampsParams
> {
  public readonly name = 'get_recent_stamps';

  public readonly description = 'Retrieve the most recently created Bitcoin stamps';

  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      limit: {
        type: 'number',
        description: 'Number of recent stamps to retrieve',
        minimum: 1,
        maximum: 100,
        default: 20,
      },
    },
    required: [],
  };

  public readonly schema = GetRecentStampsParamsSchema;

  public readonly metadata = {
    version: '1.0.0',
    tags: ['stamps', 'recent'],
    requiresNetwork: true,
    apiDependencies: ['stampchain'],
  };

  private apiClient: StampchainClient;

  constructor(apiClient?: StampchainClient) {
    super();
    this.apiClient = apiClient || new StampchainClient();
  }

  public async execute(
    params: GetRecentStampsParams,
    context?: ToolContext
  ): Promise<ToolResponse> {
    try {
      context?.logger?.info('Executing get_recent_stamps tool', { params });

      // Validate parameters
      const validatedParams = this.validateParams(params);

      // Get recent stamps by searching with sort order DESC
      const queryParams = {
        sort_order: 'DESC' as const,
        page: 1,
        page_size: validatedParams.limit,
      };

      // Use API client from context if available, otherwise use instance client
      const client = context?.apiClient || this.apiClient;

      const stamps: Stamp[] = await client.searchStamps(queryParams);

      if (!stamps || stamps.length === 0) {
        return textResponse('No recent stamps found');
      }

      // Create a summary of recent stamps
      const lines = [`${stamps.length} Most Recent Stamps:`];
      lines.push('---');

      stamps.forEach((stamp, index) => {
        lines.push(`${index + 1}. Stamp #${stamp.stamp}`);
        lines.push(`   Block: ${stamp.block_index}`);
        lines.push(`   Creator: ${stamp.creator}`);
        lines.push(`   Type: ${stamp.ident}`);
        lines.push(`   CPID: ${stamp.cpid}`);
        if (stamp.floorPrice) {
          lines.push(`   Floor Price: ${stamp.floorPrice} BTC`);
        }
        lines.push('');
      });

      return textResponse(lines.join('\n'));
    } catch (error) {
      context?.logger?.error('Error executing get_recent_stamps tool', {
        error,
      });

      if (error instanceof ValidationError) {
        throw error;
      }

      if (error instanceof ToolExecutionError) {
        throw error;
      }

      // Pass through the original error message for API errors
      if (error instanceof Error) {
        throw new ToolExecutionError(error.message, this.name, error);
      }

      throw new ToolExecutionError('Failed to retrieve recent stamps', this.name, error);
    }
  }
}

/**
 * Tool for retrieving the market block of one stamp (floor from open dispensers,
 * volumes, holder count, data quality) — read from GET /stamps/{id}
 */
export class GetStampMarketDataTool extends BaseTool<
  z.input<typeof GetStampMarketDataParamsSchema>,
  GetStampMarketDataParams
> {
  public readonly name = 'get_stamp_market_data';

  public readonly description =
    'Market data for one stamp: dispenser floor price (BTC/USD), recent sale, 24h/7d/30d/total volume, ' +
    'holder count, activity level, data quality score and the lowest-priced open dispenser. ' +
    'Volumes beyond 24h are often 0 upstream; floor null means no open dispenser.';

  public readonly inputSchema: MCPTool['inputSchema'] = {
    type: 'object',
    properties: {
      stamp_id: {
        type: ['number', 'string'],
        description: 'Stamp number, tx hash, or CPID',
      },
    },
    required: ['stamp_id'],
  };

  public readonly schema = GetStampMarketDataParamsSchema;

  public readonly metadata = {
    version: '2.0.0',
    tags: ['stamps', 'market', 'query'],
    requiresNetwork: true,
    apiDependencies: ['stampchain'],
  };

  private apiClient: StampchainClient;

  constructor(apiClient?: StampchainClient) {
    super();
    this.apiClient = apiClient || new StampchainClient();
  }

  public async execute(
    params: GetStampMarketDataParams,
    context?: ToolContext
  ): Promise<ToolResponse> {
    try {
      context?.logger?.info('Executing get_stamp_market_data tool', { params });

      const validatedParams = this.validateParams(params);
      const client = context?.apiClient || this.apiClient;

      const marketData: StampMarketData | null = await client.getStampMarketData(
        validatedParams.stamp_id
      );

      if (!marketData) {
        return textResponse(
          `No market data for stamp ${validatedParams.stamp_id} — the indexer has not priced it (no dispensers or sales on record)`
        );
      }

      const btc = (v: number | null) => (v === null ? 'N/A' : `${v} BTC`);
      const lines = [`Market Data for Stamp ${validatedParams.stamp_id}:`, '---'];
      lines.push(`Floor Price: ${btc(marketData.floorPriceBTC)}`);
      if (marketData.floorPriceUSD !== null) {
        lines.push(`Floor Price USD: $${marketData.floorPriceUSD.toFixed(2)}`);
      }
      lines.push(`Recent Sale: ${btc(marketData.recentSalePriceBTC)}`);
      lines.push(`Holders: ${marketData.holderCount}`);
      lines.push(`Activity Level: ${marketData.activityLevel || 'unknown'}`);
      lines.push(
        `Dispensers: ${marketData.dispensers.openCount} open / ${marketData.dispensers.closedCount} closed / ${marketData.dispensers.totalCount} total`
      );
      lines.push(
        `Volume 24h / 7d / 30d / total: ${marketData.volume24hBTC} / ${marketData.volume7dBTC} / ${marketData.volume30dBTC} / ${marketData.totalVolumeBTC} BTC`
      );
      lines.push(`Price Source: ${marketData.priceSource || 'unknown'}`);
      lines.push(
        `Data Quality: ${marketData.dataQualityScore}/10 (cache ${marketData.cacheStatus || 'unknown'})`
      );
      if (marketData.lastPriceUpdate) {
        lines.push(`Last Price Update: ${marketData.lastPriceUpdate}`);
      }
      lines.push('');
      lines.push(
        'Note: 7d/30d/total volumes are frequently 0 at the source (exchange feeds publish 24h only); a null floor means no open dispenser, not zero value.'
      );

      return multiResponse(
        { type: 'text', text: lines.join('\n') },
        { type: 'text', text: JSON.stringify(marketData, null, 2) }
      );
    } catch (error) {
      context?.logger?.error('Error executing get_stamp_market_data tool', {
        error,
      });

      if (error instanceof ValidationError) {
        throw error;
      }

      if (error instanceof ToolExecutionError) {
        throw error;
      }

      if (error instanceof Error) {
        throw new ToolExecutionError(error.message, this.name, error);
      }

      throw new ToolExecutionError('Failed to retrieve stamp market data', this.name, error);
    }
  }
}

/**
 * Export all stamp tools
 */
export const stampTools = {
  get_stamp: GetStampTool,
  search_stamps: SearchStampsTool,
  get_recent_stamps: GetRecentStampsTool,
  get_stamp_market_data: GetStampMarketDataTool,
};

/**
 * Factory function to create all stamp tool instances
 */
export function createStampTools(apiClient?: StampchainClient) {
  return {
    get_stamp: new GetStampTool(apiClient),
    search_stamps: new SearchStampsTool(apiClient),
    get_recent_stamps: new GetRecentStampsTool(apiClient),
    get_stamp_market_data: new GetStampMarketDataTool(apiClient),
  };
}
