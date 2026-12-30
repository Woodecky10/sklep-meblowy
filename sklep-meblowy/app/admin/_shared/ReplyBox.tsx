"use client";

import { useId, useSyncExternalStore } from "react";
import {
  REPLY_MAX,
  type CustomerReply,
  type ReplyResult,
} from "@/app/_lib/customer-replies";

// ⚠️ Stan pola żyje POZA komponentem. Zmiana filtra odmontowuje wiersz — gdyby
// „wysyłam” siedziało w `useState`, po powrocie pole byłoby odblokowane w
// trakcie wysyłki i klient mógłby dostać tego samego maila dwa razy.
type BoxState = {
  open: boolean;
  draft: string;
  sending: boolean;
  // Komunikat, który ma zostać w wierszu (toast znika po 3 s).
  alert: string | null;
};

const IDLE: BoxState = { open: false, draft: "", sending: false, alert: null };
const UNKNOWN_OUTCOME =
  "Nie wiadomo, czy mail wyszedł. Odśwież stronę i sprawdź, zanim wyślesz ponownie.";

const REPLY_TEXTS = {
  open: "Odpowiedz",
  again: "Odpowiedz ponownie",
  field: "Odpowiedź do klienta",
  submit: "Wyślij odpowiedź",
  sent: "Wysłano",
};

const boxes = new Map<string, BoxState>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getBox(key: string): BoxState {
  return boxes.get(key) ?? IDLE;
}

function patchBox(key: string, patch: Partial<BoxState>) {
  boxes.set(key, { ...getBox(key), ...patch });
  listeners.forEach((listener) => listener());
}

// Szkic w sessionStorage przeżywa odświeżenie strony. Gdy przeglądarka go
// blokuje, zostaje ten w pamięci.
function readDraft(key: string): string {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeDraft(key: string, draft: string) {
  try {
    if (draft) sessionStorage.setItem(key, draft);
    else sessionStorage.removeItem(key);
  } catch {
    // brak sessionStorage
  }
}

const dateFormat = new Intl.DateTimeFormat("pl-PL", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Warsaw",
});

export default function ReplyBox({
  storageKey,
  replies,
  send,
  onSent,
  onError,
  texts = REPLY_TEXTS,
}: {
  storageKey: string;
  replies: CustomerReply[];
  send: (body: string) => Promise<ReplyResult>;
  onSent: (reply: CustomerReply) => void;
  onError: (message: string) => void;
  // Inne napisy tam, gdzie sklep pisze pierwszy, a nie odpowiada.
  texts?: typeof REPLY_TEXTS;
}) {
  const fieldId = useId();
  const { open, draft, sending, alert } = useSyncExternalStore(
    subscribe,
    () => getBox(storageKey),
    () => IDLE
  );

  function close(patch?: Partial<BoxState>) {
    writeDraft(storageKey, "");
    patchBox(storageKey, { open: false, draft: "", sending: false, ...patch });
  }

  async function submit() {
    if (getBox(storageKey).sending) return;
    patchBox(storageKey, { sending: true, alert: null });

    let res: ReplyResult;
    try {
      res = await send(draft);
    } catch (err) {
      console.error("[odpowiedzi] brak odpowiedzi serwera:", err);
      patchBox(storageKey, { sending: false, alert: UNKNOWN_OUTCOME });
      onError(UNKNOWN_OUTCOME);
      return;
    }

    if (res.ok) {
      close();
      onSent(res.reply);
      return;
    }
    if (res.sent) close({ alert: res.error });
    else patchBox(storageKey, { sending: false });
    onError(res.error);
  }

  return (
    // data-guard-ignore: „Zapisz i wyjdź” ze strażnika zmian wysłałoby maila do klienta.
    <div data-guard-ignore className="flex flex-col items-start gap-3">
      {replies.length > 0 && (
        <ul className="w-full flex flex-col gap-2">
          {replies.map((reply) => (
            <li
              key={reply.id}
              className="border-l-2 border-[var(--color-gold)] pl-3 flex flex-col gap-1"
            >
              <span className="text-xs text-[var(--muted)]">
                {texts.sent} {dateFormat.format(new Date(reply.created_at))}
              </span>
              <p className="text-sm text-[var(--fg)] whitespace-pre-wrap leading-relaxed">
                {reply.body}
              </p>
            </li>
          ))}
        </ul>
      )}

      {alert && (
        <p
          role="alert"
          className="w-full text-sm text-red-700 dark:text-red-300 border border-red-300 dark:border-red-900 rounded-xl p-3"
        >
          {alert}
        </p>
      )}

      {open ? (
        <div className="w-full flex flex-col gap-2">
          <label
            htmlFor={fieldId}
            className="text-xs font-sans uppercase tracking-widest text-[var(--muted)]"
          >
            {texts.field}
          </label>
          <textarea
            id={fieldId}
            aria-describedby={`${fieldId}-hint`}
            value={draft}
            onChange={(e) => {
              writeDraft(storageKey, e.target.value);
              patchBox(storageKey, { draft: e.target.value });
            }}
            disabled={sending}
            maxLength={REPLY_MAX}
            rows={5}
            className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-sm text-[var(--fg)] focus:outline-none focus:border-[var(--color-gold)] disabled:opacity-50"
          />
          <span id={`${fieldId}-hint`} className="text-xs text-[var(--muted)]">
            Klient dostanie ją mailem.
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={submit}
              disabled={sending}
              className="px-3 py-1.5 text-xs font-sans uppercase tracking-widest border border-[var(--color-gold)] bg-[var(--color-gold)] text-[var(--color-navy)] rounded-full disabled:opacity-50"
            >
              {sending ? "Wysyłam..." : texts.submit}
            </button>
            <button
              type="button"
              onClick={() => close()}
              disabled={sending}
              className="px-3 py-1.5 text-xs font-sans uppercase tracking-widest border border-[var(--border)] text-[var(--muted)] rounded-full disabled:opacity-50"
            >
              Anuluj
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() =>
            patchBox(storageKey, {
              open: true,
              draft: getBox(storageKey).draft || readDraft(storageKey),
            })
          }
          className="px-3 py-1.5 text-xs font-sans uppercase tracking-widest border border-[var(--color-gold)] text-[var(--color-gold)] rounded-full hover:bg-[var(--color-gold)] hover:text-[var(--bg)] transition-colors"
        >
          {replies.length > 0 ? texts.again : texts.open}
        </button>
      )}
    </div>
  );
}
