import { vi, describe, it, expect, beforeEach } from "vitest";
/**
 * Tests for balance and block MCP tools, using mocked API responses in the
 * shapes the stampchain.io v2 API returns.
 */

import axios from "axios";
import { StampchainClient } from "../../api/stampchain-client.js";
import {
  GetBalanceTool,
  GetBlockStampsTool,
  GetSrc20BalanceTool,
} from "../../tools/balance.js";
import {
  GetBalanceParamsSchema,
  GetBlockStampsParamsSchema,
  GetSrc20BalanceParamsSchema,
} from "../../schemas/balance.js";
import type {
  BalanceResponse,
  Src20BalanceListResponse,
  Src20TokenBalanceResponse,
} from "../../api/types.js";

vi.mock("axios");
vi.mock("axios-retry");

const TAPROOT =
  "bc1pqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqsyjer9e";
const SEGWIT = "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq";
const LEGACY = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";
const P2SH = "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy";

function mockClient() {
  return {
    getBalance: vi.fn(),
    getSrc20Balance: vi.fn(),
    getSrc20TokenBalance: vi.fn(),
    getBlock: vi.fn(),
  };
}

const balanceResponse: BalanceResponse = {
  page: 2,
  limit: 2,
  totalPages: 3,
  total: 5,
  last_block: 900000,
  btc: {
    address: SEGWIT,
    balance: 0.0123,
    txCount: 7,
    unconfirmedBalance: 0,
    unconfirmedTxCount: 0,
  },
  data: {
    stamps: [
      {
        stamp: 4258,
        cpid: "A4399874976698242000",
        ident: "STAMP",
        balance: 1,
        stamp_mimetype: "image/png",
      },
      {
        stamp: 18516,
        cpid: "A5479264653207171000",
        ident: "STAMP",
        balance: 3,
      },
    ],
    src20: [{ address: SEGWIT, p: "SRC-20", tick: "KEVIN", amt: "1500000" }],
  },
};

