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
            className="nav-toggle"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Toggle menu"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="nav-mobile">
          {NAV_LINKS.map((link) => (
            <button key={link.id} onClick={() => scrollTo(link.id)}>
              {t(`nav.${link.id}`)}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
