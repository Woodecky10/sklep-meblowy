"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { markOrderStatusSeen } from "./actions";

// Komunikat „status zamówienia się zmienił" na karcie zamówienia klienta.
//
// Oznaczenie jako obejrzane idzie z PRZEGLĄDARKI (efekt po zamontowaniu), a nie
// z renderu strony na serwerze: lista zamówień prefetchuje karty przez <Link>,
// więc zapis w renderze gasiłby powiadomienia, których klient nie otworzył.
//
// Komponent stoi na stronie ZAWSZE (także gdy nie ma nic do pokazania) i trzyma
// widoczność we własnym stanie: po zapisie odświeżamy trasę, żeby zgasł znacznik
// w nagłówku, a wtedy `unseen` z serwera wraca już jako false — komunikat ma
// mimo to zostać do końca tej wizyty.
export default function StatusChangeNotice({
  orderId,
  unseen,
  title,
  body,
}: {
  orderId: string;
  unseen: boolean;
  title: string;
  body: string;
}) {
  const [show] = useState(unseen);
  const router = useRouter();

  useEffect(() => {
    if (!unseen) return;
    let active = true;
    markOrderStatusSeen(orderId).then((saved) => {
      if (saved && active) router.refresh();
    });
    return () => {
      active = false;
    };
  }, [orderId, unseen, router]);

  if (!show) return null;
  return (
    <div
      role="status"
      className="flex items-start gap-3 bg-[var(--card-bg)] border border-[var(--color-gold)] rounded-2xl px-5 py-4"
    >
      <span
        aria-hidden="true"
        className="mt-1.5 w-2.5 h-2.5 shrink-0 rounded-full bg-[var(--color-gold)]"
      />
      <div>
        <p className="font-sans text-sm font-semibold text-[var(--fg)]">{title}</p>
        <p className="text-sm text-[var(--muted)] mt-0.5">{body}</p>
      </div>
    </div>
  );
}
