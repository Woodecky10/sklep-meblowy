"use client";

import { useState } from "react";
import LocalizedLink from "../ui/LocalizedLink";
import { signOut } from "@/app/_lib/auth-actions";
import LanguageSwitcher from "./LanguageSwitcher";
import type { MenuNode } from "@/app/_lib/category-tree";

export type PageLink = { id: string; href: string; label: string };

export type MobileMenuLabels = {
  menu: string;
  allInSection: string;
  adminPanel: string;
  myAccount: string;
  orders: string;
  orderUpdates: string;
  logout: string;
  login: string;
  register: string;
};

export default function MobileMenu({
  isLoggedIn = false,
  isAdmin = false,
  nodes = [],
  pageLinks = [],
  orderUpdates = 0,
  labels,
}: {
  isLoggedIn?: boolean;
  isAdmin?: boolean;
  nodes?: MenuNode[];
  pageLinks?: PageLink[];
  // Zamówienia ze zmianą statusu, której klient jeszcze nie widział.
  orderUpdates?: number;
  labels: MobileMenuLabels;
}) {
  const [open, setOpen] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>(null);

  return (
    <>
      <button
        onClick={() => setOpen(!open)}
        className="relative lg:hidden w-9 h-9 flex items-center justify-center rounded-full border border-[var(--border)] text-[var(--fg)]"
        aria-label={orderUpdates > 0 ? `${labels.menu} — ${labels.orderUpdates}: ${orderUpdates}` : labels.menu}
      >
        {/* Poniżej sm awatara konta nie ma — znacznik musi stać na hamburgerze. */}
        {orderUpdates > 0 && !open && (
          <span
            aria-hidden="true"
            className="sm:hidden absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[var(--color-gold)] text-white text-[10px] font-bold flex items-center justify-center leading-none"
          >
            {orderUpdates > 9 ? "9+" : orderUpdates}
          </span>
        )}
        {open ? (
          <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        ) : (
          <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        )}
      </button>
      {open && (
        <div className="absolute top-full left-0 right-0 bg-[var(--card-bg)] border-b border-[var(--border)] shadow-lg lg:hidden max-h-[calc(100dvh-8.5rem)] overflow-y-auto">
          <nav className="flex flex-col px-6 py-4 gap-3">
            {nodes.map((root) => {
              const isOpen = openSection === root.slug;
              return (
                <div key={root.slug}>
                  <button
                    onClick={() => setOpenSection(isOpen ? null : root.slug)}
                    className="w-full flex items-center justify-between font-sans text-sm uppercase tracking-widest text-[var(--fg)] hover:text-[var(--color-gold)] transition-colors py-1"
                  >
                    <span>{root.label}</span>
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>
                  {isOpen && (
                    <div className="flex flex-col gap-2 mt-2 pl-4 border-l border-[var(--border)]">
                      {/* Skrót do całego poddrzewa bez wybierania podkategorii. */}
                      <LocalizedLink
                        href={`/sklep?kategoria=${root.slug}`}
                        onClick={() => setOpen(false)}
                        className="text-sm text-[var(--color-gold)] hover:underline transition-colors font-medium"
                      >
                        {labels.allInSection} {root.label.toLowerCase()}
                      </LocalizedLink>
                      {root.children.map((child) => (
                        <div key={child.slug} className="flex flex-col gap-2">
                          <LocalizedLink
                            href={`/sklep?kategoria=${child.slug}`}
                            onClick={() => setOpen(false)}
                            className={
                              child.children.length > 0
                                ? "text-xs font-sans uppercase tracking-widest text-[var(--color-gold-text)]"
                                : "text-sm text-[var(--muted)] hover:text-[var(--color-gold)] transition-colors"
                            }
                          >
                            {child.label}
                          </LocalizedLink>
                          {/* Trzeci poziom — wcięty, żeby było widać, czyj jest. */}
                          {child.children.length > 0 && (
                            <div className="flex flex-col gap-2 pl-4 border-l border-[var(--border)]">
                              {child.children.map((grand) => (
                                <LocalizedLink
                                  key={grand.slug}
                                  href={`/sklep?kategoria=${grand.slug}`}
                                  onClick={() => setOpen(false)}
                                  className="text-sm text-[var(--muted)] hover:text-[var(--color-gold)] transition-colors"
                                >
                                  {grand.label}
                                </LocalizedLink>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {pageLinks.length > 0 && (
              <div className="flex flex-col gap-1 pt-3 border-t border-[var(--border)]">
                {pageLinks.map((item) => (
                  <LocalizedLink
                    key={item.id}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="py-2 font-sans text-sm uppercase tracking-widest text-[var(--fg)] hover:text-[var(--color-gold)] transition-colors"
                  >
                    {item.label}
                  </LocalizedLink>
                ))}
              </div>
            )}
            <div className="border-t border-[var(--border)] pt-4 mt-2 flex flex-col gap-4">
              {isLoggedIn ? (
                <>
                  {isAdmin && (
                    <LocalizedLink
                      href="/admin"
                      onClick={() => setOpen(false)}
                      className="font-sans text-sm uppercase tracking-widest text-[var(--color-gold)] font-semibold flex items-center gap-2"
                    >
                      <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <rect x="3" y="3" width="7" height="7" rx="1" />
                        <rect x="14" y="3" width="7" height="7" rx="1" />
                        <rect x="3" y="14" width="7" height="7" rx="1" />
                        <rect x="14" y="14" width="7" height="7" rx="1" />
                      </svg>
                      {labels.adminPanel}
                    </LocalizedLink>
                  )}
                  <LocalizedLink
                    href="/konto"
                    onClick={() => setOpen(false)}
                    className="font-sans text-sm uppercase tracking-widest text-[var(--fg)] hover:text-[var(--color-gold)] transition-colors"
                  >
                    {labels.myAccount}
                  </LocalizedLink>
                  <LocalizedLink
                    href="/konto/zamowienia"
                    onClick={() => setOpen(false)}
                    className="font-sans text-sm uppercase tracking-widest text-[var(--fg)] hover:text-[var(--color-gold)] transition-colors flex items-center gap-2"
                  >
                    {labels.orders}
                    {orderUpdates > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--color-gold)] text-white text-[11px] font-bold leading-none tracking-normal">
                        <span className="sr-only">{labels.orderUpdates}: </span>
                        {orderUpdates}
                      </span>
                    )}
                  </LocalizedLink>
                  <form action={signOut}>
                    <button
                      type="submit"
                      className="font-sans text-sm uppercase tracking-widest text-red-600 hover:text-red-700 transition-colors text-left"
                    >
                      {labels.logout}
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <LocalizedLink
                    href="/logowanie"
                    onClick={() => setOpen(false)}
                    className="font-sans text-sm uppercase tracking-widest text-[var(--fg)] hover:text-[var(--color-gold)] transition-colors"
                  >
                    {labels.login}
                  </LocalizedLink>
                  <LocalizedLink
                    href="/rejestracja"
                    onClick={() => setOpen(false)}
                    className="font-sans text-sm uppercase tracking-widest text-[var(--color-gold)] font-semibold transition-colors"
                  >
                    {labels.register}
                  </LocalizedLink>
                </>
              )}
              <div className="border-t border-[var(--border)] pt-4 mt-2">
                <LanguageSwitcher />
              </div>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
