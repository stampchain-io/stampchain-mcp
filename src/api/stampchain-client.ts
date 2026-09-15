import axios, { AxiosInstance, AxiosError, type AxiosRequestConfig } from 'axios';
import axiosRetry from 'axios-retry';
import { Logger } from '../utils/logger.js';
import {
  type MCPError,
  InvalidParametersError,
  InternalError,
  ResourceNotFoundError,
  RateLimitError,
  NetworkError,
  TimeoutError,
  StampchainAPIError,
} from '../utils/errors.js';
import type {
  Stamp,
  StampResponse,
  StampListResponse,
  CollectionResponse,
  CollectionListResponse,
  TokenResponse,
  TokenListResponse,
  BlockResponse,
  BalanceResponse,
  APIErrorResponse,
  StampQueryParams,
  CollectionQueryParams,
  TokenQueryParams,
  StampMarketData,
  StampSearchResult,
  TokenMintData,
  TokenSearchResult,
  Paging,
  PagedResponse,
  DispenserRow,
  HolderRow,
  SendRow,
  DispenseRow,
  WalletStampRow,
  WalletBalanceResponse,
  Src20MarketRow,
  Src20MarketDetail,
  Src20BalanceRow,
  Src20HolderRow,
  Src101DeployRow,
  HealthResponse,
  BlockRow,
} from './types.js';

export interface StampchainClientConfig {
  baseURL?: string;
  apiKey?: string;
  timeout?: number;
  retries?: number;
  retryDelay?: number;
  apiVersion?: string;
}

export class StampchainClient {
  private client: AxiosInstance;
  private logger: Logger;
  private apiVersion: string;
  private requestTimers: Map<string, { startTime: number; requestId: string }> = new Map();

  constructor(config?: StampchainClientConfig) {
    const {
      baseURL = 'https://stampchain.io/api/v2',
      apiKey,
      timeout = 30000,
      retries = 3,
      retryDelay = 1000,
      apiVersion = '2.3',
    } = config || {};

    this.logger = new Logger('StampchainClient');
    this.apiVersion = apiVersion;

    // Create axios instance with base configuration
    this.client = axios.create({
      baseURL,
      timeout,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Version': apiVersion,
        ...(apiKey && { 'X-API-Key': apiKey }),
      },
    });

    // Configure retry logic with exponential backoff
    axiosRetry(this.client, {
      retries,
      retryDelay: (retryCount) => {
        const delay = retryDelay * Math.pow(2, retryCount - 1);
        this.logger.info(`Retrying request (attempt ${retryCount})...`, {
          delay,
        });
        return delay;
      },
      retryCondition: (error) => {
        // Retry on network errors or 5xx status codes
        return (
          axiosRetry.isNetworkOrIdempotentRequestError(error) ||
          (error.response?.status !== undefined && error.response.status >= 500)
        );
      },
    });

    // Add request interceptor for logging and performance tracking
    this.client.interceptors.request.use(
      (config) => {
        // Start performance timer for this request
        const requestId = `${config.method}_${config.url}_${Date.now()}_${Math.random()}`;
        const startTime = Date.now();

        this.requestTimers.set(requestId, { startTime, requestId });
        this.logger.startTimer(requestId);

        // Store requestId in headers for retrieval later
        config.headers['X-Request-ID'] = requestId;

        this.logger.debug('Making API request', {
          method: config.method,
          url: config.url,
          params: config.params,
          requestId,
        });
        return config;
      },
      (error: unknown) => {
        this.logger.error('Request error', { error: String(error) });
        return Promise.reject(error);
      }
    );

