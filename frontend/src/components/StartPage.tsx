import { ArrowRight, Camera } from "lucide-react";

import detectionPreviewImage from "../assets/detection-preview.jpg";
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
                <img
                  className="preview-illustration"
                  src={detectionPreviewImage}
                  alt="Illustrative taxiway detection preview showing an example FOD bounding box at 94 percent confidence"
                />
              </div>

              <div className="preview-frame-footer">
                <span className="preview-frame-cam">CAM 01 / TAXIWAY</span>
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
