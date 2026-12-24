import { useEffect } from "react";
import { SourceNotice } from "@/components/evosim/chrome/SourceNotice";
import { resolveDark } from "@/lib/evosim/i18n";
import { useEvosim } from "@/lib/evosim/store";

export function Appearance() {
  const themeMode = useEvosim((state) => state.themeMode);
  const locale = useEvosim((state) => state.locale);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      root.classList.toggle("dark", resolveDark(themeMode, media.matches));
      root.lang = locale === "zh" ? "zh-CN" : "en";
    };
    apply();
    if (themeMode !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [locale, themeMode]);

  return (
    <section aria-label="appearance" className="order-last shrink-0">
      <SourceNotice />
    </section>
  );
}
