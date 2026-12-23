import { useEffect } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import "./v2.css";
import { STATIC_BUILD } from "../lib/api";

const PAIRS = { big_large: "big / large", small_little: "small / little", cell_phone: "cell phone" };
export const pretty = (label) => {
  const l = String(label || "");
  return PAIRS[l] || l.replace(/_or_/g, " / ").replace(/_/g, " ");
};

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
  const { pathname } = useLocation();
  // Silent Voice is dark only: the glowing hands and copper/cyan need the night.
  useEffect(() => {
    document.documentElement.style.colorScheme = "dark";
    document.body.style.background = "#0b0b0d";
  }, []);

  // Sections below the first screen rise into place as they scroll in.
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }), { rootMargin: "0px 0px -10% 0px" });
    const id = requestAnimationFrame(() => {
      document.querySelectorAll(".sv-page section:not(.sv-h3), .sv-page .sv-grid, .sv-page .sv-flow > *, .sv-page .sv-stats > *")
        .forEach((el, i) => {
          if (el.getBoundingClientRect().top < innerHeight * 0.9) return;
          el.classList.add("sv-reveal"); el.style.transitionDelay = `${(i % 4) * 70}ms`; io.observe(el);
        });
    });
    return () => { cancelAnimationFrame(id); io.disconnect(); };
  }, [pathname]);

  return (
    <div className="sv" data-theme="dark">
      <a href="#main" className="sv-btn sv-btn-primary" style={{ position: "absolute", left: -9999 }} onFocus={(e) => { e.target.style.left = "12px"; e.target.style.top = "12px"; }} onBlur={(e) => { e.target.style.left = "-9999px"; }}>Skip to content</a>
      <header className="sv-head">
        <div className="sv-wrap">
          <Link to="/" className="sv-mark" aria-label="Silent Voice home"><Mark /><span>Silent Voice</span></Link>
          <nav className="sv-nav" aria-label="Main">
            <NavLink to="/translate">Translate</NavLink>
            <NavLink to="/learn">Learn</NavLink>
            <NavLink to="/about">About</NavLink>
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
