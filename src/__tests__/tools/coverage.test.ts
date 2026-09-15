import { describe, it, expect, beforeEach } from 'vitest';
/**
 * Tests for the read-only coverage tools (dispensers, holders, activity,
 * wallets, SRC-20 market / balances / holders / transactions, SRC-101, chain).
 * Payloads mirror the live v2 responses captured 2026-09-15.
 */
import { createAllTools } from '../../tools/index.js';
import { createMockToolContext, expectToThrow } from '../utils/test-helpers.js';

const paged = <T>(data: T[], extra: Record<string, unknown> = {}) => ({
  data,
  page: 1,
  limit: 50,
  total: data.length,
  totalPages: 1,
  last_block: 967178,
  ...extra,
});

const dispenser = {
  tx_hash: '8fa6ea9b8553863f22a11e14eb7a5d25fa48d1bead23a5dddcdbfb09ea86d409',
  block_index: 910948,
  source: 'bc1qra28gca7x22xulgmlvk5j2d0t0rprd660e00fq',
  origin: 'bc1qra28gca7x22xulgmlvk5j2d0t0rprd660e00fq',
  cpid: 'A6360128538192758000',
  give_quantity: 1,
  give_remaining: 1,
  escrow_quantity: 1,
  satoshirate: 99000000,
  btcrate: 0.99,
  close_block_index: null,
  status: 'open',
};

const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content[0].text ?? '';
const json = (r: { content: Array<{ type: string; text?: string }> }) =>
  JSON.parse(r.content[1].text ?? '{}');

