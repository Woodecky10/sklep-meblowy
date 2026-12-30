import { describe, it, expect } from "vitest";
import { REPLY_MAX, REPLY_MIN, sortReplies, validateReplyBody } from "../customer-replies";

const ZA_KROTKA = "Wpisz odpowiedź (co najmniej 2 znaki).";
const ZA_DLUGA = "Odpowiedź jest za długa (najwyżej 5000 znaków).";

describe("validateReplyBody", () => {
  it("przycina brzegi i ujednolica końce linii", () => {
    expect(validateReplyBody("  Tak\r\n\r\nPozdrawiam  ")).toEqual({
      ok: true,
      value: "Tak\n\nPozdrawiam",
    });
  });

  it.each([[""], [" a "], [null], [undefined], [42]])("odrzuca %j", (raw) => {
    expect(validateReplyBody(raw)).toEqual({ ok: false, error: ZA_KROTKA });
  });

  // CHECK w bazie liczy znaki jak `char_length`: emoji to jeden, nie dwa.
  it("liczy emoji jako jeden znak, tak jak baza", () => {
    expect(validateReplyBody("👍")).toEqual({ ok: false, error: ZA_KROTKA });
    expect(validateReplyBody("👍".repeat(5000))).toEqual({ ok: true, value: "👍".repeat(5000) });
  });

  it("przyjmuje granice długości", () => {
    expect([REPLY_MIN, REPLY_MAX]).toEqual([2, 5000]);
    expect(validateReplyBody("ok")).toEqual({ ok: true, value: "ok" });
    expect(validateReplyBody("a".repeat(5000))).toEqual({ ok: true, value: "a".repeat(5000) });
    expect(validateReplyBody("a".repeat(5001))).toEqual({ ok: false, error: ZA_DLUGA });
  });
});

describe("sortReplies", () => {
  // Napisowo „10:00+02:00” jest po „09:00+00:00”, a w czasie — przed.
  const wczesniejsza = { id: "a", created_at: "2026-12-30T10:00:00+02:00" };
  const pozniejsza = { id: "b", created_at: "2026-12-30T09:00:00+00:00" };

  it("układa od najstarszej według chwili i nie zmienia wejścia", () => {
    const wejscie = [pozniejsza, wczesniejsza];
    expect(sortReplies(wejscie)).toEqual([wczesniejsza, pozniejsza]);
    expect(wejscie).toEqual([pozniejsza, wczesniejsza]);
  });

  it.each([[undefined], [null]])("dla %j daje pustą listę", (brak) => {
    expect(sortReplies(brak)).toEqual([]);
  });
});
