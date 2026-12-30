import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Odpowiedzi sklepu na koncie klienta to prywatne dane czytane i zapisywane
// service-rolem (RLS nie chroni), więc pilnujemy filtrów własności i tego, że
// znacznik w nagłówku nigdy nie wywraca strony.

type Result = { data: unknown; error: { code?: string; message: string } | null };
type Query = { table: string; calls: [string, ...unknown[]][] };

const getUserMock = vi.fn();
let results: Record<string, Result>;
let queries: Query[];

function from(table: string) {
  const query: Query = { table, calls: [] };
  queries.push(query);
  const chain: Record<string, unknown> = {
    then: (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(results[table] ?? { data: [], error: null }).then(resolve, reject),
  };
  for (const method of ["select", "eq", "in", "is", "not", "order", "update", "maybeSingle"]) {
    chain[method] = (...args: unknown[]) => {
      query.calls.push([method, ...args]);
      return chain;
    };
  }
  return chain;
}

vi.mock("@/app/_lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ auth: { getUser: () => getUserMock() } })),
  createAdminClient: vi.fn(async () => ({ from })),
}));
vi.mock("@/app/_lib/i18n-server", () => ({ getLocale: async () => "pl" }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/app/_lib/mail/customer-message-notify", () => ({
  notifyAdminOrderIssue: vi.fn(),
}));

import { getOrdersWithNewsCount } from "@/app/_lib/orders";
import { getAccountIssues, getOrderIdsWithUnseenReplies } from "@/app/_lib/customer-replies-data";
import { markRepliesSeen } from "@/app/konto/zamowienia/actions";

const ORDER = "11111111-1111-4111-8111-111111111111";
const ORDER_2 = "22222222-2222-4222-8222-222222222222";
const ISSUE = "33333333-3333-4333-8333-333333333333";
const REPLY = "44444444-4444-4444-8444-444444444444";

const changed = (id: string) => ({
  id,
  status_updated_at: "2026-12-29T10:00:00Z",
  status_seen_at: null,
});
const unseenReply = (orderId: string) => ({ order_issues: { order_id: orderId } });
const ok = (data: unknown): Result => ({ data, error: null });
const fail = (code: string): Result => ({ data: null, error: { code, message: "boom " + code } });
const calls = (table: string) => queries.filter((q) => q.table === table).flatMap((q) => q.calls);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  results = {};
  queries = [];
  getUserMock.mockResolvedValue({ data: { user: { id: "u1" } } });
});

afterEach(() => vi.restoreAllMocks());

