import Link from "next/link";
import { getPendingTranslationCount } from "@/app/_lib/translations";
import { getNewInquiriesCount } from "@/app/_lib/inquiries";
import { getOpenOrdersCount } from "@/app/_lib/orders";
import { pluralForm } from "@/app/_lib/plural";

const CARDS = [
  { href: "/admin/zamowienia", title: "Zamówienia", cta: "Zarządzaj zamówieniami" },
  { href: "/admin/produkty", title: "Produkty", cta: "Edytuj produkty" },
  { href: "/admin/strona-glowna", title: "Strona główna", cta: "Ułóż sekcje i nagłówki" },
  { href: "/admin/wyglad", title: "Wygląd (motyw i fonty)", cta: "Zmień wygląd sklepu" },
  { href: "/admin/polecane", title: "Polecane produkty", cta: "Edytuj polecane" },
  { href: "/admin/slider", title: "Slider na stronie głównej", cta: "Edytuj slider" },
  { href: "/admin/kafelki", title: "Kafelki „Znajdź swój styl”", cta: "Edytuj kafelki" },
  { href: "/admin/kategorie", title: "Kategorie", cta: "Zarządzaj" },
  { href: "/admin/kolekcje", title: "Kolekcje produktów", cta: "Zarządzaj kolekcjami" },
  { href: "/admin/kody-rabatowe", title: "Kody rabatowe", cta: "Zarządzaj kodami" },
  { href: "/admin/zapytania", title: "Zapytania klientów", cta: "Otwórz skrzynkę" },
  { href: "/admin/ustawienia", title: "Ustawienia (kurs EUR)", cta: "Edytuj ustawienia" },
];

export default async function AdminDashboardPage() {
  const [pendingTranslations, newOrders, newInquiries] = await Promise.all([
    getPendingTranslationCount(),
    getOpenOrdersCount(),
    getNewInquiriesCount(),
  ]);
  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="font-sans text-xs uppercase tracking-[0.3em] text-[var(--color-gold-text)] mb-2">
          Mollien
        </p>
        <h1 className="font-display text-4xl font-bold text-[var(--fg)]">
          Pulpit
        </h1>
      </div>

      {/* Zamówienia w toku nad tłumaczeniami — pilniejsze. Zamówienie znika
          z licznika, gdy dostanie status „Dostarczone” albo „Anulowane”. */}
      {newOrders > 0 && (
        <div className="bg-[var(--card-bg)] border border-[var(--color-gold)] rounded-2xl p-5">
          <p className="text-sm text-[var(--fg)]">
            W realizacji:{" "}
            <strong className="text-[var(--color-gold-text)]">
              {newOrders}{" "}
              {pluralForm(newOrders, {
                one: "zamówienie",
                few: "zamówienia",
                many: "zamówień",
              })}
            </strong>{" "}
            —{" "}
            <Link href="/admin/zamowienia" className="text-[var(--color-gold)] underline">
              przejdź do zamówień
            </Link>
          </p>
        </div>
      )}

      {newInquiries > 0 && (
        <div className="bg-[var(--card-bg)] border border-[var(--color-gold)] rounded-2xl p-5">
          <p className="text-sm text-[var(--fg)]">
            Nowe od klientów:{" "}
            <strong className="text-[var(--color-gold-text)]">
              {newInquiries}{" "}
              {pluralForm(newInquiries, {
                one: "pytanie",
                few: "pytania",
                many: "pytań",
              })}
            </strong>{" "}
            —{" "}
            <Link href="/admin/zapytania" className="text-[var(--color-gold)] underline">
              przejdź do zapytań
            </Link>
          </p>
        </div>
      )}

      {pendingTranslations > 0 && (
        <div className="bg-[var(--card-bg)] border border-[var(--border)] rounded-2xl p-5">
          <p className="text-sm text-[var(--fg)]">
            Czeka na tłumaczenie DE:{" "}
            <strong className="text-amber-700 dark:text-amber-300">
              {pendingTranslations}{" "}
              {pendingTranslations === 1 ? "produkt" : "produktów"}
            </strong>{" "}
            —{" "}
            <Link href="/admin/produkty" className="text-[var(--color-gold)] underline">
              przejdź do produktów
            </Link>
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {CARDS.map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="group flex flex-col gap-4 p-6 bg-[var(--card-bg)] border border-[var(--border)] rounded-2xl hover:border-[var(--color-gold)] transition-colors"
          >
            <h2 className="font-display text-lg font-semibold text-[var(--fg)] group-hover:text-[var(--color-gold)] transition-colors">
              {card.title}
            </h2>
            <span className="text-xs font-sans uppercase tracking-widest text-[var(--color-gold)] flex items-center gap-2 mt-auto">
              {card.cta}
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
