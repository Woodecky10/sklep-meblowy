import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Akcje panelu próbek. Testujemy dwie rzeczy, których nie widać w czystej
// logice z sample-groups.ts: strażnika statusu (druga, nieodświeżona karta
// panelu potrafi wysłać zamówienie, które JUŻ poszło) i to, kiedy w ogóle
// wychodzi mail „próbki wysłane".

const requireAdminMock = vi.fn();
const getSampleOrderByIdMock = vi.fn();
const setSampleOrderStatusMock = vi.fn();
const cancelSampleOrderMock = vi.fn();
const notifySentMock = vi.fn();
const sendMessageMock = vi.fn();
const saveReplyMock = vi.fn();
const updateMock = vi.fn();

vi.mock("@/app/_lib/admin", () => ({
  requireAdmin: (...args: unknown[]) => requireAdminMock(...args),
}));

vi.mock("@/app/_lib/samples", () => ({
  getSampleOrderById: (...args: unknown[]) => getSampleOrderByIdMock(...args),
  setSampleOrderStatus: (...args: unknown[]) => setSampleOrderStatusMock(...args),
  cancelSampleOrder: (...args: unknown[]) => cancelSampleOrderMock(...args),
}));

vi.mock("@/app/_lib/mail/sample-notify", () => ({
  notifyCustomerSampleSent: (...args: unknown[]) => notifySentMock(...args),
}));

vi.mock("@/app/_lib/mail/customer-reply", () => ({
  sendSampleMessage: (...args: unknown[]) => sendMessageMock(...args),
}));

vi.mock("@/app/_lib/customer-replies-data", () => ({
  saveReply: (...args: unknown[]) => saveReplyMock(...args),
}));

vi.mock("@/app/_lib/supabase/server", () => ({
  createAdminClient: async () => ({
    from: (table: string) => ({
      update: (values: unknown) => ({ eq: async () => (updateMock(table, values), { error: null }) }),
    }),
  }),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

// `after` poza kontekstem żądania rzuca — kolejkujemy zadania, żeby sprawdzić,
// czy akcja zaplanowała maila.
const afterTasks: (() => unknown)[] = [];
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    after: (task: () => unknown) => {
      afterTasks.push(task);
    },
  };
});

async function runAfterTasks() {
  for (const task of afterTasks) await task();
}

import { markSamplePacked, markSampleSent, writeToSampleCustomer } from "../actions";

