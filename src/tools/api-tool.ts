/**
 * Shared base for the read-only API tools added in the coverage PR.
 *
 * Every tool in this family is "validate params → one API call → format",
 * so the constructor/client plumbing and the error mapping live here once;
 * subclasses implement `perform()`. Behaviour matches the hand-written
 * tools: ValidationError and ToolExecutionError pass through, API errors
 * keep their message, anything else gets the tool's fallback message.
 */

import type { z } from 'zod';
import type { Tool as MCPTool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolResponse, ToolContext } from '../interfaces/tool.js';
import { BaseTool } from '../interfaces/tool.js';
import { ToolExecutionError, ValidationError } from '../utils/errors.js';
import { StampchainClient } from '../api/stampchain-client.js';

export abstract class ApiTool<TInput, TOutput> extends BaseTool<TInput, TOutput> {
  public abstract readonly name: string;
  public abstract readonly description: string;
  public abstract readonly inputSchema: MCPTool['inputSchema'];
  public abstract readonly schema: z.ZodSchema<TOutput, z.ZodTypeDef, TInput>;

  public readonly metadata = {
    version: '1.0.0',
    tags: ['query'] as string[],
    requiresNetwork: true,
    apiDependencies: ['stampchain'],
  };

  protected readonly fallbackMessage: string = 'Tool execution failed';
  private readonly ownClient: StampchainClient;

  constructor(apiClient?: StampchainClient) {
    super();
    this.ownClient = apiClient || new StampchainClient();
  }

  /** The client to use: the one injected through the context wins (tests, server). */
  protected client(context?: ToolContext): StampchainClient {
    return (context?.apiClient as StampchainClient | undefined) || this.ownClient;
  }

  protected abstract perform(
    params: TOutput,
    client: StampchainClient,
    context?: ToolContext
  ): Promise<ToolResponse>;

  public async execute(params: TOutput, context?: ToolContext): Promise<ToolResponse> {
    try {
      context?.logger?.info(`Executing ${this.name} tool`, { params });
      const validated = this.validateParams(params as unknown as TInput);
      return await this.perform(validated, this.client(context), context);
    } catch (error) {
      context?.logger?.error(`Error executing ${this.name} tool`, { error });
      if (error instanceof ValidationError || error instanceof ToolExecutionError) {
        throw error;
      }
      if (error instanceof Error) {
        throw new ToolExecutionError(error.message, this.name, error);
      }
      throw new ToolExecutionError(this.fallbackMessage, this.name, error);
    }
  }
}

/** Compact paging summary used by every list tool. */
export function pagingLine(
  page: number | undefined,
  limit: number | undefined,
  total: number | undefined,
  totalPages: number | undefined
): string {
  return `Page ${page ?? 1}${totalPages ? ` of ${totalPages}` : ''} · ${limit ?? '?'} per page · ${total ?? '?'} total`;
}

/** JSON content block for the raw payload (kept alongside the formatted text). */
export function jsonBlock(data: unknown): { type: 'text'; text: string } {
  return { type: 'text', text: JSON.stringify(data, null, 2) };
}
