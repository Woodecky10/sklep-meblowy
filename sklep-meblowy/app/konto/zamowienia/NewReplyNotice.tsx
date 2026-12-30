"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { markRepliesSeen } from "./actions";

// Komunikat „masz nową odpowiedź" na karcie zamówienia. Mechanika jak w
// StatusChangeNotice (tam uzasadnienie): stoi na stronie ZAWSZE, „obejrzane"
// zapisuje efekt w przeglądarce, a po odświeżeniu trasy zostaje do końca wizyty.
// Pokazuje się także wtedy, gdy odpowiedź przyszła już przy otwartej stronie.
export default function NewReplyNotice({
  orderId,
  replyIds,
  title,
  linkLabel,
}: {
  orderId: string;
  replyIds: string[];
  title: string;
  linkLabel: string;
}) {
  const [show, setShow] = useState(replyIds.length > 0);
  if (!show && replyIds.length > 0) setShow(true);
  const router = useRouter();
  // Napis, nie tablica: każdy render z serwera daje nową tablicę, a efekt ma
  // ruszyć tylko dla innego zestawu odpowiedzi.
  const unseen = replyIds.join(",");

  useEffect(() => {
    if (!unseen) return;
    let active = true;
    markRepliesSeen(orderId, unseen.split(",")).then((saved) => {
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
        <a
          href="#zgloszenia"
          className="inline-block text-sm text-[var(--muted)] underline mt-0.5 hover:text-[var(--color-gold)] transition-colors"
        >
          {linkLabel}
        </a>
      </div>
    </div>
  );
}
