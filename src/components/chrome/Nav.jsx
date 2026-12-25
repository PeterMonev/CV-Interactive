import { useEffect, useRef } from "react";
import { Terminal, Menu, X } from "lucide-react";
import { NAV_LINKS } from "../../data/nav.js";
import { useLang, LANGS } from "../../i18n/index.jsx";

export function Nav({
  navLinksRef,
  linkRefs,
  active,
  scrollTo,
  indicator,
  menuOpen,
  setMenuOpen,
}) {
  const { t, lang, setLang } = useLang();
  const toggle = useRef(null);
  const here = NAV_LINKS.findIndex((link) => link.id === active);

  // The menu lies over the page, and the page steps aside for it. Escape puts it
  // away, and so does going on without it: scrolling, or tabbing past its end.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const y = window.scrollY;
    const wide = window.matchMedia("(min-width: 1271px)");
    const close = () => setMenuOpen(false);
    const onScroll = () => Math.abs(window.scrollY - y) > 24 && close();
    const onFocus = (e) => !e.target.closest(".nav, .menu") && close();
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      close();
      toggle.current.focus();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    wide.addEventListener("change", close);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
      wide.removeEventListener("change", close);
    };
  }, [menuOpen, setMenuOpen]);

  // Two segments rather than a single toggle: a recruiter should see that a
  // Bulgarian version exists without having to click to find out.
  const langSwitch = (
    <div className="lang-switch" role="group" aria-label={t("nav.language")}>
      {LANGS.map((l) => (
        <button
          key={l.code}
          className={`lang-btn ${lang === l.code ? "lang-btn-active" : ""}`}
          onClick={() => setLang(l.code)}
          aria-pressed={lang === l.code}
          lang={l.code}
          title={l.name}
        >
          {l.label}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <header className="nav">
        <button className="nav-brand" onClick={() => scrollTo("home")}>
          <Terminal size={16} />
          <span>peter monev</span>
        </button>

        <div className="nav-right">
          <nav className="nav-links" ref={navLinksRef}>
            <span
              className="nav-indicator"
              style={{
                transform: `translateX(${indicator.left}px)`,
                width: indicator.width,
                opacity: indicator.opacity,
              }}
            />
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                ref={(el) => (linkRefs.current[link.id] = el)}
                className={`nav-link ${active === link.id ? "nav-link-active" : ""}`}
                onClick={() => scrollTo(link.id)}
              >
                {t(`nav.${link.id}`)}
              </button>
            ))}
          </nav>

          {langSwitch}

          <button
            ref={toggle}
            className="nav-toggle"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={t(menuOpen ? "nav.close" : "nav.open")}
            aria-expanded={menuOpen}
            aria-controls="menu"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      <nav id="menu" className="menu">
        {NAV_LINKS.map((link, i) => (
          <button
            key={link.id}
            className={`menu-stop ${i < here ? "is-past" : ""}`}
            style={{ "--i": i }}
            aria-current={i === here ? "location" : undefined}
            onClick={() => scrollTo(link.id)}
          >
            <span className="menu-no" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            {t(`nav.${link.id}`)}
          </button>
        ))}
      </nav>
    </>
  );
}
