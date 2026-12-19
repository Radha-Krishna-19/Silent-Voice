import { useEffect } from "react";
import { BrowserRouter, HashRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";

// REACT_APP_ROUTER=hash for hosts that cannot serve deep links (previews).
const Router = process.env.REACT_APP_ROUTER === "hash" ? HashRouter : BrowserRouter;
import Shell from "./Shell";
import Home from "./Home";
import Translate from "./Translate";
import Learn from "./Learn";
import About from "./About";
import { motionModeIsExplicit, setMotionMode } from "../components/motion/preference";
import GrainOverlay from "../components/GrainOverlay";

// The signs are the content here, so they animate unless the visitor's device asks for less motion.
try { if (!motionModeIsExplicit()) setMotionMode("auto"); } catch { /* storage blocked */ }

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

const TITLES = { "/": "Silent Voice — Indian Sign Language ↔ English", "/translate": "Translate · Silent Voice", "/learn": "Learn · Silent Voice", "/about": "About · Silent Voice" };
function Title() {
  const { pathname } = useLocation();
  useEffect(() => { document.title = TITLES[pathname] || (pathname.startsWith("/learn/") ? `${decodeURIComponent(pathname.slice(7)).replace(/_/g, " ")} · Learn · Silent Voice` : TITLES["/"]); }, [pathname]);
  return null;
}

export default function AppV2() {
  return (
    <Router basename={process.env.REACT_APP_ROUTER === "hash" ? undefined : process.env.PUBLIC_URL}>
      <ScrollTop /><Title /><GrainOverlay />
      <Shell>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/translate" element={<Translate />} />
          <Route path="/learn" element={<Learn />} />
          <Route path="/learn/:word" element={<Learn />} />
          <Route path="/about" element={<About />} />
          {/* old links */}
          <Route path="/home" element={<Navigate to="/" replace />} />
          <Route path="/live" element={<Navigate to="/translate" replace />} />
          <Route path="/reverse" element={<Navigate to="/translate?to=sign" replace />} />
          <Route path="/practice" element={<Navigate to="/learn" replace />} />
          <Route path="/research" element={<Navigate to="/about" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </Router>
  );
}