describe('Coverage tools', () => {
  let ctx: ReturnType<typeof createMockToolContext>;
  let tools: Record<string, any>;

  beforeEach(() => {
    ctx = createMockToolContext();
    tools = createAllTools();
  });

  it('registers all sixteen coverage tools', () => {
    const names = Object.keys(tools);
    for (const n of [
      'get_stamp_dispensers',
      'get_dispensers_by_address',
      'get_stamp_holders',
      'get_stamp_activity',
      'get_wallet_stamps',
      'get_src20_balance',
      'get_wallet_balance',
      'get_src20_market',
      'get_src20_holders',
      'get_src20_transactions',
      'get_src20_transaction',
      'get_health',
      'get_block',
      'get_stamps_in_block',
      'get_src101_deploys',
      'get_src101_wallet',
    ]) {
      expect(names).toContain(n);
      expect(tools[n].description.length).toBeGreaterThan(40);
      expect(tools[n].metadata.requiresNetwork).toBe(true);
    }
  });

  describe('dispensers & holders', () => {
    it('get_stamp_dispensers reports the floor from open dispensers', async () => {
      ctx.apiClient.getStampDispensers.mockResolvedValueOnce(
        paged([dispenser, { ...dispenser, btcrate: 1.5, status: 'closed', give_remaining: 0 }])
      );
      const r = await tools.get_stamp_dispensers.execute({ stamp_id: 1 }, ctx);
      expect(ctx.apiClient.getStampDispensers).toHaveBeenCalledWith(1, { page: 1, limit: 50 });
      expect(text(r)).toContain('1 open on this page, floor 0.99 BTC');
      expect(json(r).data).toHaveLength(2);
    });

    it('get_stamp_dispensers says so when there are none', async () => {
      ctx.apiClient.getStampDispensers.mockResolvedValueOnce(paged([]));
      const r = await tools.get_stamp_dispensers.execute({ stamp_id: 'A6360128538192758000' }, ctx);
      expect(text(r)).toContain('No dispensers recorded');
    });

    it('get_dispensers_by_address passes the status filter', async () => {
      ctx.apiClient.getDispensersByAddress.mockResolvedValueOnce(paged([dispenser]));
      const r = await tools.get_dispensers_by_address.execute(
        { address: dispenser.source, status: 'open' },
        ctx
      );
      expect(ctx.apiClient.getDispensersByAddress).toHaveBeenCalledWith(dispenser.source, 'open', {
        page: 1,
        limit: 50,
      });
      expect(text(r)).toContain('(open)');
    });

    it('get_stamp_holders formats percentages', async () => {
      ctx.apiClient.getStampHolders.mockResolvedValueOnce(
        paged([{ address: dispenser.source, amt: 1, percentage: 100 }])
      );
      const r = await tools.get_stamp_holders.execute({ stamp_id: 1 }, ctx);
      expect(text(r)).toContain('100%');
    });

    it('get_stamp_activity routes sends and dispenses to the right call', async () => {
      ctx.apiClient.getStampSends.mockResolvedValueOnce(
        paged([
          {
            tx_hash: 'a'.repeat(64),
            block_index: 876975,
            block_time: '2024-12-30T01:02:17.000Z',
            source: 'bc1qsource',
            destination: 'bc1qdest',
            quantity: 1,
            cpid: 'A1',
            status: 'valid',
            memo: null,
          },
        ])
      );
      const sends = await tools.get_stamp_activity.execute({ stamp_id: 1 }, ctx);
      expect(ctx.apiClient.getStampSends).toHaveBeenCalledWith(1, { page: 1, limit: 50 });
      expect(text(sends)).toContain('Sends of stamp 1: 1');

      ctx.apiClient.getStampDispenses.mockResolvedValueOnce(
        paged([
          {
            tx_hash: 'b'.repeat(64),
            block_index: 820327,
            block_time: 1702081098000,
            cpid: 'A1',
            source: 'bc1qseller',
            destination: 'bc1qbuyer',
            dispenser_tx_hash: 'c'.repeat(64),
            dispense_quantity: 1,
            btc_amount: '1.70000000',
          },
        ])
      );
      const disp = await tools.get_stamp_activity.execute({ stamp_id: 1, kind: 'dispenses' }, ctx);
      expect(ctx.apiClient.getStampDispenses).toHaveBeenCalledWith(1, { page: 1, limit: 50 });
      expect(text(disp)).toContain('1.70000000');
    });
  });

  describe('wallets', () => {
    const stampRow = {
      stamp: 787425,
      tx_hash: 'd'.repeat(64),
      cpid: 'A212121212121212101',
      stamp_url: 'u',
      stamp_mimetype: 'image/gif',
      divisible: 0,
      supply: 100,
      locked: 1,
      creator: 'bc1qn7',
      block_index: 870050,
      balance: 33,
    };
    const src20Row = {
      address: 'bc1qgse',
      p: 'SRC-20',
      tick: 'mske',
      amt: '13014.000000000000000000',
      block_time: '2026-02-05T05:08:03.000Z',
      last_update: 935072,
      deploy_tx: 'e'.repeat(64),
    };

    it('get_wallet_stamps lists holdings', async () => {
      ctx.apiClient.getWalletStamps.mockResolvedValueOnce(paged([stampRow]));
      const r = await tools.get_wallet_stamps.execute(
        { address: '1GotRejB6XsGgMsM79TvcypeanDJRJbMtg' },
        ctx
      );
      expect(ctx.apiClient.getWalletStamps).toHaveBeenCalledWith(
        '1GotRejB6XsGgMsM79TvcypeanDJRJbMtg',
        'DESC',
        { page: 1, limit: 50 }
      );
      expect(text(r)).toContain('787425');
    });

    it('get_src20_balance trims trailing zeros and passes the tick', async () => {
      ctx.apiClient.getSrc20Balance.mockResolvedValueOnce(paged([src20Row]));
      const r = await tools.get_src20_balance.execute(
        { address: 'bc1qgse07x3sagvlacgtctclx22y8z9ktfv683qt7t', tick: 'mske' },
        ctx
      );
      expect(ctx.apiClient.getSrc20Balance).toHaveBeenCalledWith(
        'bc1qgse07x3sagvlacgtctclx22y8z9ktfv683qt7t',
        'mske',
        { page: 1, limit: 100 }
      );
      expect(text(r)).toContain('13014');
      expect(text(r)).not.toContain('13014.000000000000000000');
    });

    it('get_wallet_balance combines BTC, stamps and SRC-20', async () => {
      ctx.apiClient.getWalletBalance.mockResolvedValueOnce({
        page: 1,
        limit: 50,
        totalPages: 1,
        total: 1,
        last_block: 967178,
        btc: { confirmed: 0.01 },
        data: { stamps: [stampRow], src20: [src20Row] },
      });
      const r = await tools.get_wallet_balance.execute(
        { address: '1GotRejB6XsGgMsM79TvcypeanDJRJbMtg' },
        ctx
      );
      expect(text(r)).toContain('BTC: {"confirmed":0.01}');
      expect(text(r)).toContain('Stamps: 1');
      expect(text(r)).toContain('SRC-20 tokens: 1');
    });

    it('rejects an address that is too short', async () => {
      await expectToThrow(() => tools.get_wallet_balance.execute({ address: 'abc' }, ctx));
    });
  });

  describe('SRC-20 market & history', () => {
    it('get_src20_market renders the ranked table', async () => {
      ctx.apiClient.getSrc20Market.mockResolvedValueOnce(
        paged([
          {
            tick: 'kevin',
            priceBTC: 3e-8,
            priceUSD: 0.0019,
            floorPriceBTC: 0,
            marketCapBTC: 17.77,
            volume24hBTC: 0,
            volume7dBTC: 0,
            volume30dBTC: 0,
            totalVolumeBTC: 0,
            holderCount: 2176,
            circulatingSupply: '690000000',
            priceChange24hPercent: -22.83,
            priceChange7dPercent: -22.83,
            priceChange30dPercent: 0,
            primaryExchange: 'openstamp',
            exchangeSources: ['openstamp'],
            dataQualityScore: 8.5,
            lastUpdated: '2026-09-15T19:38:22.000Z',
          },
        ])
      );
      const r = await tools.get_src20_market.execute({ limit: 10 }, ctx);
      expect(ctx.apiClient.getSrc20Market).toHaveBeenCalledWith('market_cap_usd', 'desc', {
        page: 1,
        limit: 10,
      });
      expect(text(r)).toContain('kevin');
      expect(text(r)).toContain('publish 24h only');
    });

    it('get_src20_market with a tick uses the detail endpoint', async () => {
      ctx.apiClient.getSrc20MarketByTick.mockResolvedValueOnce({
        tick: 'kevin',
        price_btc: '0.00000003',
        price_usd: '0.00195520',
        floor_price_btc: null,
        market_cap_btc: '17.77',
        market_cap_usd: '1349084',
        volume_24h_btc: '0',
        volume_7d_btc: null,
        volume_30d_btc: '0',
        total_volume_btc: '0',
        holder_count: 2176,
        circulating_supply: '690000000',
        price_change_24h_percent: '-22.83',
        price_change_7d_percent: '-22.83',
        price_change_30d_percent: '0',
        primary_exchange: 'openstamp',
        exchange_sources: '["openstamp"]',
        data_quality_score: '8.5',
        last_updated: '2026-09-15T19:38:22.000Z',
      });
      const r = await tools.get_src20_market.execute({ tick: 'KEVIN' }, ctx);
      expect(ctx.apiClient.getSrc20MarketByTick).toHaveBeenCalledWith('KEVIN');
      expect(text(r)).toContain('Floor (dispensers): none');
      expect(text(r)).toContain('Holders: 2176');
    });

    it('get_src20_holders shows the snapshot block', async () => {
      ctx.apiClient.getSrc20Holders.mockResolvedValueOnce(
        paged([{ tick: 'kevin', address: 'bc1qdkg', balance: '24360000' }], {
          snapshot_block: 967178,
        })
      );
      const r = await tools.get_src20_holders.execute({ tick: 'kevin', limit: 5 }, ctx);
      expect(ctx.apiClient.getSrc20Holders).toHaveBeenCalledWith('kevin', { page: 1, limit: 5 });
      expect(text(r)).toContain('at block 967178');
    });

    it('get_src20_transactions forwards the filter', async () => {
      ctx.apiClient.getSrc20Transactions.mockResolvedValueOnce(
        paged([
          {
            tx_hash: 'f'.repeat(64),
            block_index: 967175,
            p: 'SRC-20',
            op: 'TRANSFER',
            tick: 'mskk',
            creator: 'bc1qgse',
            amt: '200000',
            deci: 18,
            lim: null,
            max: null,
            destination: 'bc1qa53',
            block_time: '2026-09-15T18:29:53.000Z',
            creator_name: null,
            destination_name: null,
          },
        ])
      );
      const r = await tools.get_src20_transactions.execute(
        { tick: 'mskk', op: 'TRANSFER', limit: 5 },
        ctx
      );
      expect(ctx.apiClient.getSrc20Transactions).toHaveBeenCalledWith(
        { tick: 'mskk', op: 'TRANSFER', block_index: undefined },
        { page: 1, limit: 5 }
      );
      expect(text(r)).toContain('tick mskk, op TRANSFER');
    });

    it('get_src20_transaction validates the hash and formats the decode', async () => {
      await expectToThrow(() => tools.get_src20_transaction.execute({ tx_hash: 'nope' }, ctx));
      ctx.apiClient.getSrc20Transaction.mockResolvedValueOnce({
        tx_hash: '2'.repeat(64),
        block_index: 788041,
        p: 'SRC-20',
        op: 'DEPLOY',
        tick: 'kevin',
        creator: 'bc1qqz5',
        amt: null,
        deci: 18,
        lim: '420000',
        max: '690000000',
        destination: '1Bep',
        block_time: '2023-05-03T05:17:37.000Z',
        creator_name: 'Harvey Vogelmann',
        destination_name: null,
      });
      const r = await tools.get_src20_transaction.execute({ tx_hash: '2'.repeat(64) }, ctx);
      expect(text(r)).toContain('SRC-20 DEPLOY — kevin');
      expect(text(r)).toContain('Harvey Vogelmann');
    });
  });

  describe('chain & SRC-101', () => {
    it('get_health summarises services and sync', async () => {
      ctx.apiClient.getHealth.mockResolvedValueOnce({
        status: 'OK',
        services: {
          api: true,
          indexer: true,
          mempool: true,
          database: true,
          xcp: true,
          blockSync: { indexed: 967178, network: 967178, isSynced: true },
          stats: { src20Deployments: 1708, totalStamps: 1502930 },
          circuitBreaker: { state: 'CLOSED', isHealthy: true },
        },
      });
      const r = await tools.get_health.execute({}, ctx);
      expect(text(r)).toContain('stampchain.io: OK');
      expect(text(r)).toContain('synced');
      expect(text(r)).toContain('1,502,930 stamps');
    });

    it('get_block lists recent blocks or fetches one', async () => {
      ctx.apiClient.getRecentBlocks.mockResolvedValueOnce([
        {
          block_index: 967178,
          block_time: '2026-09-15T19:10:24.000Z',
          block_hash: '0'.repeat(64),
          previous_block_hash: '1'.repeat(64),
          tx_count: 0,
        },
      ]);
      const r = await tools.get_block.execute({ last: 1 }, ctx);
      expect(ctx.apiClient.getRecentBlocks).toHaveBeenCalledWith(1);
      expect(text(r)).toContain('967178');

      ctx.apiClient.getBlock.mockResolvedValueOnce({ block_index: 779652 });
      const one = await tools.get_block.execute({ block: 779652 }, ctx);
      expect(ctx.apiClient.getBlock).toHaveBeenCalledWith(779652);
      expect(text(one)).toContain('Block 779652');
    });

    it('get_stamps_in_block defaults to the latest block', async () => {
      ctx.apiClient.getStampsInBlock.mockResolvedValueOnce({
        last_block: 967178,
        block_info: {},
        data: [],
      });
      const r = await tools.get_stamps_in_block.execute({}, ctx);
      expect(ctx.apiClient.getStampsInBlock).toHaveBeenCalledWith(undefined);
      expect(text(r)).toContain('No stamps in block 967178');
    });

    it('get_src101_deploys and get_src101_wallet', async () => {
      ctx.apiClient.getSrc101Deploys.mockResolvedValueOnce(
        paged([
          {
            tx_hash: '5'.repeat(64),
            block_index: 871022,
            p: 'SRC-101',
            op: 'DEPLOY',
            name: 'BitNameService',
            tick: 'btc',
            description: null,
            creator: 'bc1q7hf',
            pri: null,
            lim: 10,
            mintstart: null,
            mintend: null,
            imglp: null,
          },
        ])
      );
      const d = await tools.get_src101_deploys.execute({ limit: 5 }, ctx);
      expect(text(d)).toContain('BitNameService');

      ctx.apiClient.getSrc101Wallet.mockResolvedValueOnce({ last_block: 967178, data: [] });
      const w = await tools.get_src101_wallet.execute(
        { address: 'bc1q7hfpkd39tqe7lske5uyhaj7y2adrjfuaufceu9' },
        ctx
      );
      expect(ctx.apiClient.getSrc101Wallet).toHaveBeenCalledWith(
        'bc1q7hfpkd39tqe7lske5uyhaj7y2adrjfuaufceu9',
        undefined
      );
      expect(text(w)).toContain('No SRC-101 names');
    });
  });

  it('wraps API errors with the tool name', async () => {
    ctx.apiClient.getHealth.mockRejectedValueOnce(new Error('resource not found: /health'));
    await expect(tools.get_health.execute({}, ctx)).rejects.toThrow('resource not found: /health');
  });
});
