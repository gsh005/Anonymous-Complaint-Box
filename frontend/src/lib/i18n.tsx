// Language switcher (en / kn / hi) using self-hosted /static/i18n/*.json (spec 8.2).
// The choice is kept in memory only (spec 8.5: nothing in localStorage).
import * as React from "react"

export const LANGS = [
  { code: "en", label: "English" },
  { code: "kn", label: "ಕನ್ನಡ" },
  { code: "hi", label: "हिन्दी" },
] as const
export type Lang = (typeof LANGS)[number]["code"]

type Dict = Record<string, string>
const cache: Partial<Record<Lang, Dict>> = {}
const Ctx = React.createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (k: string, v?: Record<string, string | number>) => string }>(
  { lang: "en", setLang: () => {}, t: (k) => k })

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = React.useState<Lang>("en")
  const [dicts, setDicts] = React.useState<Partial<Record<Lang, Dict>>>({})
  React.useEffect(() => {
    for (const l of ["en", lang] as Lang[]) {
      if (cache[l]) continue
      fetch(`/static/i18n/${l}.json`).then(r => r.json()).then(d => { cache[l] = d; setDicts({ ...cache }) }).catch(() => {})
    }
    document.documentElement.lang = lang
  }, [lang])
  const t = React.useCallback((k: string, v?: Record<string, string | number>) => {
    let s = dicts[lang]?.[k] ?? dicts.en?.[k] ?? k
    if (v) for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, String(b))
    return s
  }, [dicts, lang])
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>
}

export const useI18n = () => React.useContext(Ctx)