describe("getOrderIdsWithUnseenReplies", () => {
  it("czyta tylko nieobejrzane odpowiedzi klienta i nie powtarza zamówień", async () => {
    results.customer_replies = ok([unseenReply(ORDER), unseenReply(ORDER)]);

    expect(await getOrderIdsWithUnseenReplies("u1")).toEqual([ORDER]);
    expect(calls("customer_replies")).toEqual([
      ["select", "order_issues!inner(order_id, orders!inner(user_id))"],
      ["is", "seen_at", null],
      ["eq", "order_issues.orders.user_id", "u1"],
    ]);
  });

  it.each(["PGRST205", "42P01"])("brak tabeli (%s) to cicha pusta lista", async (code) => {
    results.customer_replies = fail(code);

    expect(await getOrderIdsWithUnseenReplies("u1")).toEqual([]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("inny błąd trafia do logu", async () => {
    results.customer_replies = fail("500");

    expect(await getOrderIdsWithUnseenReplies("u1")).toEqual([]);
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});

describe("getOrdersWithNewsCount", () => {
  it("to samo zamówienie w obu źródłach liczy raz", async () => {
    results.orders = ok([changed(ORDER)]);
    results.customer_replies = ok([unseenReply(ORDER)]);

    expect(await getOrdersWithNewsCount("u1")).toBe(1);
    expect(queries).toHaveLength(2);
    expect(calls("orders")).toContainEqual(["eq", "user_id", "u1"]);
  });

  it("dwa różne zamówienia to 2", async () => {
    results.orders = ok([changed(ORDER)]);
    results.customer_replies = ok([unseenReply(ORDER_2)]);

    expect(await getOrdersWithNewsCount("u1")).toBe(2);
  });

  it("obejrzana zmiana statusu się nie liczy", async () => {
    results.orders = ok([{ ...changed(ORDER), status_seen_at: "2026-12-29T11:00:00Z" }]);

    expect(await getOrdersWithNewsCount("u1")).toBe(0);
  });

  it("błąd odpowiedzi zostawia sam status", async () => {
    results.orders = ok([changed(ORDER)]);
    results.customer_replies = fail("500");

    expect(await getOrdersWithNewsCount("u1")).toBe(1);
  });

  it("błąd statusu zostawia same odpowiedzi", async () => {
    results.orders = fail("42703");
    results.customer_replies = ok([unseenReply(ORDER_2)]);

    expect(await getOrdersWithNewsCount("u1")).toBe(1);
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe("markRepliesSeen", () => {
  beforeEach(() => {
    results.orders = ok({ id: ORDER });
    results.order_issues = ok([{ id: ISSUE }]);
    results.customer_replies = ok([{ id: REPLY }]);
  });

  it("bez sesji → false, bez zapytań", async () => {
    getUserMock.mockResolvedValue({ data: { user: null } });

    expect(await markRepliesSeen(ORDER, [REPLY])).toBe(false);
    expect(queries).toHaveLength(0);
  });

  it("cudze zamówienie → false, bez zapisu", async () => {
    results.orders = ok(null);

    expect(await markRepliesSeen(ORDER, [REPLY])).toBe(false);
    expect(calls("orders")).toContainEqual(["eq", "id", ORDER]);
    expect(calls("orders")).toContainEqual(["eq", "user_id", "u1"]);
    expect(queries.map((q) => q.table)).toEqual(["orders"]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each(["orders", "order_issues"])("błąd odczytu %s → false i log", async (table) => {
    results[table] = fail("500");

    expect(await markRepliesSeen(ORDER, [REPLY])).toBe(false);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("[konto]"), "boom 500");
    expect(calls("customer_replies")).toEqual([]);
  });

  it("własne → zapis tylko po podanych id, z tego zamówienia i nieobejrzanych", async () => {
    expect(await markRepliesSeen(ORDER, [REPLY])).toBe(true);

    expect(calls("order_issues")).toContainEqual(["eq", "order_id", ORDER]);
    expect(calls("customer_replies")).toEqual([
      ["update", { seen_at: expect.any(String) }],
      ["in", "id", [REPLY]],
      ["in", "issue_id", [ISSUE]],
      ["is", "seen_at", null],
      ["select", "id"],
    ]);
  });

  it.each<[string, unknown, unknown]>([
    ["pusta lista", ORDER, []],
    ["lista nie jest tablicą", ORDER, REPLY],
    ["id odpowiedzi nie są UUID", ORDER, ["x", 7, null]],
    ["id zamówienia nie jest UUID", "x", [REPLY]],
  ])("%s → false, bez zapytań", async (_nazwa, orderId, replyIds) => {
    expect(await markRepliesSeen(orderId as string, replyIds as string[])).toBe(false);
    expect(queries).toHaveLength(0);
  });

  it("zamówienie bez zgłoszeń → false, bez zapisu", async () => {
    results.order_issues = ok([]);

    expect(await markRepliesSeen(ORDER, [REPLY])).toBe(false);
    expect(calls("customer_replies")).toEqual([]);
  });

  it("żaden wiersz nie trafiony → false", async () => {
    results.customer_replies = ok([]);

    expect(await markRepliesSeen(ORDER, [REPLY])).toBe(false);
  });

  it("błąd zapisu → false", async () => {
    results.customer_replies = fail("500");

    expect(await markRepliesSeen(ORDER, [REPLY])).toBe(false);
  });
});

describe("getAccountIssues", () => {
  const row = {
    id: ISSUE,
    category: "damage",
    message: "Pęknięta noga.",
    status: "replied",
    created_at: "2026-12-29T10:00:00Z",
    customer_email: "klient@example.com",
    replies: [
      { id: "b", body: "druga", created_at: "2026-12-30T12:00:00Z", seen_at: null },
      { id: "a", body: "pierwsza", created_at: "2026-12-30T09:00:00Z", seen_at: null },
    ],
  };

  it("oddaje tylko pola z typu, odpowiedzi od najstarszej", async () => {
    results.order_issues = ok([row]);

    const [issue] = await getAccountIssues(ORDER);

    expect(Object.keys(issue)).toEqual([
      "id",
      "category",
      "message",
      "status",
      "created_at",
      "replies",
    ]);
    expect(issue.replies.map((r) => r.id)).toEqual(["a", "b"]);
    const query = calls("order_issues");
    expect(query).toContainEqual(["eq", "order_id", ORDER]);
    expect(query).toContainEqual(["order", "created_at", { ascending: false }]);
    const select = query.find(([method]) => method === "select")?.[1] as string;
    expect(select).not.toContain("*");
    expect(select).not.toContain("customer_email");
  });

  it("błąd → [] i log", async () => {
    results.order_issues = fail("500");

    expect(await getAccountIssues(ORDER)).toEqual([]);
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});