describe("Balance Tools", () => {
  let client: ReturnType<typeof mockClient>;

  beforeEach(() => {
    client = mockClient();
  });

  describe("GetBalanceTool", () => {
    it("prints stamps, SRC-20 and BTC from the real response shape", async () => {
      client.getBalance.mockResolvedValueOnce(balanceResponse);
      const tool = new GetBalanceTool(client as never);

      const result = await tool.execute({
        address: SEGWIT,
        page: 2,
        page_size: 2,
      });

      expect(client.getBalance).toHaveBeenCalledWith(SEGWIT, {
        page: 2,
        limit: 2,
      });
      const text = (result.content[0] as { text: string }).text;
      expect(text).toContain(`Address: ${SEGWIT}`);
      expect(text).toContain("BTC Balance: 0.0123 BTC");
      expect(text).toContain("3. Stamp #4258");
      expect(text).toContain("CPID: A4399874976698242000");
      expect(text).toContain("4. Stamp #18516");
      expect(text).toContain("Quantity: 3");
      expect(text).toContain("KEVIN: 1500000");
      expect(text).toContain("Page 2 of 3");
      expect(text).not.toContain("undefined");
    });

    it("handles an address with no holdings", async () => {
      client.getBalance.mockResolvedValueOnce({
        ...balanceResponse,
        page: 1,
        total: 0,
        totalPages: 0,
        data: { stamps: [], src20: [] },
      });
      const tool = new GetBalanceTool(client as never);

      const result = await tool.execute({ address: LEGACY } as never);
      const text = (result.content[0] as { text: string }).text;
      expect(client.getBalance).toHaveBeenCalledWith(LEGACY, {
        page: 1,
        limit: 20,
      });
      expect(text).toContain("No stamps found on this page.");
    });

    it("rejects an invalid address", async () => {
      const tool = new GetBalanceTool(client as never);
      await expect(
        tool.execute({ address: "not-an-address" } as never),
      ).rejects.toThrow();
      expect(client.getBalance).not.toHaveBeenCalled();
    });
  });

  describe("GetSrc20BalanceTool", () => {
    it("prints the SRC-20 list from the real response shape", async () => {
      const list: Src20BalanceListResponse = {
        page: 1,
        limit: 20,
        totalPages: 1,
        total: 2,
        last_block: 900000,
        data: [
          { address: TAPROOT, p: "SRC-20", tick: "KEVIN", amt: "1500000" },
          { address: TAPROOT, p: "SRC-20", tick: "STAMP", amt: 42 },
        ],
      };
      client.getSrc20Balance.mockResolvedValueOnce(list);
      const tool = new GetSrc20BalanceTool(client as never);

      const result = await tool.execute({ address: TAPROOT } as never);

      expect(client.getSrc20Balance).toHaveBeenCalledWith(TAPROOT, {
        page: 1,
        limit: 20,
      });
      const text = (result.content[0] as { text: string }).text;
      expect(text).toContain("Total Tokens: 2");
      expect(text).toContain("1. KEVIN: 1500000");
      expect(text).toContain("2. STAMP: 42");
    });

    it("reports an empty SRC-20 list", async () => {
      client.getSrc20Balance.mockResolvedValueOnce({ data: [] });
      const tool = new GetSrc20BalanceTool(client as never);
      const result = await tool.execute({ address: P2SH } as never);
      expect((result.content[0] as { text: string }).text).toContain(
        "No SRC-20 token balances found",
      );
    });

    it("prints a single tick from the real response shape", async () => {
      const single: Src20TokenBalanceResponse = {
        last_block: 900000,
        data: {
          address: SEGWIT,
          p: "SRC-20",
          tick: "KEVIN",
          amt: "777",
          block_time: "2024-01-01T00:00:00.000Z",
        },
      };
      client.getSrc20TokenBalance.mockResolvedValueOnce(single);
      const tool = new GetSrc20BalanceTool(client as never);

      const result = await tool.execute({
        address: SEGWIT,
        tick: "KEVIN",
      } as never);

      expect(client.getSrc20TokenBalance).toHaveBeenCalledWith(SEGWIT, "KEVIN");
      const text = (result.content[0] as { text: string }).text;
      expect(text).toContain("Token: KEVIN");
      expect(text).toContain("Amount: 777");
      expect(text).toContain("Last Updated:");
    });

    it("reports a missing single tick balance", async () => {
      client.getSrc20TokenBalance.mockResolvedValueOnce({ data: null });
      const tool = new GetSrc20BalanceTool(client as never);
      const result = await tool.execute({
        address: SEGWIT,
        tick: "NOPE",
      } as never);
      expect((result.content[0] as { text: string }).text).toContain(
        "No NOPE balance found",
      );
    });
  });

  describe("GetBlockStampsTool schema", () => {
    it("accepts digit strings and non-negative integers", () => {
      expect(
        GetBlockStampsParamsSchema.parse({ block_index: "780000" }),
      ).toEqual({ block_index: 780000 });
      expect(GetBlockStampsParamsSchema.parse({ block_index: 0 })).toEqual({
        block_index: 0,
      });
      expect(new GetBlockStampsTool(mockClient() as never).name).toBe(
        "get_block_stamps",
      );
    });

    it("rejects partial numeric strings and bad numbers", () => {
      for (const bad of ["12abc", "-1", "1.5", "", " 12", 1.5, -3]) {
        expect(
          GetBlockStampsParamsSchema.safeParse({ block_index: bad }).success,
        ).toBe(false);
      }
    });
  });

  describe("address schema", () => {
    it("accepts taproot, segwit, legacy and p2sh addresses", () => {
      for (const address of [TAPROOT, SEGWIT, LEGACY, P2SH]) {
        expect(GetBalanceParamsSchema.safeParse({ address }).success).toBe(
          true,
        );
        expect(GetSrc20BalanceParamsSchema.safeParse({ address }).success).toBe(
          true,
        );
      }
    });

    it("rejects malformed addresses", () => {
      for (const address of [
        "",
        "abc",
        "bc1qshort",
        "tb1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq",
        `${LEGACY}/../stamps`,
        "0A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
      ]) {
        expect(GetBalanceParamsSchema.safeParse({ address }).success).toBe(
          false,
        );
      }
    });
  });
});

describe("StampchainClient balance endpoints", () => {
  let get: ReturnType<typeof vi.fn>;
  let client: StampchainClient;

  beforeEach(() => {
    get = vi.fn().mockResolvedValue({ data: {} });
    vi.mocked(axios.create).mockReturnValue({
      get,
      interceptors: {
        request: { use: vi.fn() },
        response: { use: vi.fn() },
      },
      defaults: { headers: {} },
    } as never);
    client = new StampchainClient({ baseURL: "https://test.invalid/api" });
  });

  it("encodes the address and passes paging as query params", async () => {
    await client.getBalance("a/b?c", { page: 2, limit: 10 });
    expect(get).toHaveBeenCalledWith("/balance/a%2Fb%3Fc", {
      params: { page: 2, limit: 10 },
    });

    await client.getSrc20Balance(SEGWIT, { page: 3, limit: 5 });
    expect(get).toHaveBeenCalledWith(`/src20/balance/${SEGWIT}`, {
      params: { page: 3, limit: 5 },
    });
  });

  it("encodes address and tick for a single token balance", async () => {
    await client.getSrc20TokenBalance("x y", "🐸/#");
    expect(get).toHaveBeenCalledWith(
      `/src20/balance/x%20y/${encodeURIComponent("🐸/#")}`,
    );
  });
});
