"use server";

// Akcje panelu właścicielki dla zamówień próbek. Cały zapis idzie przez warstwę
// danych (app/_lib/samples.ts), która rozmawia z bazą service_rolem — na
// `sample_orders` nie ma polityki dla admina, więc klient sesyjny nie zobaczyłby
// ani nie zmienił tu niczego.
//
// ⚠️ W pliku "use server" eksportujemy WYŁĄCZNIE async funkcje (typy i stałe
// wysypują się pod Turbopackiem na ReferenceError).

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { requireAdmin } from "@/app/_lib/admin";
import type { ReplyResult } from "@/app/_lib/customer-replies";
import { sendSampleMessage } from "@/app/_lib/mail/customer-reply";
import { notifyCustomerSampleSent } from "@/app/_lib/mail/sample-notify";
import {
  cancelSampleOrder,
  getSampleOrderById,
  setSampleOrderStatus,
} from "@/app/_lib/samples";
import type { ActionResult, SampleOrderStatus } from "@/app/_lib/types";
import { deliverReply } from "../_shared/deliver-reply";
import { SAMPLE_STATUS_LABELS } from "./sample-groups";

const PANEL_PATH = "/admin/probki";

// Wspólna bramka zmiany statusu.
//
// ⚠️ `setSampleOrderStatus` blokuje wyłącznie powtórzenie TEGO SAMEGO statusu
// (CAS na `status`) — przejście „cancelled" → „packed"/„sent" przeleciałoby
// przez nie bez przeszkód. Panel takich przejść nie oferuje, ale sam brak
// przycisku nie wystarcza: druga, nieodświeżona karta panelu pokazuje przyciski
// sprzed zmiany. Dlatego legalność przejścia sprawdzamy tuż przed zapisem, na
// świeżym odczycie — strażnik odpowiada za REGUŁY i czytelny komunikat, CAS
// za WYŚCIG dwóch równoległych zapisów.
//
// Blokujemy zawsze „cancelled" (wskrzeszenie + kolejne „Anuluj" zwolniłoby
// darmową pulę DRUGI raz, sześć gratisów zamiast trzech), a `alsoBlock` dokłada
// stany zabronione dla konkretnej akcji.
async function guardStatusChange(
  id: string,
  what: string,
  alsoBlock: SampleOrderStatus[] = []
): Promise<{ ok: false; error: string } | null> {
  const order = await getSampleOrderById(id);
  if (!order) {
    return { ok: false, error: "Nie znaleziono tego zamówienia — odśwież stronę." };
  }
  if (order.status === "cancelled" || alsoBlock.includes(order.status)) {
    return {
      ok: false,
      error: `To zamówienie ma już status „${SAMPLE_STATUS_LABELS[order.status]}” — nie da się go ${what}. Odśwież stronę.`,
    };
  }
  return null;
}

export async function markSamplePacked(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false, error: "Brak identyfikatora zamówienia" };

  // ⚠️ „Wysłane" TEŻ blokuje pakowanie. Bez tego wystarczy druga otwarta karta
  // panelu: w pierwszej oznaczasz wysyłkę, w drugiej (sprzed zmiany) klikasz
  // „Spakowane" — status wraca na „packed", `sent_at`/`tracking` zostają, a
  // zamówienie ląduje z powrotem w sekcji „do wysłania". Paczka idzie DRUGI raz.
  // Cofania wysyłki panel świadomie nie oferuje, więc nic legalnego to nie ubija.
  const blocked = await guardStatusChange(id, "spakować", ["sent"]);
  if (blocked) {
    // Strona i tak jest nieaktualna — odświeżamy ją, żeby właścicielka zobaczyła
    // prawdziwy stan zamiast klikać drugi raz w to samo.
    revalidatePath(PANEL_PATH);
    return blocked;
  }

  try {
    // Wynik CAS-a świadomie ignorujemy: „nie trafiono w wiersz" znaczy tu tylko
    // tyle, że zamówienie JUŻ jest spakowane (pozostałe stany odrzucił strażnik),
    // czyli stan końcowy zgadza się z tym, o co właścicielka prosiła. Nic się
    // przy pakowaniu nie wysyła, więc nie ma zwycięzcy do wyłaniania.
    await setSampleOrderStatus(id, "packed");
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Nie udało się zapisać",
    };
  }
  revalidatePath(PANEL_PATH);
  return { ok: true, message: "Oznaczono jako spakowane" };
}

