import { CameraOff, RefreshCw, VideoOff } from "lucide-react";
import { useEffect, useState } from "react";

import { cameraStreamUrl } from "../services/api";
import { isCameraStreamingStatus } from "../utils/monitoringLogic";

interface CameraFeedViewProps {
  cameraId: string;
  displayName: string;
  cameraStatus: string | undefined;
  backendOnline: boolean;
  compact?: boolean;
  shortCode?: string;
}

export function CameraFeedView({
  cameraId,
  displayName,
  cameraStatus,
  backendOnline,
  compact = false,
  shortCode
}: CameraFeedViewProps) {
  const [streamFailed, setStreamFailed] = useState(false);
  const streaming = isCameraStreamingStatus(cameraStatus);
  const streamSrc = `${cameraStreamUrl(cameraId)}?camera=${encodeURIComponent(
    cameraStatus ?? "unknown"
  )}&state=${backendOnline ? "online" : "offline"}`;
  const showStream = backendOnline && streaming && !streamFailed;

  useEffect(() => {
    setStreamFailed(false);
  }, [cameraId, backendOnline, cameraStatus]);

  let emptyTitle = "Stream unavailable";
  let emptyHint = "Waiting for camera feed";

  if (!backendOnline) {
    emptyTitle = "Backend offline";
    emptyHint = "Reconnecting to server";
  } else if (cameraStatus === "stopped") {
    emptyTitle = "Camera stopped";
    emptyHint = "Use Start cameras to resume";
  } else if (cameraStatus === "offline") {
    emptyTitle = "Camera offline";
    emptyHint = "Waiting for publisher stream";
  } else if (streamFailed) {
    emptyTitle = "Feed interrupted";
    emptyHint = "Retrying stream connection";
  }

  return (
    <div className={`camera-feed-viewport ${compact ? "camera-feed-viewport-compact" : ""}`}>
      {showStream ? (
        <img
          className="camera-feed-image"
          src={streamSrc}
          alt={`${displayName} annotated FOD camera stream`}
          onError={() => setStreamFailed(true)}
        />
      ) : (
        <div className="camera-feed-placeholder">
          {cameraStatus === "stopped" ? (
            <VideoOff size={compact ? 20 : 34} />
          ) : (
            <CameraOff size={compact ? 20 : 34} />
          )}
          <span className="camera-feed-placeholder-title">{emptyTitle}</span>
          {!compact ? (
            <span className="camera-feed-placeholder-hint">
              <RefreshCw size={13} />
              {emptyHint}
            </span>
          ) : null}
        </div>
      )}

      {shortCode ? <span className="camera-overlay-code">{shortCode}</span> : null}
    </div>
  );
}
