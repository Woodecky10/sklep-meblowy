import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Odpowiedzi z panelu idą do PRAWDZIWYCH klientów. Pilnujemy kolejności
// mail → zapis → status i tego, żeby wynik nigdy nie kłamał: ani o wysyłce,
// której nie było, ani o braku wysyłki, która już poszła.

const requireAdminMock = vi.fn();
const getInquiryMock = vi.fn();
const getIssueMock = vi.fn();
const sendInquiryMock = vi.fn();
const sendIssueMock = vi.fn();
const saveReplyMock = vi.fn();
const updateMock = vi.fn();
const revalidatePathMock = vi.fn();

vi.mock("@/app/_lib/admin", () => ({
  requireAdmin: (...args: unknown[]) => requireAdminMock(...args),
}));

vi.mock("@/app/_lib/inquiries", () => ({
  getInquiryForMail: (...args: unknown[]) => getInquiryMock(...args),
}));

vi.mock("@/app/_lib/order-issues-data", () => ({
  getOrderIssueForMail: (...args: unknown[]) => getIssueMock(...args),
}));

vi.mock("@/app/_lib/mail/customer-reply", () => ({
  sendInquiryReply: (...args: unknown[]) => sendInquiryMock(...args),
  sendIssueReply: (...args: unknown[]) => sendIssueMock(...args),
}));

vi.mock("@/app/_lib/customer-replies-data", () => ({
  saveReply: (...args: unknown[]) => saveReplyMock(...args),
}));

vi.mock("@/app/_lib/supabase/server", () => ({
  createAdminClient: async () => ({
    from: (table: string) => ({
      update: (values: unknown) => ({
        eq: (column: string, value: string) => updateMock(table, values, column, value),
      }),
    }),
  }),
}));

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

import { replyToInquiry } from "../../zapytania/actions";
import { replyToOrderIssue } from "../../reklamacje/actions";

const BODY = "Dzień dobry, tak, ten kolor jest dostępny.";
const REPLY = { id: "rep-1", body: BODY, created_at: "2026-12-30T13:20:00Z" };
const SENT_NOT_SAVED =
  "Mail do klienta poszedł, ale nie zapisał się w panelu. Nie wysyłaj go drugi raz, tylko zmień status ręcznie.";

function formData(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  requireAdminMock.mockResolvedValue(undefined);
  sendInquiryMock.mockResolvedValue(true);
  sendIssueMock.mockResolvedValue(true);
  saveReplyMock.mockResolvedValue(REPLY);
  updateMock.mockResolvedValue({ error: null });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each([
  {
    name: "replyToInquiry",
    action: replyToInquiry,
    read: getInquiryMock,
    send: sendInquiryMock,
    row: { id: "row-1", customer_email: "klient@example.com" },
    table: "product_inquiries",
    parent: { inquiry_id: "row-1" },
    paths: ["/admin/zapytania"],
  },
  {
    name: "replyToOrderIssue",
    action: replyToOrderIssue,
    read: getIssueMock,
    send: sendIssueMock,
    row: { id: "row-1", order_id: "ord-9", customer_email: "klient@example.com" },
    table: "order_issues",
    parent: { issue_id: "row-1" },
    paths: ["/admin/reklamacje", "/konto/zamowienia/ord-9"],
  },
])("$name", ({ action, read, send, row, table, parent, paths }) => {
  const call = (body = BODY) => action(formData({ id: "row-1", body }));

  beforeEach(() => {
    read.mockResolvedValue(row);
  });

  it("wysyła maila, potem zapisuje, potem ustawia status „replied”", async () => {
    const order: string[] = [];
    send.mockImplementation(async () => (order.push("mail"), true));
    saveReplyMock.mockImplementation(async () => (order.push("zapis"), REPLY));
    updateMock.mockImplementation(async () => (order.push("status"), { error: null }));

    const res = await call();

    expect(res).toEqual({ ok: true, message: "Odpowiedź wysłana do klienta", reply: REPLY });
    expect(order).toEqual(["mail", "zapis", "status"]);
    expect(send).toHaveBeenCalledWith(row, BODY);
    expect(saveReplyMock).toHaveBeenCalledWith(parent, BODY);
    expect(updateMock).toHaveBeenCalledWith(table, { status: "replied" }, "id", "row-1");
    expect(revalidatePathMock.mock.calls.map((c) => c[0])).toEqual(paths);
  });

  it("bez uprawnień admina nic nie czyta i nic nie wysyła", async () => {
    requireAdminMock.mockRejectedValue(new Error("brak dostępu"));

    await expect(call()).rejects.toThrow("brak dostępu");
    expect(read).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("pusta treść nie wychodzi", async () => {
    const res = await call("  \r\n ");

    expect(res).toEqual({ ok: false, error: "Wpisz odpowiedź (co najmniej 2 znaki)." });
    expect(send).not.toHaveBeenCalled();
  });

  it("wiersza nie ma → zero maila", async () => {
    read.mockResolvedValue(null);

    const res = await call();

    expect(res).toEqual({ ok: false, error: "Tej wiadomości już nie ma. Odśwież stronę." });
    expect(send).not.toHaveBeenCalled();
  });

  it("odczyt rzuca → zero maila", async () => {
    read.mockRejectedValue(new Error("db down"));

    const res = await call();

    expect(res).toEqual({
      ok: false,
      error: "Nie udało się wczytać wiadomości. Spróbuj ponownie.",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("mail nie poszedł → nic się nie zapisuje i nie ma `sent`", async () => {
    send.mockResolvedValue(false);

    const res = await call();

    expect(res).toEqual({
      ok: false,
      error: "Mail nie został wysłany. Sprawdź adres klienta i spróbuj ponownie.",
    });
    expect(saveReplyMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("zapis zawodzi po wysłaniu → `sent: true`", async () => {
    saveReplyMock.mockRejectedValue(new Error("db down"));

    expect(await call()).toEqual({ ok: false, sent: true, error: SENT_NOT_SAVED });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("status zwraca błąd po wysłaniu → `sent: true`", async () => {
    updateMock.mockResolvedValue({ error: { message: "db down" } });

    expect(await call()).toEqual({ ok: false, sent: true, error: SENT_NOT_SAVED });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("status rzuca po wysłaniu → `sent: true`", async () => {
    updateMock.mockRejectedValue(new Error("fetch failed"));

    expect(await call()).toEqual({ ok: false, sent: true, error: SENT_NOT_SAVED });
  });
});
