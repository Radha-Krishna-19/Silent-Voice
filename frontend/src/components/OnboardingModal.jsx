import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, ShieldCheck, X } from "lucide-react";

// Two steps, then straight to the Live page. There used to be a third,
// "Pick a domain pack", but the choice was never saved or used: the model
// always recognises all 261 words, so the step only pretended to configure it.

export const OnboardingModal = ({ open, onClose }) => {
  const [step, setStep] = useState(0);
  const navigate = useNavigate();

  // Escape closes it, so it can never trap the page.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const steps = [
    {
      icon: Camera,
      kicker: "Step 01",
      title: "Allow camera",
      body: "Silent Voice reads your hands and upper body from the webcam. Camera frames are sent to the Silent Voice server running on your own computer, turned into landmark points, and discarded. Live translation never saves them.",
      cta: "Allow camera",
    },
    {
      icon: ShieldCheck,
      kicker: "Step 02",
      title: "How this stays private",
      body: "The server runs locally; nothing is sent to the internet. Only on the Contribute page, and only when you press record or upload, is a video saved to that computer so it can be added to the training data. You can stop the camera at any time and delete saved transcripts.",
      cta: "Start camera",
    },
  ];

  const current = steps[step];
  const Icon = current.icon;
  const isLast = step === steps.length - 1;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center px-6"
      data-testid="onboarding-modal"
    >
      <div className="absolute inset-0 bg-ink/90" onClick={onClose} />
      <div className="relative w-full max-w-lg max-h-[90vh] flex flex-col glass-panel rounded-sm p-6 sm:p-8">
        <button
          data-testid="onboarding-close"
          onClick={onClose}
          className="focus-ring absolute top-4 right-4 p-1.5 rounded-sm text-cream/60 hover:text-cream"
          aria-label="Close onboarding"
        >
          <X className="w-4 h-4" strokeWidth={1.5} />
        </button>
        <div className="flex items-center gap-3 mb-5 shrink-0">
          <div className="w-11 h-11 rounded-sm bg-copper/10 border border-copper/30 flex items-center justify-center">
            <Icon className="w-5 h-5 text-copper" strokeWidth={1.5} />
          </div>
          <div>
            <div className="micro-caps">{current.kicker}</div>
            <div className="font-display text-2xl mt-1">{current.title}</div>
          </div>
        </div>

        <p className="text-cream/70 leading-relaxed mb-5 shrink-0">{current.body}</p>


        <div className="flex items-center justify-between shrink-0 pt-2">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {steps.map((_, i) => (
              <div
                key={i}
                className={`h-[3px] rounded-sm transition-all ${
                  i === step ? "w-8 bg-copper" : "w-4 bg-cream/20"
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                data-testid="onboarding-back"
                onClick={() => setStep(step - 1)}
                className="focus-ring text-sm px-3 py-2 text-cream/60 hover:text-cream rounded-sm"
              >
                Back
              </button>
            )}
            <button
              data-testid="onboarding-next"
              onClick={() => {
                if (!isLast) return setStep(step + 1);
                onClose();
                navigate("/live");
              }}
              className="btn-copper text-sm focus-ring"
            >
              {current.cta}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OnboardingModal;