    // Add response interceptor for logging, error handling, and performance tracking
    this.client.interceptors.response.use(
      (response) => {
        const requestId = response.config.headers['X-Request-ID'] as string;
        const timerData = this.requestTimers.get(requestId);

        if (requestId && timerData) {
          this.logger.endTimer(requestId, {
            status: response.status,
            url: response.config.url,
            method: response.config.method,
            dataSize: JSON.stringify(response.data).length,
          });
          this.requestTimers.delete(requestId);
        }

        this.logger.debug('API response received', {
          status: response.status,
          url: response.config.url,
          requestId,
          duration: timerData ? `${Date.now() - timerData.startTime}ms` : undefined,
        });
        return response;
      },
      (error: AxiosError<APIErrorResponse>) => {
        const requestId = error.config?.headers?.['X-Request-ID'] as string;
        const timerData = this.requestTimers.get(requestId);

        if (requestId && timerData) {
          this.logger.endTimer(requestId, {
            error: true,
            status: error.response?.status,
            url: error.config?.url,
            method: error.config?.method,
          });
          this.requestTimers.delete(requestId);
        }

        this.logger.error('API request failed', {
          status: error.response?.status,
          url: error.config?.url,
          requestId,
          duration: timerData ? `${Date.now() - timerData.startTime}ms` : undefined,
          error: error.message,
        });

        return Promise.reject(this.handleApiError(error));
      }
    );
  }

  /**
   * Handle API error responses with version-specific logic
   */
  private handleApiError(error: AxiosError<APIErrorResponse>): MCPError {
    const { response } = error;
    const endpoint = response?.config?.url || 'unknown';

    if (!response) {
      // Network error
      if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
        return new TimeoutError(30000, endpoint);
      }
      return new NetworkError(`Network error for ${endpoint}`, error.code);
    }

    const { status, data } = response;
    const errorMessage = data?.error || data?.message || error.message || 'Unknown error';

    // Version-specific error handling
    if (status === 400 && errorMessage.includes('version')) {
      this.logger.warn(`API version ${this.apiVersion} may not be supported`, {
        error: errorMessage,
      });
      // Could trigger automatic version fallback here
    }

    switch (status) {
      case 400:
        return new InvalidParametersError(errorMessage);
      case 404:
        return new ResourceNotFoundError('resource', endpoint);
      case 429:
        return new RateLimitError();
      case 500:
      case 502:
      case 503:
      case 504:
        return new InternalError(errorMessage, data);
      default:
        return new StampchainAPIError(errorMessage, status, endpoint, data);
    }
  }

  /**
   * Perform automatic version fallback if current version fails
   */
  private async attemptVersionFallback(originalError: AxiosError): Promise<void> {
    const fallbackVersions = ['2.2', '2.1'];

    for (const version of fallbackVersions) {
      if (version === this.apiVersion) continue;

      try {
        const isCompatible = await this.testVersionCompatibility(version);
        if (isCompatible) {
          this.logger.warn(
            `Falling back to API version ${version} due to error with ${this.apiVersion}`
          );
          this.setApiVersion(version);
          return;
        }
      } catch (fallbackError) {
        this.logger.debug(`Version ${version} fallback failed`, {
          error: fallbackError,
        });
      }
    }

    throw originalError;
  }

  /**
   * Initialize client with automatic version negotiation
   */
  public async initializeWithVersionNegotiation(): Promise<void> {
    try {
      // First, try to get available versions
      const versionInfo = await this.getAvailableVersions();

      // Check if our current version is supported
      const currentVersionInfo = versionInfo.versions.find((v) => v.version === this.apiVersion);

      if (!currentVersionInfo) {
        this.logger.warn(`API version ${this.apiVersion} not found in available versions`);
        // Fall back to the current version from server
        this.setApiVersion(versionInfo.current);
        return;
      }

      // Check if current version is deprecated or end-of-life
      if (
        currentVersionInfo.status === 'deprecated' ||
        currentVersionInfo.status === 'end-of-life'
      ) {
        this.logger.warn(
          `API version ${this.apiVersion} is ${currentVersionInfo.status}, consider upgrading`
        );

        // If deprecated, optionally upgrade to current version
        if (currentVersionInfo.status === 'end-of-life') {
          this.logger.info(`Upgrading to current API version ${versionInfo.current}`);
          this.setApiVersion(versionInfo.current);
        }
      }

      // Test compatibility with current version
      const isCompatible = await this.testVersionCompatibility(this.apiVersion);
      if (!isCompatible) {
        this.logger.warn(`API version ${this.apiVersion} compatibility test failed`);
        await this.attemptVersionFallback(
          new Error('Version compatibility test failed') as AxiosError
        );
      }

      this.logger.info(`Successfully initialized with API version ${this.apiVersion}`);
    } catch (error) {
      this.logger.error('Version negotiation failed', { error });
      // Continue with original version if negotiation fails
    }
  }

  /**
   * Get version-specific feature availability
   */
  public getFeatureAvailability(): {
    marketData: boolean;
    recentSales: boolean;
    enhancedFiltering: boolean;
    dispenserInfo: boolean;
    cacheStatus: boolean;
  } {
    const majorVersion = parseFloat(this.apiVersion);

    return {
      marketData: majorVersion >= 2.3,
      recentSales: majorVersion >= 2.3,
      enhancedFiltering: majorVersion >= 2.3,
      dispenserInfo: majorVersion >= 2.3,
      cacheStatus: majorVersion >= 2.3,
    };
  }

  /**
   * Get a specific stamp by ID
   */
  async getStamp(stampId: number): Promise<Stamp> {
    const response = await this.client.get<StampResponse>(`/stamps/${stampId}`);
    return response.data.data.stamp;
  }

  /**
   * Search stamps.
   *
   * The live v2 API has no free-text filter on GET /stamps (query/creator/cpid
   * were silently ignored, so every "search" returned the newest 500 stamps).
   * A text query now goes to GET /stamps/search?q= — which matches creator,
   * CPID / asset name, stamp number and tx hash — and returns lighter rows
   * that are normalised onto the Stamp shape. Without a query this lists
   * stamps (GET /stamps) with the API's own paging parameters (limit /
   * page / sort). is_cursed is accepted but ignored: GET /cursed is
   * deprecated under API v2.3 (cursed stamps carry negative numbers and
   * still appear in search results).
   */
  async searchStamps(params: StampQueryParams = {}): Promise<Stamp[]> {
    const q = params.query ?? params.creator ?? params.cpid;
    if (q) {
      const response = await this.client.get<{ data: StampSearchResult[] }>('/stamps/search', {
        params: { q },
      });
      return (response.data.data || []).map(searchResultToStamp);
    }
    const apiParams: Record<string, string | number> = {};
    const limit = params.page_size ?? params.limit;
    if (limit !== undefined) apiParams.limit = limit;
    if (params.page !== undefined) apiParams.page = params.page;
    if (params.sort_order !== undefined) apiParams.sort = params.sort_order;
    if (params.is_cursed) {
      this.logger.warn('is_cursed ignored: GET /cursed is deprecated under API v2.3');
    }
    const response = await this.client.get<StampListResponse>('/stamps', { params: apiParams });
    return response.data.data;
  }

  /**
   * Get recent stamps
   */
  async getRecentStamps(limit: number = 20): Promise<Stamp[]> {
    const params: StampQueryParams = {
      limit,
    };
    const response = await this.client.get<StampListResponse>('/stamps', {
      params,
    });
    return response.data.data;
  }

  /**
   * Market data for one stamp.
   *
   * There is no /stamps/{id}/marketData route on the live API; the market
   * block rides on GET /stamps/{id} as `market_data` (snake_case) together
   * with `lowestPriceDispenser`. Returns null when the indexer has no
   * market data for the stamp.
   */
  async getStampMarketData(stampId: number | string): Promise<StampMarketData | null> {
    const response = await this.client.get<StampResponse>(`/stamps/${stampId}`);
    const data = response.data.data as unknown as {
      stamp?: Record<string, unknown>;
      market_data?: Record<string, unknown> | null;
      lowestPriceDispenser?: Record<string, unknown> | null;
    };
    const raw = (data.stamp?.market_data ?? data.market_data) as
      | Record<string, unknown>
      | null
      | undefined;
    if (!raw) return null;
    return mapMarketData(
      raw,
      (data.stamp?.lowestPriceDispenser ?? data.lowestPriceDispenser) as
        | Record<string, unknown>
        | null
        | undefined
    );
  }

  /**
   * Get a specific collection by ID
   */
  async getCollection(collectionId: string): Promise<CollectionResponse> {
    const response = await this.client.get<CollectionResponse>(`/collections/${collectionId}`);
    return response.data;
  }

  /**
   * Search collections with query parameters
   */
  async searchCollections(params: CollectionQueryParams = {}): Promise<CollectionResponse[]> {
    const response = await this.client.get<CollectionListResponse>('/collections', { params });
    return response.data.data;
  }

  /**
   * One SRC-20 token by tick.
   *
   * GET /src20/{tick} does not exist on the live API — that path is
   * /src20/{op} (an operation filter), which is why lookups came back with
   * an unrelated token. The deploy record lives at
   * GET /src20/tick/{tick}/deploy and mint progress / holders at
   * GET /src20/tick/{tick}/mintData; both are merged here.
   */
  async getToken(tick: string): Promise<TokenResponse> {
    const t = encodeURIComponent(tick.trim());
    const deployResponse = await this.client.get<{
      data: TokenResponse | TokenResponse[];
      mint_status?: TokenMintData;
    }>(`/src20/tick/${t}/deploy`);
    const body = deployResponse.data;
    const deploy = Array.isArray(body.data) ? body.data[0] : body.data;
    if (!deploy || !deploy.tick) {
      throw new Error(`Token with ticker ${tick} not found`);
    }
    // The live API inlines mint_status on the deploy answer; older/dev
    // deployments may not, so fall back to /mintData in that case.
    let ms: TokenMintData | undefined = body.mint_status;
    let holders: number | undefined = ms?.holders;
    if (!ms) {
      try {
        const mintResponse = await this.client.get<{ mintStatus: TokenMintData; holders: number }>(
          `/src20/tick/${t}/mintData`
        );
        ms = mintResponse.data.mintStatus;
        holders = mintResponse.data.holders ?? ms?.holders;
      } catch (error) {
        this.logger.warn(`mintData unavailable for ${tick}`, { error });
      }
    }
    if (ms) {
      deploy.holders = holders;
      deploy.total_minted = ms.total_minted;
      deploy.percent_minted = Number(ms.progress);
      deploy.total_mints = ms.total_mints;
      deploy.stamp_url = ms.stamp_url;
    }
    return deploy;
  }

  /**
   * Search SRC-20 tokens.
   *
   * With a query: GET /src20/search?q= (tick substring match; rows carry
   * mint progress and holder counts). Without one: the newest deployments
   * from GET /src20/tick?op=DEPLOY. GET /src20 (the old path) lists raw
   * transactions and ignored every filter, so "search" always returned 500
   * unrelated rows.
   */
  async searchTokens(params: TokenQueryParams = {}): Promise<TokenResponse[]> {
    if (params.query) {
      const response = await this.client.get<{ data: TokenSearchResult[] }>('/src20/search', {
        params: { q: params.query },
      });
      let rows = (response.data.data || []).map(searchResultToToken);
      if (params.min_holders !== undefined) {
        const min = params.min_holders;
        rows = rows.filter((r) => (r.holders ?? 0) >= min);
      }
      return rows;
    }
    const apiParams: Record<string, string | number> = { op: 'DEPLOY' };
    if (params.page_size !== undefined) apiParams.limit = params.page_size;
    if (params.page !== undefined) apiParams.page = params.page;
    const response = await this.client.get<TokenListResponse>('/src20/tick', {
      params: apiParams,
    });
    return response.data.data;
  }

  /**
   * Get stamps from a specific block
   */
  async getBlock(blockIndex: number): Promise<BlockResponse> {
    const response = await this.client.get<BlockResponse>(`/block/${blockIndex}`);
    return response.data;
  }

  /**
   * Get stamps owned by a specific address
   */
  async getBalance(address: string): Promise<BalanceResponse> {
    const response = await this.client.get<BalanceResponse>(`/balance/${address}`);
    return response.data;
  }

  // ── Coverage: dispensers, holders, activity ─────────────────────────────

  /** Counterparty dispensers for a stamp — the on-chain listings. */
  async getStampDispensers(
    stampId: number | string,
    paging: Paging = {}
  ): Promise<PagedResponse<DispenserRow>> {
    const response = await this.client.get<PagedResponse<DispenserRow>>(
      `/stamps/${stampId}/dispensers`,
      {
        params: paging,
      }
    );
    return response.data;
  }

  /** Every dispenser a Bitcoin address has opened, optionally by status. */
  async getDispensersByAddress(
    address: string,
    status?: 'open' | 'closed',
    paging: Paging = {}
  ): Promise<PagedResponse<DispenserRow>> {
    const response = await this.client.get<PagedResponse<DispenserRow>>(
      `/stamps/dispensers/${address}`,
      {
        params: { ...paging, ...(status && { status }) },
      }
    );
    return response.data;
  }

  /** Holders of a stamp with amount and share of supply. */
  async getStampHolders(
    stampId: number | string,
    paging: Paging = {}
  ): Promise<PagedResponse<HolderRow>> {
    const response = await this.client.get<PagedResponse<HolderRow>>(`/stamps/${stampId}/holders`, {
      params: paging,
    });
    return response.data;
  }

  /** Owner-to-owner sends of a stamp, newest first. */
  async getStampSends(
    stampId: number | string,
    paging: Paging = {}
  ): Promise<PagedResponse<SendRow>> {
    const response = await this.client.get<PagedResponse<SendRow>>(`/stamps/${stampId}/sends`, {
      params: paging,
    });
    return response.data;
  }

  /** Purchases from dispensers (with BTC paid), newest first. */
  async getStampDispenses(
    stampId: number | string,
    paging: Paging = {}
  ): Promise<PagedResponse<DispenseRow>> {
    const response = await this.client.get<PagedResponse<DispenseRow>>(
      `/stamps/${stampId}/dispenses`,
      {
        params: paging,
      }
    );
    return response.data;
  }

  // ── Coverage: wallets ───────────────────────────────────────────────────

  /** Stamps held by an address (enhanced with market data when available). */
  async getWalletStamps(
    address: string,
    sortBy: string = 'DESC',
    paging: Paging = {}
  ): Promise<PagedResponse<WalletStampRow>> {
    const response = await this.client.get<PagedResponse<WalletStampRow>>(
      `/stamps/balance/${address}`,
      {
        params: { ...paging, sortBy, enhanced: true },
      }
    );
    return response.data;
  }

  /** BTC + stamps + SRC-20 for an address in one call (GET /balance/{address}). */
  async getWalletBalance(address: string, paging: Paging = {}): Promise<WalletBalanceResponse> {
    const response = await this.client.get<WalletBalanceResponse>(`/balance/${address}`, {
      params: paging,
    });
    return response.data;
  }

  // ── Coverage: SRC-20 market, balances, holders, transactions ────────────

  /** Ranked SRC-20 market table (sort: market_cap_usd | volume_24h_btc | price_change_24h_percent). */
  async getSrc20Market(
    sort: string = 'market_cap_usd',
    order: 'asc' | 'desc' = 'desc',
    paging: Paging = {}
  ): Promise<PagedResponse<Src20MarketRow>> {
    const response = await this.client.get<PagedResponse<Src20MarketRow>>('/src20/market', {
      params: { ...paging, sort, order },
    });
    return response.data;
  }

  /** Market data for one tick (snake_case, numeric strings — normalised by the tool). */
  async getSrc20MarketByTick(tick: string): Promise<Src20MarketDetail> {
    const response = await this.client.get<Src20MarketDetail>(
      `/src20/market/${encodeURIComponent(tick.trim())}`
    );
    return response.data;
  }

  /** SRC-20 balances of an address — all ticks, or one. */
  async getSrc20Balance(
    address: string,
    tick?: string,
    paging: Paging = {}
  ): Promise<PagedResponse<Src20BalanceRow>> {
    if (tick) {
      const one = await this.client.get<Record<string, unknown>>(
        `/src20/balance/${address}/${encodeURIComponent(tick.trim())}`
      );
      const body = one.data;
      const rows = Array.isArray(body.data)
        ? (body.data as Src20BalanceRow[])
        : body.data
          ? [body.data as Src20BalanceRow]
          : [];
      return {
        data: rows,
        page: 1,
        limit: rows.length,
        total: rows.length,
        totalPages: 1,
        last_block: body.last_block as number,
      };
    }
    const response = await this.client.get<PagedResponse<Src20BalanceRow>>(
      `/src20/balance/${address}`,
      {
        params: paging,
      }
    );
    return response.data;
  }

  /** Holder snapshot of a tick at the current block, largest first. */
  async getSrc20Holders(tick: string, paging: Paging = {}): Promise<PagedResponse<Src20HolderRow>> {
    const response = await this.client.get<PagedResponse<Src20HolderRow>>(
      `/src20/balance/snapshot/${encodeURIComponent(tick.trim())}`,
      { params: paging }
    );
    return response.data;
  }

  /** Valid SRC-20 transactions filtered by tick / op / block. */
  async getSrc20Transactions(
    filter: { tick?: string; op?: 'DEPLOY' | 'MINT' | 'TRANSFER'; block_index?: number } = {},
    paging: Paging = {}
  ): Promise<PagedResponse<TokenResponse>> {
    const t = filter.tick ? encodeURIComponent(filter.tick.trim()) : undefined;
    let path = '/src20';
    const params: Record<string, string | number> = { ...paging } as Record<
      string,
      string | number
    >;
    if (filter.block_index !== undefined && t) {
      path = `/src20/block/${filter.block_index}/${t}`;
      if (filter.op) params.op = filter.op;
    } else if (filter.block_index !== undefined) {
      path = `/src20/block/${filter.block_index}`;
      if (filter.op) params.op = filter.op;
    } else if (t) {
      path = `/src20/tick/${t}`;
      params.op = filter.op ?? 'MINT';
    } else if (filter.op) {
      path = `/src20/${filter.op}`;
    }
    const response = await this.client.get<PagedResponse<TokenResponse>>(path, { params });
    return response.data;
  }

  /** Decode one SRC-20 transaction by its Bitcoin tx hash. */
  async getSrc20Transaction(txHash: string): Promise<TokenResponse> {
    const response = await this.client.get<{ data: TokenResponse }>(`/src20/tx/${txHash.trim()}`);
    return response.data.data;
  }

  // ── Coverage: SRC-101 (Bitcoin Name Service) ────────────────────────────

  /** SRC-101 deployments (name-service roots). */
  async getSrc101Deploys(paging: Paging = {}): Promise<PagedResponse<Src101DeployRow>> {
    const response = await this.client.get<PagedResponse<Src101DeployRow>>('/src101', {
      params: paging,
    });
    return response.data;
  }

  /** SRC-101 names an address holds — under one root when deployHash is given. */
  async getSrc101Wallet(address: string, deployHash?: string): Promise<Record<string, unknown>> {
    const response = deployHash
      ? await this.client.get<Record<string, unknown>>(
          `/src101/${deployHash.trim()}/address/${address}`,
          {
            params: { prim: true },
          }
        )
      : await this.client.get<Record<string, unknown>>(`/src101/balance/${address}`);
    return response.data;
  }

  // ── Coverage: chain ─────────────────────────────────────────────────────

  /** Indexer / API health. */
  async getHealth(): Promise<HealthResponse> {
    const response = await this.client.get<HealthResponse>('/health');
    return response.data;
  }

  /** The last N blocks as the indexer sees them. */
  async getRecentBlocks(count: number = 1): Promise<BlockRow[]> {
    const response = await this.client.get<BlockRow[]>(
      `/block/block_count/${Math.max(1, Math.min(count, 50))}`
    );
    return response.data;
  }

  /** Stamps in a block (latest indexed block when index is omitted). */
  async getStampsInBlock(
    blockIndex?: number
  ): Promise<{ last_block: number; block_info: Record<string, unknown>; data: Stamp[] }> {
    const path = blockIndex !== undefined ? `/stamps/block/${blockIndex}` : '/stamps/block';
    const response = await this.client.get<{
      last_block: number;
      block_info: Record<string, unknown>;
      data: Stamp[];
    }>(path);
    return response.data;
  }

  /**
   * Make a custom request to the API
   */
  async customRequest<T>(config: AxiosRequestConfig): Promise<T> {
    const response = await this.client.request<T>(config);
    return response.data;
  }

  /**
   * Get the current API version being used by the client
   */
  getApiVersion(): string {
    return this.apiVersion;
  }

  /**
   * Set the API version for future requests
   */
  setApiVersion(version: string): void {
    this.apiVersion = version;
    if (this.client.defaults.headers) {
      this.client.defaults.headers['X-API-Version'] = version;
    }
    this.logger.info(`API version updated to ${version}`);
  }

  /**
   * Get available API versions from the server
   */
  async getAvailableVersions(): Promise<{
    current: string;
    requestedVersion: string;
    versions: Array<{
      version: string;
      status: string;
      releaseDate: string;
      endOfLife?: string;
    }>;
  }> {
    const response = await this.client.get('/versions');
    return response.data;
  }

  /**
   * Test API version compatibility
   */
  async testVersionCompatibility(version: string): Promise<boolean> {
    try {
      const tempClient = axios.create({
        baseURL: this.client.defaults.baseURL,
        timeout: this.client.defaults.timeout,
        headers: {
          'Content-Type': 'application/json',
          'X-API-Version': version,
        },
      });

      await tempClient.get('/health');
      return true;
    } catch (error) {
      this.logger.warn(`Version ${version} compatibility test failed`, {
        error,
      });
      return false;
    }
  }

  /**
   * Handle API error responses with version-specific logic
   */
}

