"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { submitOrderIssue, uploadIssuePhoto } from "@/app/konto/zamowienia/actions";
import { compressIfNeeded } from "@/app/_lib/image-compress";
import {
  ORDER_ISSUE_CATEGORIES,
  orderIssueCategoryLabel,
} from "@/app/_lib/order-issues";
import { useClientLocale } from "@/app/_lib/useClientLocale";
import { getDictionary } from "@/app/_lib/dictionaries";
import { Field, Modal, ModalSuccess, inputCls, modalTriggerCls } from "@/app/_components/ui/Modal";
import LocalizedLink from "@/app/_components/ui/LocalizedLink";

// Modal "Zgłoś problem z zamówieniem" — przycisk + formularz (kategoria, pozycja,
// opis, 1-5 zdjęć). Wzorzec jak InquiryModal. Wysyła przez submitOrderIssue.
export default function OrderIssueModal({
  orderId,
  items,
}: {
  orderId: string;
  items: { id: string; label: string }[];
}) {
  const locale = useClientLocale();
  const t = getDictionary(locale);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [result, setResult] = useState<
    { ok: true; message: string } | { ok: false; error: string } | null
  >(null);

  function close() {
    setOpen(false);
    setTimeout(() => {
      setResult(null);
      setPhotos([]);
    }, 200);
  }

  async function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (photos.length >= 5) return;
    setUploading(true);
    try {
      const toSend = await compressIfNeeded(file);
      const fd = new FormData();
      fd.set("photo", toSend, toSend.name);
      const res = await uploadIssuePhoto(fd);
      if (res.ok) setPhotos((prev) => [...prev, res.url]);
      else setResult({ ok: false, error: res.error });
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={modalTriggerCls}>
        {t.orderIssue.triggerButton}
      </button>

      <Modal
        open={open}
        onClose={close}
        ariaLabel={t.orderIssue.dialogAria}
        eyebrow={t.orderIssue.eyebrow}
        heading={t.orderIssue.heading}
        closeLabel={t.common.close}
      >
        {result?.ok ? (
          <ModalSuccess
            title={t.orderIssue.sentTitle}
            message={result.message}
            onClose={close}
            closeLabel={t.common.close}
          />
        ) : (
          <form
            action={(fd) => {
              fd.set("photos", JSON.stringify(photos));
              startTransition(async () => setResult(await submitOrderIssue(fd)));
            }}
            className="flex flex-col gap-4"
          >
            <input type="hidden" name="order_id" value={orderId} />

            <Field label={t.orderIssue.categoryLabel} required>
              <select name="category" required defaultValue="" className={inputCls}>
                <option value="" disabled>
                  —
                </option>
                {ORDER_ISSUE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {orderIssueCategoryLabel(cat, locale)}
                  </option>
                ))}
              </select>
            </Field>

            {items.length > 0 && (
              <Field label={t.orderIssue.itemLabel}>
                <select name="order_item_id" defaultValue="" className={inputCls}>
                  <option value="">{t.orderIssue.wholeOrder}</option>
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.label}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <Field label={t.orderIssue.messageLabel} required hint={t.orderIssue.messageHint}>
              <textarea
                name="message"
                required
                minLength={5}
                maxLength={2000}
                rows={4}
                placeholder={t.orderIssue.messagePlaceholder}
                className={`${inputCls} resize-y`}
              />
            </Field>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-sans uppercase tracking-widest text-[var(--muted)]">
                {t.orderIssue.photosLabel}
              </span>
              {photos.length > 0 && (
                <ul className="grid grid-cols-4 gap-2">
                  {photos.map((url, i) => (
                    <li key={url} className="relative aspect-square rounded-lg overflow-hidden border border-[var(--border)]">
                      <Image src={url} alt={`${t.orderIssue.photoAlt} ${i + 1}`} fill sizes="100px" className="object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotos((prev) => prev.filter((u) => u !== url))}
                        aria-label={t.orderIssue.removePhoto}
                        className="absolute top-1 right-1 w-6 h-6 flex items-center justify-center rounded-full bg-black/60 text-white text-xs"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {photos.length < 5 && (
                <label className="self-start px-4 py-2 text-xs font-sans uppercase tracking-widest border border-[var(--color-gold)] text-[var(--color-gold)] rounded-full hover:bg-[var(--color-gold)] hover:text-[var(--bg)] transition-colors cursor-pointer">
                  {uploading ? t.orderIssue.uploading : t.orderIssue.addPhoto}
                  <input type="file" accept="image/*" disabled={uploading} onChange={onPickPhoto} className="hidden" />
                </label>
              )}
              <span className="text-[11px] text-[var(--muted)]">{t.orderIssue.photosHint}</span>
            </div>

            {result && !result.ok && (
              <p className="text-sm text-red-600 dark:text-red-400">{result.error}</p>
            )}

            <p className="text-sm text-[var(--muted)]">
              {t.orderIssue.questionPrefix}{" "}
              <LocalizedLink
                href="/kontakt?temat=zamowienie#formularz"
                // Nowa karta: w tej zostaje wpisane zgłoszenie i dodane zdjęcia.
                target="_blank"
                rel="noopener"
                className="text-[var(--color-gold-text)] underline underline-offset-2"
              >
                {t.orderIssue.questionLink}
              </LocalizedLink>
            </p>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={pending || uploading}
                className="flex-1 py-3 bg-[var(--color-navy)] text-white font-sans font-semibold text-sm uppercase tracking-widest rounded-full hover:bg-[var(--color-gold)] transition-colors disabled:opacity-50"
              >
                {pending ? t.orderIssue.submitting : t.orderIssue.submit}
              </button>
              <button
                type="button"
                onClick={close}
                disabled={pending}
                className="px-5 py-3 border border-[var(--border)] text-[var(--fg)] font-sans text-sm uppercase tracking-widest rounded-full hover:border-[var(--color-gold)] transition-colors"
              >
                {t.orderIssue.cancel}
              </button>
            </div>

            <p className="text-xs text-[var(--muted)] leading-snug">{t.orderIssue.privacyNote}</p>
          </form>
        )}
      </Modal>
    </>
  );
}
