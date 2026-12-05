import { ArrowLeft, Camera } from "lucide-react";

import type { StatusBadgeInfo } from "../utils/monitoringLogic";

interface AppHeaderProps {
  onBackToStart?: () => void;
  connectionBadge?: StatusBadgeInfo;
}

export function AppHeader({ onBackToStart, connectionBadge }: AppHeaderProps) {
  return (
    <header className="app-header">
      <div className="app-header-inner">
        <div className="app-header-left">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <Camera size={18} />
            </span>
            <span className="brand-title">FOD Detection</span>
          </div>
          {onBackToStart ? (
            <>
              <span className="header-divider" aria-hidden="true" />
              <button
                type="button"
                className="header-back-link"
                onClick={onBackToStart}
              >
                <ArrowLeft size={14} />
                Back to start
              </button>
            </>
          ) : null}
        </div>
        {connectionBadge ? (
          <span className={`status-pill status-pill-${connectionBadge.tone}`}>
            <span className="status-pill-dot" aria-hidden="true" />
            {connectionBadge.label}
          </span>
        ) : null}
      </div>
    </header>
  );
}
