"use client";

/**
 * Minimal i18n stub for this open-source snapshot.
 * The live product has a full locale catalog; here `tt` returns the source string
 * (often an English or Chinese UI key) so the workspace still renders for inspection.
 */
import React, { createContext, useContext, useMemo } from "react";

type I18nContextValue = {
  locale: string;
  t: (key: string) => string;
  tt: (key: string) => string;
  setMenuLocale?: (locale: string) => void;
};

const Ctx = createContext<I18nContextValue | null>(null);

export function I18nProvider(props: {
  children: React.ReactNode;
  initialLocale?: string;
}) {
  const value = useMemo<I18nContextValue>(
    () => ({
      locale: props.initialLocale ?? "en",
      t: (key: string) => key,
      tt: (key: string) => key,
    }),
    [props.initialLocale],
  );
  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
}

export function useI18n(): I18nContextValue {
  const v = useContext(Ctx);
  if (!v) {
    return {
      locale: "en",
      t: (key: string) => key,
      tt: (key: string) => key,
    };
  }
  return v;
}
