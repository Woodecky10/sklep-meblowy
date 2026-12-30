import type { AccountIssue } from "@/app/_lib/customer-replies";
import { orderIssueCategoryLabel, type OrderIssueStatus } from "@/app/_lib/order-issues";

// Zgłoszenia klienta i odpowiedzi sklepu na karcie zamówienia. Sama
// prezentacja — dane (po sprawdzeniu właściciela) dostarcza strona.

const COPY = {
  pl: {
    heading: "Twoje zgłoszenia",
    reply: "Odpowiedź Mollien",
    repliedByMail: "Odpowiedź wysłaliśmy mailem.",
    dateLocale: "pl-PL",
  },
  de: {
    heading: "Ihre Meldungen",
    reply: "Antwort von Mollien",
    repliedByMail: "Wir haben Ihnen per E-Mail geantwortet.",
    dateLocale: "de-DE",
  },
};

const STATUS_LABELS: Record<OrderIssueStatus, { pl: string; de: string }> = {
  new: { pl: "Wysłane", de: "Gesendet" },
  read: { pl: "Przeczytane", de: "Gelesen" },
  replied: { pl: "Odpowiedziane", de: "Beantwortet" },
  closed: { pl: "Zakończone", de: "Abgeschlossen" },
};

export default function OrderIssueHistory({
  issues,
  locale,
}: {
  issues: AccountIssue[];
  locale: "pl" | "de";
}) {
  if (issues.length === 0) return null;
  const c = COPY[locale];
  // Strefa jawnie: serwer liczy w UTC.
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(c.dateLocale, {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Europe/Warsaw",
    });

  return (
    // scroll-mt: przyklejony nagłówek zasłaniałby tytuł po skoku z #zgloszenia.
    <section
      id="zgloszenia"
      className="scroll-mt-40 bg-[var(--card-bg)] border border-[var(--border)] rounded-2xl p-8"
    >
      <h3 className="font-display text-lg font-bold text-[var(--fg)] mb-5">{c.heading}</h3>
      <ul className="flex flex-col gap-6">
        {issues.map((issue) => (
          <li
            key={issue.id}
            className="flex flex-col gap-2 border-t border-[var(--border)] pt-6 first:border-t-0 first:pt-0"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="font-semibold text-sm text-[var(--fg)]">
                {orderIssueCategoryLabel(issue.category, locale)}
                <span className="font-normal text-[var(--muted)]"> · {date(issue.created_at)}</span>
              </p>
              <span className="text-xs font-sans uppercase tracking-widest text-[var(--color-gold-text)]">
                {STATUS_LABELS[issue.status]?.[locale] ?? issue.status}
              </span>
            </div>
            <p className="text-sm text-[var(--fg)] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
              {issue.message}
            </p>
            {issue.replies.map((reply) => (
              <div
                key={reply.id}
                className="bg-[var(--bg)] border border-[var(--border)] rounded-lg px-4 py-3"
              >
                <p className="font-sans uppercase tracking-widest text-[10px] text-[var(--color-gold-text)] mb-1">
                  {c.reply} · {date(reply.created_at)}
                </p>
                <p className="text-sm text-[var(--fg)] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {reply.body}
                </p>
              </div>
            ))}
            {/* Starsze sprawy: odpowiedź poszła, zanim zaczęliśmy ją zapisywać. */}
            {issue.status === "replied" && issue.replies.length === 0 && (
              <p className="text-sm text-[var(--muted)]">{c.repliedByMail}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
