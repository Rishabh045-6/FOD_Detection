import { ArrowRight, Camera } from "lucide-react";

import type { SystemStatusState } from "../types/system";
import { getConnectionBadgeState } from "../utils/monitoringLogic";
import { AppHeader } from "./AppHeader";

interface StartPageProps {
  status: SystemStatusState;
  onStartMonitoring: () => void;
}

export function StartPage({ status, onStartMonitoring }: StartPageProps) {
  const connectionBadge = getConnectionBadgeState(status);

  return (
    <div className="start-page">
      <AppHeader connectionBadge={connectionBadge} />

      <main className="start-main">
        <section className="start-hero" aria-label="FOD Detection overview">
          <div className="start-hero-copy">
            <p className="hero-eyebrow">
              <span className="hero-eyebrow-rule" aria-hidden="true" />
              FOREIGN OBJECT DEBRIS
            </p>
            <h1 className="hero-title">A clearer view of your monitoring area</h1>
            <p className="hero-description">
              Monitor camera feeds and detect foreign objects in real time.
            </p>
            <button
              type="button"
              className="hero-cta-button"
              onClick={onStartMonitoring}
            >
              Start Monitoring
              <ArrowRight size={17} />
            </button>
          </div>

          <div className="start-hero-preview">
            <div className="preview-frame-card">
              <div className="preview-frame-topbar">
                <span className="preview-frame-title">
                  <Camera size={15} />
                  Detection preview
                </span>
                <span className="preview-frame-tag">SAMPLE FEED</span>
              </div>

              <div className="preview-frame-viewport">
                <svg
                  className="preview-illustration"
                  viewBox="0 0 640 400"
                  role="img"
                  aria-label="Illustrative runway detection preview showing an example FOD bounding box at 94 percent confidence"
                >
                  <defs>
                    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#cfd7d2" />
                      <stop offset="100%" stopColor="#b4beb8" />
                    </linearGradient>
                    <linearGradient id="asphaltGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6c7273" />
                      <stop offset="50%" stopColor="#5d6264" />
                      <stop offset="100%" stopColor="#4f5456" />
                    </linearGradient>
                    <linearGradient id="shoulderGrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#a7987a" />
                      <stop offset="100%" stopColor="#8f8167" />
                    </linearGradient>
                  </defs>

                  {/* Distant horizon & sky */}
                  <rect width="640" height="86" fill="url(#skyGrad)" />
                  <rect x="0" y="74" width="640" height="14" fill="#909892" opacity="0.55" />

                  {/* Taxiway surface */}
                  <rect x="0" y="86" width="640" height="314" fill="url(#asphaltGrad)" />

                  {/* Left grass/earth shoulder */}
                  <polygon points="0,86 245,86 0,210" fill="url(#shoulderGrad)" />
                  <polygon points="0,192 245,86 254,86 0,218" fill="#464b4d" opacity="0.5" />

                  {/* Right grass/earth shoulder */}
                  <polygon points="485,86 640,86 640,145" fill="url(#shoulderGrad)" />

                  {/* Subtle surface seams */}
                  <path
                    d="M 110 400 L 340 86 M 320 400 L 420 86 M 530 400 L 490 86"
                    stroke="#414648"
                    strokeWidth="1.2"
                    opacity="0.45"
                  />
                  <path
                    d="M 0 280 Q 320 268 640 278"
                    stroke="#414648"
                    strokeWidth="1.1"
                    fill="none"
                    opacity="0.35"
                  />

                  {/* Curved double yellow taxiway centerline */}
                  <path
                    d="M 26 400 Q 175 215 412 86"
                    stroke="#d5a638"
                    strokeWidth="4.5"
                    fill="none"
                    opacity="0.9"
                  />
                  <path
                    d="M 42 400 Q 190 218 422 86"
                    stroke="#d5a638"
                    strokeWidth="4.5"
                    fill="none"
                    opacity="0.9"
                  />

                  {/* Illustrative FOD object */}
                  <ellipse cx="384" cy="238" rx="12" ry="5" fill="#232729" opacity="0.88" />
                  <polygon points="376,237 384,230 392,237 385,240" fill="#171a1b" />

                  {/* Example detection bounding box */}
                  <rect
                    x="338"
                    y="206"
                    width="94"
                    height="62"
                    rx="2"
                    fill="rgba(220, 93, 73, 0.08)"
                    stroke="#e58471"
                    strokeWidth="2.4"
                  />

                  {/* Label badge above box */}
                  <rect x="338" y="176" width="84" height="24" rx="5" fill="#9c2e22" />
                  <text
                    x="380"
                    y="192"
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="12"
                    fontWeight="700"
                    fontFamily="Inter, system-ui, sans-serif"
                  >
                    FOD · 94%
                  </text>
                </svg>
              </div>

              <div className="preview-frame-footer">
                <span className="preview-frame-cam">CAM 01 / RUNWAY</span>
                <span className="preview-frame-note">Illustrative footage</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="start-footer">
        <div className="start-footer-inner">Foreign object debris monitoring</div>
      </footer>
    </div>
  );
}