function formData(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

function order(over: Record<string, unknown> = {}) {
  return {
    id: "ord-1",
    status: "packed",
    payment_status: "paid",
    customer_name: "Anna Kowalska",
    customer_email: "klientka@example.com",
    items: [],
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  afterTasks.length = 0;
  requireAdminMock.mockResolvedValue(undefined);
  getSampleOrderByIdMock.mockResolvedValue(order());
  // `true` = ten zapis TRAFIŁ w wiersz (CAS). Od tego zależy, czy wyjdzie mail.
  setSampleOrderStatusMock.mockResolvedValue(true);
});

describe("markSampleSent", () => {
  it("zapisuje status i planuje mail „próbki wysłane”", async () => {
    const res = await markSampleSent(formData({ id: "ord-1", tracking: "PX1" }));
    await runAfterTasks();

    expect(res.ok).toBe(true);
    expect(setSampleOrderStatusMock).toHaveBeenCalledWith("ord-1", "sent", "PX1");
    expect(notifySentMock).toHaveBeenCalledWith("ord-1");
  });

  it("⚠️ zamówienia JUŻ WYSŁANEGO nie da się wysłać drugi raz", async () => {
    // Scenariusz z dwiema kartami panelu: w drugiej, nieodświeżonej, formularz
    // „Wysłane" wciąż stoi z PUSTYM numerem nadania. Bez tej blokady kliknięcie
    // przestawiłoby `sent_at` na „teraz", nadpisało numer nadania pustym
    // stringiem i wysłało klientowi DRUGIEGO maila — bez numeru.
    getSampleOrderByIdMock.mockResolvedValue(order({ status: "sent" }));

    const res = await markSampleSent(formData({ id: "ord-1", tracking: "" }));
    await runAfterTasks();

    expect(res.ok).toBe(false);
    expect(setSampleOrderStatusMock).not.toHaveBeenCalled();
    expect(notifySentMock).not.toHaveBeenCalled();
  });

  it("anulowanego nie wysyłamy (i nie mailujemy)", async () => {
    getSampleOrderByIdMock.mockResolvedValue(order({ status: "cancelled" }));

    const res = await markSampleSent(formData({ id: "ord-1" }));
    await runAfterTasks();

    expect(res.ok).toBe(false);
    expect(setSampleOrderStatusMock).not.toHaveBeenCalled();
    expect(notifySentMock).not.toHaveBeenCalled();
  });

  it("⚠️ PRZEGRANY WYŚCIG: zapis nie trafił w wiersz → zero maila, zero sukcesu", async () => {
    // Strażnik czyta świeży stan, ale między odczytem a zapisem mieści się
    // druga karta panelu — obie potrafią go przejść. Zapis warunkowy przepuszcza
    // jedną; przegrana nie może wysłać klientowi duplikatu maila (bez numeru
    // nadania, bo w jej formularzu pole było puste).
    setSampleOrderStatusMock.mockResolvedValue(false);

    const res = await markSampleSent(formData({ id: "ord-1", tracking: "" }));
    await runAfterTasks();

    expect(res.ok).toBe(false);
    expect(notifySentMock).not.toHaveBeenCalled();
  });

  it("nieudany zapis nie wysyła maila o wysyłce, która się nie zapisała", async () => {
    setSampleOrderStatusMock.mockRejectedValue(new Error("db down"));

    const res = await markSampleSent(formData({ id: "ord-1" }));
    await runAfterTasks();

    expect(res.ok).toBe(false);
    expect(notifySentMock).not.toHaveBeenCalled();
  });

  it("brak identyfikatora kończy się przed dotknięciem bazy", async () => {
    const res = await markSampleSent(formData({ id: "  " }));

    expect(res.ok).toBe(false);
    expect(getSampleOrderByIdMock).not.toHaveBeenCalled();
    expect(notifySentMock).not.toHaveBeenCalled();
  });
});

describe("markSamplePacked", () => {
  it("wysłanego nie da się cofnąć do „spakowane” (paczka poszłaby drugi raz)", async () => {
    getSampleOrderByIdMock.mockResolvedValue(order({ status: "sent" }));

    const res = await markSamplePacked(formData({ id: "ord-1" }));

    expect(res.ok).toBe(false);
    expect(setSampleOrderStatusMock).not.toHaveBeenCalled();
  });
});

describe("writeToSampleCustomer", () => {
  const BODY = "Dzień dobry, brakuje numeru domu.";
  const REPLY = { id: "rep-1", body: BODY, created_at: "2026-12-30T13:20:00Z" };
  const write = (body = BODY) => writeToSampleCustomer(formData({ id: "ord-1", body }));

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sendMessageMock.mockResolvedValue(true);
    saveReplyMock.mockResolvedValue(REPLY);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("wysyła maila, potem zapisuje wiadomość przy zamówieniu", async () => {
    const kolejnosc: string[] = [];
    sendMessageMock.mockImplementation(async () => (kolejnosc.push("mail"), true));
    saveReplyMock.mockImplementation(async () => (kolejnosc.push("zapis"), REPLY));

    const res = await write();

    expect(res).toEqual({ ok: true, message: "Wiadomość wysłana do klienta", reply: REPLY });
    expect(kolejnosc).toEqual(["mail", "zapis"]);
    expect(sendMessageMock).toHaveBeenCalledWith(order(), BODY);
    expect(saveReplyMock).toHaveBeenCalledWith({ sample_order_id: "ord-1" }, BODY);
  });

  // Status próbek znaczy pakowanie i wysyłkę. Baza i tak odrzuciłaby „replied”.
  it("nie rusza statusu zamówienia", async () => {
    await write();

    expect(updateMock).not.toHaveBeenCalled();
    expect(setSampleOrderStatusMock).not.toHaveBeenCalled();
  });

  it("działa też dla anulowanego zamówienia", async () => {
    getSampleOrderByIdMock.mockResolvedValue(order({ status: "cancelled" }));

    expect((await write()).ok).toBe(true);
  });

  it("bez uprawnień admina nic nie czyta i nic nie wysyła", async () => {
    requireAdminMock.mockRejectedValue(new Error("brak dostępu"));

    await expect(write()).rejects.toThrow("brak dostępu");
    expect(getSampleOrderByIdMock).not.toHaveBeenCalled();
    expect(sendMessageMock).not.toHaveBeenCalled();
  });

  // getSampleOrderById oddaje null także przy błędzie bazy, więc komunikat nie
  // może twierdzić, że zamówienia nie ma.
  it("zamówienia nie da się odczytać → zero maila", async () => {
    getSampleOrderByIdMock.mockResolvedValue(null);

    expect(await write()).toEqual({
      ok: false,
      error: "Nie udało się wczytać zamówienia. Odśwież stronę i spróbuj ponownie.",
    });
    expect(sendMessageMock).not.toHaveBeenCalled();
  });

  it("mail nie poszedł → nic się nie zapisuje i nie ma `sent`", async () => {
    sendMessageMock.mockResolvedValue(false);

    expect(await write()).toEqual({
      ok: false,
      error: "Mail nie został wysłany. Sprawdź adres klienta i spróbuj ponownie.",
    });
    expect(saveReplyMock).not.toHaveBeenCalled();
  });

  it("zapis zawodzi po wysłaniu → `sent: true`, bez rady o statusie", async () => {
    saveReplyMock.mockRejectedValue(new Error("db down"));

    expect(await write()).toEqual({
      ok: false,
      sent: true,
      error: "Mail do klienta poszedł, ale nie zapisał się w panelu. Nie wysyłaj go drugi raz.",
    });
    expect(sendMessageMock).toHaveBeenCalledTimes(1);
  });
});
