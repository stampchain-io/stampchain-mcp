import { vi, describe, it, expect, beforeEach } from 'vitest';
/**
 * Request-path tests for the coverage client methods (dispensers, holders,
 * activity, wallets, SRC-20 market / balances / holders / transactions,
 * SRC-101, chain). Each asserts the live v2 route and the params sent.
 */
import axios from 'axios';
import { StampchainClient } from '../../api/stampchain-client.js';
import { createMockAxiosResponse } from '../utils/test-helpers.js';

vi.mock('axios');
vi.mock('axios-retry');

describe('StampchainClient coverage methods', () => {
  let client: StampchainClient;
  let get: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    get = vi.fn();
    vi.mocked(axios.create).mockReturnValue({
      get,
      post: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
      request: vi.fn(),
      interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
      defaults: { headers: {}, baseURL: 'https://test.stampchain.io/api', timeout: 5000 },
    } as never);
    client = new StampchainClient({
      baseURL: 'https://test.stampchain.io/api',
      timeout: 5000,
      retries: 1,
    });
  });

  const paged = { data: [], page: 1, limit: 50, total: 0, totalPages: 0 };

  it('dispensers, holders and activity use the stamp sub-routes', async () => {
    get.mockResolvedValue(createMockAxiosResponse(paged));
    await client.getStampDispensers(1, { page: 2, limit: 10 });
    expect(get).toHaveBeenLastCalledWith('/stamps/1/dispensers', {
      params: { page: 2, limit: 10 },
    });
    await client.getDispensersByAddress('bc1qseller', 'open', { limit: 5 });
    expect(get).toHaveBeenLastCalledWith('/stamps/dispensers/bc1qseller', {
      params: { limit: 5, status: 'open' },
    });
    await client.getStampHolders('A6360128538192758000');
    expect(get).toHaveBeenLastCalledWith('/stamps/A6360128538192758000/holders', { params: {} });
    await client.getStampSends(1);
    expect(get).toHaveBeenLastCalledWith('/stamps/1/sends', { params: {} });
    await client.getStampDispenses(1);
    expect(get).toHaveBeenLastCalledWith('/stamps/1/dispenses', { params: {} });
  });

  it('wallet calls use the balance routes with enhanced stamps', async () => {
    get.mockResolvedValue(createMockAxiosResponse(paged));
    await client.getWalletStamps('1Got', 'value_desc', { limit: 3 });
    expect(get).toHaveBeenLastCalledWith('/stamps/balance/1Got', {
      params: { limit: 3, sortBy: 'value_desc', enhanced: true },
    });
    await client.getWalletBalance('1Got', { page: 1 });
    expect(get).toHaveBeenLastCalledWith('/balance/1Got', { params: { page: 1 } });
  });

  it('SRC-20 market, balances and holders', async () => {
    get.mockResolvedValue(createMockAxiosResponse(paged));
    await client.getSrc20Market('volume_24h_btc', 'asc', { limit: 25 });
    expect(get).toHaveBeenLastCalledWith('/src20/market', {
      params: { limit: 25, sort: 'volume_24h_btc', order: 'asc' },
    });
    await client.getSrc20MarketByTick(' KEVIN ');
    expect(get).toHaveBeenLastCalledWith('/src20/market/KEVIN');
    await client.getSrc20Balance('bc1qgse', undefined, { limit: 100 });
    expect(get).toHaveBeenLastCalledWith('/src20/balance/bc1qgse', { params: { limit: 100 } });
    await client.getSrc20Holders('kevin', { limit: 10 });
    expect(get).toHaveBeenLastCalledWith('/src20/balance/snapshot/kevin', {
      params: { limit: 10 },
    });
  });

  it('single-tick balance wraps the one-row answer into the paged shape', async () => {
    get.mockResolvedValueOnce(
      createMockAxiosResponse({ last_block: 5, data: { tick: 'mske', amt: '1' } })
    );
    const r = await client.getSrc20Balance('bc1qgse', 'mske');
    expect(get).toHaveBeenLastCalledWith('/src20/balance/bc1qgse/mske');
    expect(r.data).toHaveLength(1);
    expect(r.total).toBe(1);
  });

  it('SRC-20 transactions pick the route from the filter', async () => {
    get.mockResolvedValue(createMockAxiosResponse(paged));
    await client.getSrc20Transactions({}, { limit: 5 });
    expect(get).toHaveBeenLastCalledWith('/src20', { params: { limit: 5 } });
    await client.getSrc20Transactions({ op: 'DEPLOY' }, { limit: 5 });
    expect(get).toHaveBeenLastCalledWith('/src20/DEPLOY', { params: { limit: 5 } });
    await client.getSrc20Transactions({ tick: 'kevin' }, {});
    expect(get).toHaveBeenLastCalledWith('/src20/tick/kevin', { params: { op: 'MINT' } });
    await client.getSrc20Transactions({ tick: 'kevin', op: 'TRANSFER', block_index: 900000 }, {});
    expect(get).toHaveBeenLastCalledWith('/src20/block/900000/kevin', {
      params: { op: 'TRANSFER' },
    });
    await client.getSrc20Transactions({ block_index: 900000 }, {});
    expect(get).toHaveBeenLastCalledWith('/src20/block/900000', { params: {} });
    get.mockResolvedValueOnce(createMockAxiosResponse({ last_block: 1, data: { tx_hash: 'x' } }));
    const tx = await client.getSrc20Transaction('abc');
    expect(get).toHaveBeenLastCalledWith('/src20/tx/abc');
    expect(tx.tx_hash).toBe('x');
  });

  it('SRC-101 and chain routes', async () => {
    get.mockResolvedValue(createMockAxiosResponse(paged));
    await client.getSrc101Deploys({ limit: 20 });
    expect(get).toHaveBeenLastCalledWith('/src101', { params: { limit: 20 } });
    await client.getSrc101Wallet('bc1q7hf');
    expect(get).toHaveBeenLastCalledWith('/src101/balance/bc1q7hf');
    await client.getSrc101Wallet('bc1q7hf', 'deadbeef');
    expect(get).toHaveBeenLastCalledWith('/src101/deadbeef/address/bc1q7hf', {
      params: { prim: true },
    });
    await client.getHealth();
    expect(get).toHaveBeenLastCalledWith('/health');
    await client.getRecentBlocks(99);
    expect(get).toHaveBeenLastCalledWith('/block/block_count/50');
    await client.getStampsInBlock();
    expect(get).toHaveBeenLastCalledWith('/stamps/block');
    await client.getStampsInBlock(779652);
    expect(get).toHaveBeenLastCalledWith('/stamps/block/779652');
  });
});