// ── response normalisers (live v2 shapes → the types the tools consume) ──

function num(v: unknown): number {
  const n = typeof v === 'string' ? parseFloat(v) : (v as number);
  return Number.isFinite(n) ? n : 0;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'string' ? parseFloat(v) : (v as number);
  return Number.isFinite(n) ? n : null;
}

/** GET /stamps/search rows are lighter than a Stamp; fill what the list formatters read. */
export function searchResultToStamp(row: StampSearchResult): Stamp {
  return {
    stamp: row.stamp,
    cpid: row.cpid,
    creator: row.creator,
    tx_hash: row.tx_hash,
    stamp_url: row.preview,
    stamp_mimetype: row.mimetype,
  } as unknown as Stamp;
}

/** GET /src20/search rows → the TokenResponse shape (deploy fields absent, mint fields present). */
export function searchResultToToken(row: TokenSearchResult): TokenResponse {
  return {
    tick: row.tick,
    tx_hash: row.tx_hash,
    max: row.max ?? String(row.max_supply ?? ''),
    lim: row.lim ?? '',
    holders: row.holders,
    total_minted: String(row.total_minted ?? ''),
    percent_minted: num(row.progress),
    total_mints: row.total_mints,
    stamp_url: row.stamp_url,
  } as unknown as TokenResponse;
}

