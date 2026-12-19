import "./App.css";
import { BrowserRouter, Routes, Route, useLocation, Navigate } from "react-router-dom";
import { ScrollProgress } from "./components/motion";
import { Toaster } from "./components/ui/sonner";
import CommandPalette from "./components/CommandPalette";
import MotionNotice from "./components/MotionNotice";
import Gate from "./pages/Gate";
import Landing from "./pages/Landing";
import Live from "./pages/Live";
import Reverse from "./pages/Reverse";
import Practice from "./pages/Practice";
import Contribute from "./pages/Contribute";
import Transcripts from "./pages/Transcripts";
import Settings from "./pages/Settings";
import About from "./pages/About";
import Research from "./pages/Research";
import Team from "./pages/Team";
import Rubric from "./pages/Rubric";
import { needsGate } from "./lib/auth";
import { useEffect } from "react";
import { useReducedMotionPref } from "./components/motion/preference";
import AppV2 from "./v2/AppV2";

/**
 * Everything past the gate requires a decision — signed in, or explicitly a
 * guest. Landing on /live with a bookmark before either sends you to the gate
 * and then back, rather than showing a half-working page.
 */
function Gated({ children }) {
  const location = useLocation();
  if (needsGate()) return <Navigate to="/" replace state={{ from: location.pathname }} />;
  return children;
}

function AnimatedRoutes() {
  const location = useLocation();
  const g = (el) => <Gated>{el}</Gated>;

  // No AnimatePresence here. With mode="wait" the next page only mounted once
  // the previous page's exit animation reported completion, and after Live /
  // Practice / Reverse (camera, canvas, nested presence) it sometimes never did:
  // the URL changed but the screen stayed blank. Pages still animate IN via
  // PageTransition; keying on the path remounts them so that runs every time.
  return (
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<Gate />} />
        <Route path="/home" element={g(<Landing />)} />
        <Route path="/live" element={g(<Live />)} />
        <Route path="/reverse" element={g(<Reverse />)} />
        <Route path="/practice" element={g(<Practice />)} />
        <Route path="/contribute" element={g(<Contribute />)} />
        <Route path="/transcripts" element={g(<Transcripts />)} />
        <Route path="/settings" element={g(<Settings />)} />
        <Route path="/about" element={g(<About />)} />
        <Route path="/research" element={g(<Research />)} />
        <Route path="/team" element={<Team />} />
        <Route path="/rubric" element={g(<Rubric />)} />
        {/* Old bookmark from before the gate existed. */}
        <Route path="/auth" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>
  );
}

function AppClassic() {
  // Mirror the motion setting onto <html> so the CSS in index.css follows the
  // same decision as the framer-motion components.
  const reduced = useReducedMotionPref();
  useEffect(() => {
    if (reduced) document.documentElement.dataset.motion = "reduced";
    else delete document.documentElement.dataset.motion;
  }, [reduced]);

  return (
    <div className="App">
      <ScrollProgress />
      <MotionNotice />
      <BrowserRouter basename={process.env.PUBLIC_URL}>
        <CommandPalette />
        <AnimatedRoutes />
      </BrowserRouter>
      <Toaster theme="dark" position="bottom-right" />
    </div>
  );
}

// The redesigned app (src/v2) is the default. REACT_APP_UI=classic brings back the original
// interface, including the local-only Contribute / Retrain pages.
const App = process.env.REACT_APP_UI === "classic" ? AppClassic : AppV2;
export default App;
