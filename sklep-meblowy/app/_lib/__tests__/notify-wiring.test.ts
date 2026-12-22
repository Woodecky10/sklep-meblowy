import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Czy akcje faktycznie wołają powiadomienie po udanym zapisie.
const insertResultMock = vi.fn();
const notifyIssueMock = vi.fn();
const notifyInquiryMock = vi.fn();

function zapytanieDo(table: string) {
  const row =
    table === "orders"
      ? { id: "zam", user_id: "u1", status: "paid" }
      : { full_name: "Anna Kowalska" };
  const chain = {
    select: () => chain,
    eq: () => chain,
    single: async () => ({ data: row, error: null }),
    maybeSingle: async () => ({ data: row, error: null }),
    insert: () => ({ select: () => ({ single: async () => insertResultMock() }) }),
  };
  return chain;
}

vi.mock("@/app/_lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1", email: "klient@example.com" } } }) },
  })),
  createAdminClient: vi.fn(async () => ({ from: zapytanieDo })),
}));
vi.mock("@/app/_lib/i18n-server", () => ({ getLocale: async () => "pl" }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/app/_lib/reviews", () => ({ getReviewStatus: vi.fn() }));
vi.mock("@/app/_lib/mail/customer-message-notify", () => ({
  notifyAdminOrderIssue: (...a: unknown[]) => notifyIssueMock(...a),
  notifyAdminInquiry: (...a: unknown[]) => notifyInquiryMock(...a),
}));

import { submitOrderIssue } from "@/app/konto/zamowienia/actions";
import { submitInquiry } from "@/app/produkt/actions";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

const reklamacja = () =>
  form({ order_id: "zam", category: "damage", message: "Noga od stołu jest pęknięta." });
const zapytanie = () =>
  form({ customer_email: "klient@example.com", message: "Czy jest w zieleni?" });

beforeEach(() => {
  vi.clearAllMocks();
  insertResultMock.mockReturnValue({ data: { id: "nowe-id" }, error: null });
});

afterEach(() => vi.restoreAllMocks());

describe.each([
  ["submitOrderIssue", () => submitOrderIssue(reklamacja()), notifyIssueMock],
  ["submitInquiry", () => submitInquiry(zapytanie()), notifyInquiryMock],
])("%s", (_nazwa, wyslij, notifyMock) => {
  it("po udanym zapisie powiadamia o nowym wierszu", async () => {
    expect((await wyslij()).ok).toBe(true);
    expect(notifyMock).toHaveBeenCalledTimes(1);
    expect(notifyMock).toHaveBeenCalledWith("nowe-id");
  });

  it("po błędzie zapisu nie powiadamia", async () => {
    insertResultMock.mockReturnValue({ data: null, error: { message: "check" } });
    expect((await wyslij()).ok).toBe(false);
    expect(notifyMock).not.toHaveBeenCalled();
  });
});