export async function markSampleSent(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "").trim();
  // Numer nadania jest opcjonalny — próbki jadą zwykłą kopertą, która często
  // żadnego numeru nie ma. Pusty string zapisujemy świadomie (czyści literówkę).
  const tracking = String(formData.get("tracking") ?? "").trim();
  if (!id) return { ok: false, error: "Brak identyfikatora zamówienia" };

  // ⚠️ „Wysłane" BLOKUJE ponowne wysłanie. Bez tego przejście sent → sent
  // przechodzi, a druga, nieodświeżona karta panelu wciąż pokazuje formularz
  // „Wysłane" z PUSTYM polem numeru nadania: kliknięcie przestawiłoby `sent_at`
  // na „teraz" i nadpisało numer nadania pustym stringiem — czyli skasowało
  // dokładnie tę informację, którą karta ma pokazywać. Przy okazji klient
  // dostałby DRUGI raz maila „próbki wysłane", tym razem bez numeru.
  // Nic legalnego to nie ubija: korekty numeru nadania panel świadomie nie
  // oferuje (osobny follow-up), a markSamplePacked ma już taką samą blokadę.
  const blocked = await guardStatusChange(id, "wysłać", ["sent"]);
  if (blocked) {
    revalidatePath(PANEL_PATH);
    return blocked;
  }

  let applied: boolean;
  try {
    applied = await setSampleOrderStatus(id, "sent", tracking);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Nie udało się zapisać",
    };
  }

  // ⚠️ PRZEGRANY WYŚCIG. Strażnik wyżej czyta stan, ale między odczytem a
  // zapisem mieści się druga karta panelu — obie potrafią go przejść. Zapis
  // warunkowy przepuścił tylko jedną z nich; ta druga trafiła w 0 wierszy,
  // więc numer nadania i `sent_at` zostały NIETKNIĘTE, a maila wysłał już
  // zwycięzca. Drugi mail byłby duplikatem (i to bez numeru nadania).
  if (!applied) {
    revalidatePath(PANEL_PATH);
    return {
      ok: false,
      error:
        "To zamówienie zostało w międzyczasie oznaczone jako wysłane — odśwież stronę i sprawdź numer nadania.",
    };
  }

  // ────────────────────────────────────────────────────────────────────────
  // TASK 7 (maile) — TU WPINA SIĘ POWIADOMIENIE „próbki wysłane".
  // Miejsce jest celowo PO udanym zapisie statusu i PRZED revalidatePath:
  // e-mail o wysyłce ma wyjść tylko wtedy, gdy zapis faktycznie przeszedł.
  // Potrzebne dane (customer_email, customer_name, pozycje) bierze się ze
  // snapshotu zamówienia — `getSampleOrderById(id)` — a nie z sesji.
  // ⚠️ Funkcja powiadamiająca NIE MOŻE rzucać: padnięty Resend nie może
  // cofnąć właścicielce oznaczenia paczki jako wysłanej.
  //
  // after(): wysyłka jest POST-response i nie może opóźnić ani zepsuć tej
  // akcji — zawieszony Resend blokowałby panel, aż platforma przerwałaby
  // żądanie, a właścicielka zobaczyłaby „błąd" dla wysyłki, która jest już
  // zapisana. Ten plik ma "use server" na poziomie modułu, więc to Server
  // Function — jedno z miejsc, w których `after` wolno użyć (Next 16, after.md).
  // Numer nadania i adres klienta funkcja bierze ze świeżego snapshotu
  // zamówienia, nie z tego formularza.
  // ────────────────────────────────────────────────────────────────────────
  after(() => notifyCustomerSampleSent(id));

  revalidatePath(PANEL_PATH);
  return { ok: true, message: "Oznaczono jako wysłane" };
}

// Bez strażnika statusu: do klienta wolno napisać także po wysyłce i anulowaniu
// (np. o zwrocie pieniędzy).
export async function writeToSampleCustomer(formData: FormData): Promise<ReplyResult> {
  await requireAdmin();
  return deliverReply({
    formData,
    table: "sample_orders",
    parent: (id) => ({ sample_order_id: id }),
    load: getSampleOrderById,
    send: sendSampleMessage,
    revalidate: () => revalidatePath(PANEL_PATH),
  });
}

export async function cancelSample(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false, error: "Brak identyfikatora zamówienia" };

  try {
    await cancelSampleOrder(id);
  } catch (err) {
    // ⚠️ KOMUNIKAT DOSŁOWNIE Z WARSTWY DANYCH. `cancelSampleOrder` potrafi rzucić
    // JUŻ PO udanym anulowaniu — z informacją „zamówienie anulowane, ale zwrot
    // darmowych próbek do puli nie zadziałał, zgłoś to". Zamiana tego na własne
    // „nie udało się anulować" wprowadziłaby właścicielkę w błąd: anulowanie się
    // udało, nie udał się zwrot gratisów, a to dwie różne rzeczy do zrobienia.
    const message = err instanceof Error && err.message ? err.message : "Nie udało się anulować";
    // Odświeżamy TAKŻE po błędzie — z tego samego powodu: status w bazie mógł
    // się już zmienić i lista musi to pokazać.
    revalidatePath(PANEL_PATH);
    return { ok: false, error: message };
  }

  revalidatePath(PANEL_PATH);
  // Świadomie bez „darmowe próbki wróciły do puli": dla zamówienia wysłanego
  // pula NIE wraca, a dla zamówienia bez gratisów nie ma czego zwracać.
  // Co się stanie, właścicielka przeczytała w oknie potwierdzenia.
  return { ok: true, message: "Zamówienie anulowane" };
}
