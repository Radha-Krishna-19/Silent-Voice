import { useEffect, useState } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import "./v2.css";
import { STATIC_BUILD } from "../lib/api";

const PAIRS = { big_large: "big / large", small_little: "small / little", cell_phone: "cell phone" };
export const pretty = (label) => {
  const l = String(label || "");
  return PAIRS[l] || l.replace(/_or_/g, " / ").replace(/_/g, " ");
};
const THEME_KEY = "silentvoice.theme";

function initialTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t === "light" || t === "dark") return t;
  } catch { /* storage blocked */ }
  return "dark";          // the night look is the identity: signs drawn in light
}

export function Mark() {
  // two open hands meeting: the product in one glyph
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="var(--ink)" />
      <path d="M10 21c0-4 1.5-8 3.5-10m-1 10c.5-4 2-7 4-9m-1 9c1-3 3-6 5-7" stroke="var(--paper)" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export default function Shell({ children }) {
  const [theme, setTheme] = useState(initialTheme);
  const { pathname } = useLocation();
  useEffect(() => {
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
    document.documentElement.style.colorScheme = theme;
    document.body.style.background = theme === "dark" ? "#07080d" : "#fbfaf7";
  }, [theme]);

  return (
    <div className="sv" data-theme={theme}>
      <a href="#main" className="sv-btn sv-btn-primary" style={{ position: "absolute", left: -9999 }} onFocus={(e) => { e.target.style.left = "12px"; e.target.style.top = "12px"; }} onBlur={(e) => { e.target.style.left = "-9999px"; }}>Skip to content</a>
      <header className="sv-head">
        <div className="sv-wrap">
          <Link to="/" className="sv-mark" aria-label="Silent Voice home"><Mark /><span>Silent Voice</span></Link>
          <nav className="sv-nav" aria-label="Main">
            <NavLink to="/translate">Translate</NavLink>
            <NavLink to="/learn">Learn</NavLink>
            <NavLink to="/about">About</NavLink>
            <button type="button" className="sv-icon-btn" style={{ marginLeft: 6 }}
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
              {theme === "dark"
                ? <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor" /><g stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></g></svg>
                : <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="currentColor" /></svg>}
            </button>
          </nav>
        </div>
      </header>
      <main id="main" key={pathname} className="sv-page">{children}</main>
      <footer className="sv-foot">
        <div className="sv-wrap">
          <span>Silent Voice · Indian Sign Language ↔ English</span>
          <span>{STATIC_BUILD ? "Recognition runs in your browser. Your camera video is never uploaded." : "Running on your own computer."}</span>
        </div>
      </footer>
    </div>
  );
}
