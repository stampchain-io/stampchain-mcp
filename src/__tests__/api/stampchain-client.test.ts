import { vi, describe, it, expect, beforeEach } from 'vitest';
/**
 * Tests for StampchainClient API client
 */

import axios from 'axios';
import { StampchainClient } from '../../api/stampchain-client.js';
import {
  createMockAxiosResponse,
  createMockStamp,
  createMockCollection,
  createMockToken,
} from '../utils/test-helpers.js';

// Get the mocked axios instance
vi.mock('axios');
vi.mock('axios-retry');

describe('StampchainClient', () => {
  let client: StampchainClient;
  let mockAxiosInstance: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    request: ReturnType<typeof vi.fn>;
    interceptors: {
      request: { use: ReturnType<typeof vi.fn> };
      response: { use: ReturnType<typeof vi.fn> };
    };
    defaults: {
      headers: Record<string, string>;
      baseURL: string;
      timeout: number;
    };
  };

  beforeEach(() => {
    // Get the mocked axios create return value
    mockAxiosInstance = {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
      request: vi.fn(),
      interceptors: {
        request: { use: vi.fn() },
        response: { use: vi.fn() },
      },
      defaults: {
        headers: {},
        baseURL: 'https://test.stampchain.io/api',
        timeout: 5000,
      },
    };

    // Make axios.create return our mock instance
    vi.mocked(axios.create).mockReturnValue(mockAxiosInstance as never);

    client = new StampchainClient({
      baseURL: 'https://test.stampchain.io/api',
      timeout: 5000,
      retries: 1,
      retryDelay: 100,
    });

    // Reset all mocks
    vi.clearAllMocks();
  });

  describe('constructor', () => {
    it('should create client with default configuration', () => {
      const defaultClient = new StampchainClient();
      expect(defaultClient).toBeInstanceOf(StampchainClient);
      expect(defaultClient.getApiVersion()).toBe('2.3');
    });

    it('should create client with custom configuration', () => {
      const customClient = new StampchainClient({
        baseURL: 'https://custom.api.com',
        timeout: 10000,
        retries: 5,
        retryDelay: 500,
        apiVersion: '2.2',
      });
      expect(customClient).toBeInstanceOf(StampchainClient);
      expect(customClient.getApiVersion()).toBe('2.2');
    });
  });

  describe('getStamp', () => {
    it('should fetch stamp data successfully', async () => {
      const mockStamp = createMockStamp();
      mockAxiosInstance.get.mockResolvedValueOnce(
        createMockAxiosResponse({
          data: { stamp: mockStamp },
        })
      );

      const result = await client.getStamp(12345);

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/stamps/12345');
      expect(result).toEqual(mockStamp);
    });

    it('should handle API errors gracefully', async () => {
      mockAxiosInstance.get.mockRejectedValueOnce(new Error('Network error'));

      await expect(client.getStamp(12345)).rejects.toThrow('Network error');
      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/stamps/12345');
    });

    it('should handle 404 errors for non-existent stamps', async () => {
      mockAxiosInstance.get.mockRejectedValueOnce({
        response: { status: 404, data: { error: 'Stamp not found' } },
      });

      await expect(client.getStamp(99999)).rejects.toMatchObject({
        response: { status: 404 },
      });
    });
  });

  describe('searchStamps', () => {
    it('should list stamps with the API paging parameters when no query is given', async () => {
      const mockStamps = [createMockStamp(), createMockStamp({ stamp: 12346 })];
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse({ data: mockStamps }));

      const result = await client.searchStamps({
        page_size: 20,
        page: 2,
        sort_order: 'ASC',
      });

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/stamps', {
        params: { limit: 20, page: 2, sort: 'ASC' },
      });
      expect(result).toEqual(mockStamps);
    });

    it('should use the text-search endpoint when a query is given', async () => {
      const rows = [
        {
          stamp: 1,
          cpid: 'A6360128538192758000',
          preview: 'https://stampchain.io/stamps/abc.png',
          mimetype: 'image/png',
          creator: '1GotRejB6XsGgMsM79TvcypeanDJRJbMtg',
          tx_hash: 'abc',
        },
      ];
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse({ data: rows }));

      const result = await client.searchStamps({ query: 'pepe' });

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/stamps/search', {
        params: { q: 'pepe' },
      });
      expect(result[0].stamp).toBe(1);
      expect(result[0].cpid).toBe('A6360128538192758000');
      expect(result[0].stamp_url).toBe('https://stampchain.io/stamps/abc.png');
    });

    it('should route creator filters through the text search', async () => {
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse({ data: [] }));

      const result = await client.searchStamps({ creator: 'nonexistent' });

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/stamps/search', {
        params: { q: 'nonexistent' },
      });
      expect(result).toEqual([]);
    });

    it('should ignore is_cursed (GET /cursed is deprecated under v2.3)', async () => {
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse({ data: [] }));

      await client.searchStamps({ is_cursed: true, limit: 5 });

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/stamps', { params: { limit: 5 } });
    });
  });

  describe('getRecentStamps', () => {
    it('should fetch recent stamps with default limit', async () => {
      const mockStamps = [createMockStamp(), createMockStamp({ stamp: 12346 })];
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse({ data: mockStamps }));

      const result = await client.getRecentStamps();

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/stamps', {
        params: { limit: 20 },
      });
      expect(result).toEqual(mockStamps);
    });

    it('should fetch recent stamps with custom limit', async () => {
      const mockStamps = Array.from({ length: 25 }, (_, i) =>
        createMockStamp({ stamp: 12345 + i })
      );
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse({ data: mockStamps }));

      const result = await client.getRecentStamps(25);

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/stamps', {
        params: { limit: 25 },
      });
      expect(result).toEqual(mockStamps);
    });
  });

  describe('getCollection', () => {
    it('should fetch collection data successfully', async () => {
      const mockCollection = createMockCollection();
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse(mockCollection));

      const result = await client.getCollection('test-collection');

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/collections/test-collection');
      expect(result).toEqual(mockCollection);
    });

    it('should handle non-existent collections', async () => {
      mockAxiosInstance.get.mockRejectedValueOnce({
        response: { status: 404, data: { error: 'Collection not found' } },
      });

      await expect(client.getCollection('nonexistent')).rejects.toMatchObject({
        response: { status: 404 },
      });
    });
  });

  describe('searchCollections', () => {
    it('should search collections with default parameters', async () => {
      const mockCollections = [
        createMockCollection(),
        createMockCollection({ collection_id: 'test-2' }),
      ];
      const mockResponse = {
        data: mockCollections,
        last_block: 844755,
        page: 1,
        limit: 10,
        totalPages: 1,
        total: 2,
      };
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse(mockResponse));

      const result = await client.searchCollections();

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/collections', {
        params: {},
      });
      expect(result).toEqual(mockCollections);
    });

    it('should search collections with custom filters', async () => {
      const mockCollections = [createMockCollection()];
      const mockResponse = {
        data: mockCollections,
        last_block: 844755,
        page: 1,
        limit: 5,
        totalPages: 1,
        total: 1,
      };
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse(mockResponse));

      const params = {
        creator: 'bc1qtest123456789012345678901234567890',
        query: 'Test',
        page_size: 5,
      };

      const result = await client.searchCollections(params);

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/collections', {
        params,
      });
      expect(result).toEqual(mockCollections);
    });
  });

  describe('getToken', () => {
    it('should merge the deploy record with mint data', async () => {
      const mockToken = createMockToken({ tick: 'TEST' });
      mockAxiosInstance.get
        .mockResolvedValueOnce(createMockAxiosResponse({ data: [mockToken] }))
        .mockResolvedValueOnce(
          createMockAxiosResponse({
            mintStatus: {
              max_supply: '1000',
              total_minted: '500',
              limit: '10',
              total_mints: 50,
              progress: '50',
              decimals: 18,
              holders: 7,
              tx_hash: mockToken.tx_hash,
              tick: 'test',
              stamp_url: 'https://stampchain.io/stamps/x.svg',
            },
            holders: 7,
          })
        );

      const result = await client.getToken('TEST');

      expect(mockAxiosInstance.get).toHaveBeenNthCalledWith(1, '/src20/tick/TEST/deploy');
      expect(mockAxiosInstance.get).toHaveBeenNthCalledWith(2, '/src20/tick/TEST/mintData');
      expect(result.tick).toBe('TEST');
      expect(result.holders).toBe(7);
      expect(result.percent_minted).toBe(50);
      expect(result.total_minted).toBe('500');
    });

    it('should read the inlined mint_status the live API returns with the deploy object', async () => {
      const mockToken = createMockToken({ tick: 'KEVIN' });
      mockAxiosInstance.get.mockResolvedValueOnce(
        createMockAxiosResponse({
          last_block: 1,
          data: mockToken,
          mint_status: {
            max_supply: '690000000',
            total_minted: '690000000',
            limit: '420000',
            total_mints: 1687,
            progress: '100',
            decimals: 18,
            holders: 2162,
            tx_hash: mockToken.tx_hash,
            tick: 'kevin',
            stamp_url: 'https://stampchain.io/stamps/x.svg',
          },
        })
      );

      const result = await client.getToken('KEVIN');

      expect(mockAxiosInstance.get).toHaveBeenCalledTimes(1);
      expect(result.holders).toBe(2162);
      expect(result.percent_minted).toBe(100);
      expect(result.total_mints).toBe(1687);
    });

    it('should throw when the tick has no deploy record', async () => {
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse({ data: [] }));

      await expect(client.getToken('NOPE')).rejects.toThrow('Token with ticker NOPE not found');
    });

    it('should still return the deploy record when mint data fails', async () => {
      const mockToken = createMockToken({ tick: 'TEST' });
      mockAxiosInstance.get
        .mockResolvedValueOnce(createMockAxiosResponse({ data: [mockToken] }))
        .mockRejectedValueOnce(new Error('boom'));

      const result = await client.getToken('TEST');

      expect(result.tick).toBe('TEST');
      expect(result.holders).toBeUndefined();
    });
  });

  describe('searchTokens', () => {
    it('should list the newest deployments when no query is given', async () => {
      const mockTokens = [createMockToken(), createMockToken({ tick: 'OTHER' })];
      mockAxiosInstance.get.mockResolvedValueOnce(
        createMockAxiosResponse({
          data: mockTokens,
          last_block: 844755,
          page: 1,
          limit: 10,
          totalPages: 1,
          total: 2,
        })
      );

      const result = await client.searchTokens({ page_size: 10 });

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/src20/tick', {
        params: { op: 'DEPLOY', limit: 10 },
      });
      expect(result).toEqual(mockTokens);
    });

    it('should use the tick search endpoint when a query is given', async () => {
      const rows = [
        {
          tick: 'kevin',
          tx_hash: 'abc',
          progress: 100,
          total_minted: 690000000,
          max_supply: 690000000,
          holders: 2162,
          total_mints: 1687,
          max: '690000000',
          lim: '420000',
          amt: null,
          stamp_url: 'https://stampchain.io/stamps/abc.svg',
        },
        {
          tick: 'kev1n',
          tx_hash: 'def',
          progress: 100,
          total_minted: 1,
          max_supply: 1,
          holders: 1,
          total_mints: 1,
          max: null,
          lim: null,
          amt: null,
          stamp_url: '',
        },
      ];
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse({ data: rows }));

      const result = await client.searchTokens({
        query: 'kev',
        min_holders: 10,
      });

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/src20/search', {
        params: { q: 'kev' },
      });
      expect(result).toHaveLength(1);
      expect(result[0].tick).toBe('kevin');
      expect(result[0].holders).toBe(2162);
      expect(result[0].percent_minted).toBe(100);
    });
  });

  describe('error handling', () => {
    it('should handle network timeouts', async () => {
      const timeoutError = new Error('timeout of 5000ms exceeded');
      timeoutError.name = 'AxiosError';
      mockAxiosInstance.get.mockRejectedValueOnce(timeoutError);

      await expect(client.getStamp(12345)).rejects.toThrow('timeout of 5000ms exceeded');
    });

    it('should handle server errors', async () => {
      mockAxiosInstance.get.mockRejectedValueOnce({
        response: {
          status: 500,
          statusText: 'Internal Server Error',
          data: { error: 'Database connection failed' },
        },
      });

      await expect(client.getStamp(12345)).rejects.toMatchObject({
        response: { status: 500 },
      });
    });

    it('should handle rate limiting', async () => {
      mockAxiosInstance.get.mockRejectedValueOnce({
        response: {
          status: 429,
          statusText: 'Too Many Requests',
          data: { error: 'Rate limit exceeded' },
        },
      });

      await expect(client.getStamp(12345)).rejects.toMatchObject({
        response: { status: 429 },
      });
    });
  });

  describe('API version management', () => {
    it('should get current API version', () => {
      expect(client.getApiVersion()).toBe('2.3');
    });

    it('should set API version', () => {
      client.setApiVersion('2.2');
      expect(client.getApiVersion()).toBe('2.2');
    });

    it('should get available versions', async () => {
      const mockVersions = {
        current: '2.3',
        requestedVersion: '2.3',
        versions: [
          { version: '2.3', status: 'current', releaseDate: '2025-01-15' },
          { version: '2.2', status: 'supported', releaseDate: '2024-06-01' },
        ],
      };
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse(mockVersions));

      const result = await client.getAvailableVersions();
      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/versions');
      expect(result).toEqual(mockVersions);
    });

    it('should test version compatibility', async () => {
      // Mock axios.create for the temporary client in testVersionCompatibility
      const tempMockInstance = {
        get: vi.fn().mockResolvedValueOnce(createMockAxiosResponse({ status: 'OK' })),
      };
      vi.mocked(axios.create).mockReturnValueOnce(tempMockInstance as never);

      const result = await client.testVersionCompatibility('2.2');
      expect(result).toBe(true);
    });

    it('should handle version compatibility failure', async () => {
      mockAxiosInstance.get.mockRejectedValueOnce(new Error('Version not supported'));

      const result = await client.testVersionCompatibility('2.1');
      expect(result).toBe(false);
    });

    it('should get feature availability', () => {
      const features = client.getFeatureAvailability();
      expect(features).toEqual({
        marketData: true,
        recentSales: true,
        enhancedFiltering: true,
        dispenserInfo: true,
        cacheStatus: true,
      });
    });

    it('should get feature availability for older version', () => {
      client.setApiVersion('2.2');
      const features = client.getFeatureAvailability();
      expect(features).toEqual({
        marketData: false,
        recentSales: false,
        enhancedFiltering: false,
        dispenserInfo: false,
        cacheStatus: false,
      });
    });
  });

  describe('getStampMarketData', () => {
    it('should read market_data from the stamp record and map it to camelCase', async () => {
      const stamp = createMockStamp({ stamp: 1 }) as Record<string, unknown>;
      stamp.market_data = {
        floor_price_btc: '0.99',
        floor_price_usd: 75197.43,
        recent_sale_price_btc: null,
        volume_24h_btc: 0,
        volume_7d_btc: 0,
        volume_30d_btc: 0,
        total_volume_btc: 0,
        holder_count: 1,
        data_quality_score: 6,
        price_source: 'counterparty',
        last_price_update: null,
        cache_status: 'outdated',
        activity_level: 'COLD',
        dispensers: { open_count: 0, closed_count: 1, total_count: 1 },
      };
      stamp.lowestPriceDispenser = null;
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse({ data: { stamp } }));

      const result = await client.getStampMarketData(1);

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/stamps/1');
      expect(result).not.toBeNull();
      expect(result?.floorPriceBTC).toBe(0.99);
      expect(result?.holderCount).toBe(1);
      expect(result?.activityLevel).toBe('COLD');
      expect(result?.dispensers.closedCount).toBe(1);
      expect(result?.lowestPriceDispenser).toBeNull();
    });

    it('should return null when the stamp has no market data', async () => {
      const stamp = createMockStamp({ stamp: 2 }) as Record<string, unknown>;
      stamp.market_data = null;
      mockAxiosInstance.get.mockResolvedValueOnce(createMockAxiosResponse({ data: { stamp } }));

      const result = await client.getStampMarketData(2);

      expect(result).toBeNull();
    });
  });
});
