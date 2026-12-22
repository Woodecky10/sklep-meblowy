"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type FormEvent,
} from "react";
import { submitContact, type SubmitContactResult } from "./actions";
import { Field, inputCls } from "@/app/_components/ui/Modal";
import LocalizedLink from "@/app/_components/ui/LocalizedLink";
import { useClientLocale } from "@/app/_lib/useClientLocale";
import { getDictionary } from "@/app/_lib/dictionaries";
import {
  CONTACT_EMAIL_MAX,
  CONTACT_MESSAGE_MAX,
  CONTACT_MESSAGE_MIN,
  CONTACT_NAME_MAX,
  CONTACT_ORDER_NUMBER_MAX,
  CONTACT_PHONE_MAX,
  CONTACT_TOPICS,
  contactTopicLabel,
  type ContactTopic,
} from "@/app/_lib/contact-form";

const noopSubscribe = () => () => {};

// Strona stoi w layoucie .legal-prose, którego style (p, a) wygrywają z klasami
// Tailwinda — stąd <div>/<span> zamiast <p> dla tekstów z własnym kolorem.
export default function ContactForm({
  initialTopic,
  initialOrderNumber,
}: {
  initialTopic: ContactTopic | null;
  initialOrderNumber: string;
}) {
  const locale = useClientLocale();
  const t = getDictionary(locale).contactForm;
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<SubmitContactResult | null>(null);
  const [topic, setTopic] = useState<string>(initialTopic ?? "");
  // Link „Reklamacja” na tej samej stronie zmienia tylko adres — komponent
  // zostaje, więc temat przestawiamy tu, nie ruszając wpisanego tekstu.
  const [seenTopic, setSeenTopic] = useState(initialTopic);
  if (initialTopic !== seenTopic) {
    setSeenTopic(initialTopic);
    if (initialTopic) setTopic(initialTopic);
  }
  const complaint = topic === "reklamacja";
  // false na serwerze i przed hydracją: bez JS-a onSubmit nie istnieje, więc
  // przycisk (a z nim Enter) jest wyłączony. Wzorzec jak w ThemeToggle.
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  // Potwierdzenie zastępuje długi formularz — bez tego na telefonie klient
  // zostaje w okolicy stopki i nie widzi, że się udało.
  const successRef = useRef<HTMLDivElement>(null);
  const sent = result?.ok === true;
  useEffect(() => {
    if (!sent) return;
    successRef.current?.focus({ preventScroll: true });
    successRef.current?.scrollIntoView({ block: "center" });
  }, [sent]);

  // onSubmit, nie action={}: React 19 czyści pola po każdym zakończeniu akcji,
  // także po błędzie, a klient nie może stracić tego, co napisał.
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const formData = new FormData(e.currentTarget);
    setResult(null);
    startTransition(async () => {
      try {
        setResult(await submitContact(formData));
      } catch {
        setResult({ ok: false, error: t.sendFailed });
      }
    });
  }

  if (result?.ok) {
    return (
      <div
        ref={successRef}
        tabIndex={-1}
        role="status"
        className="p-5 text-sm text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-900 rounded-xl"
      >
        {result.message}
      </div>
    );
  }

  return (
    <form
      // post: gdyby przeglądarka jednak wysłała formularz sama, dane klienta
      // nie mogą wylądować w adresie.
      method="post"
      onSubmit={onSubmit}
      className="flex flex-col gap-4 p-6 mb-4 bg-[var(--card-bg)] border border-[var(--border)] rounded-2xl"
    >
      <Field label={t.topicLabel} required>
        <select
          name="topic"
          required
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          className={inputCls}
        >
          <option value="" disabled>
            —
          </option>
          {CONTACT_TOPICS.map((value) => (
            <option key={value} value={value}>
              {contactTopicLabel(value, locale)}
            </option>
          ))}
        </select>
      </Field>

      {complaint && (
        <div
          data-testid="complaint-hint"
          className="text-sm text-[var(--muted)] leading-relaxed border-l-2 border-[var(--color-gold)] pl-3"
        >
          {t.complaintHintBefore}
          <LocalizedLink href="/konto/zamowienia">{t.complaintHintLink}</LocalizedLink>
          {t.complaintHintAfter}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={t.nameLabel}>
          <input
            name="customer_name"
            autoComplete="name"
            maxLength={CONTACT_NAME_MAX}
            className={inputCls}
          />
        </Field>

        <Field label={t.emailLabel} required>
          <input
            type="email"
            name="customer_email"
            autoComplete="email"
            required
            maxLength={CONTACT_EMAIL_MAX}
            className={inputCls}
          />
        </Field>

        <Field label={t.phoneLabel}>
          <input
            type="tel"
            name="customer_phone"
            autoComplete="tel"
            maxLength={CONTACT_PHONE_MAX}
            className={inputCls}
          />
        </Field>

        <Field label={t.orderNumberLabel} required={complaint}>
          <input
            name="order_number"
            inputMode="numeric"
            required={complaint}
            defaultValue={initialOrderNumber}
            maxLength={CONTACT_ORDER_NUMBER_MAX}
            className={inputCls}
          />
        </Field>
      </div>

      <Field label={t.messageLabel} required>
        <textarea
          name="message"
          required
          minLength={CONTACT_MESSAGE_MIN}
          maxLength={CONTACT_MESSAGE_MAX}
          rows={6}
          className={`${inputCls} resize-y`}
        />
      </Field>

      {/* Pole-pułapka na automaty — poza ekranem, poza tabulacją i czytnikiem. */}
      <div aria-hidden="true" className="absolute -left-[9999px] top-auto w-px h-px overflow-hidden">
        <input name="strona_www" tabIndex={-1} autoComplete="off" />
      </div>

      {result && !result.ok && (
        <div role="alert" className="text-sm text-red-600 dark:text-red-400">
          {result.error}
        </div>
      )}

      <button
        type="submit"
        disabled={!hydrated || pending}
        // Przygaszenie tylko przy wysyłaniu — przed hydracją przycisk wygląda
        // normalnie, żeby nie mrugał przy wczytaniu strony.
        className={`${pending ? "opacity-50 " : ""}py-3 bg-[var(--color-navy)] text-white font-sans font-semibold text-sm uppercase tracking-widest rounded-full hover:bg-[var(--color-gold)] dark:bg-[var(--color-gold)] dark:text-[var(--color-navy)] dark:hover:bg-[var(--color-gold-light)] transition-colors`}
      >
        {pending ? t.submitting : t.submit}
      </button>

      <div className="text-xs text-[var(--muted)] leading-snug">{t.privacyNote}</div>
    </form>
  );
}