/** `market_data` on GET /stamps/{id} (snake_case) → StampMarketData (camelCase). */
export function mapMarketData(
  raw: Record<string, unknown>,
  lowestPriceDispenser?: Record<string, unknown> | null
): StampMarketData {
  const d = (raw.dispensers as Record<string, unknown>) || {};
  return {
    floorPriceBTC: numOrNull(raw.floor_price_btc),
    floorPriceUSD: numOrNull(raw.floor_price_usd),
    recentSalePriceBTC: numOrNull(raw.recent_sale_price_btc),
    recentSalePriceUSD: numOrNull(raw.recent_sale_price_usd),
    volume24hBTC: num(raw.volume_24h_btc),
    volume24hUSD: numOrNull(raw.volume_24h_usd),
    volume7dBTC: num(raw.volume_7d_btc),
    volume7dUSD: numOrNull(raw.volume_7d_usd),
    volume30dBTC: num(raw.volume_30d_btc),
    volume30dUSD: numOrNull(raw.volume_30d_usd),
    totalVolumeBTC: num(raw.total_volume_btc),
    totalVolumeUSD: numOrNull(raw.total_volume_usd),
    holderCount: num(raw.holder_count),
    dataQualityScore: num(raw.data_quality_score),
    priceSource: String(raw.price_source ?? ''),
    lastPriceUpdate: (raw.last_price_update as string | null) ?? null,
    cacheStatus: String(raw.cache_status ?? ''),
    activityLevel: String(raw.activity_level ?? ''),
    dispensers: {
      openCount: num(d.open_count),
      closedCount: num(d.closed_count),
      totalCount: num(d.total_count),
    },
    lowestPriceDispenser: lowestPriceDispenser ?? null,
  };
}
