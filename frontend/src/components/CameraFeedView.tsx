import {
  CameraOff,
  RefreshCw,
  RotateCcw,
  VideoOff,
  ZoomIn,
  ZoomOut
} from "lucide-react";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";

import { cameraStreamUrl } from "../services/api";
import {
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
  clampPanOffset,
  clampZoomLevel,
  isCameraStreamingStatus
} from "../utils/monitoringLogic";

interface CameraFeedViewProps {
  cameraId: string;
  displayName: string;
  cameraStatus: string | undefined;
  backendOnline: boolean;
  compact?: boolean;
  shortCode?: string;
  enableZoom?: boolean;
}

export function CameraFeedView({
  cameraId,
  displayName,
  cameraStatus,
  backendOnline,
  compact = false,
  shortCode,
  enableZoom = false
}: CameraFeedViewProps) {
  const [streamFailed, setStreamFailed] = useState(false);
  const [zoom, setZoom] = useState(ZOOM_MIN);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const streaming = isCameraStreamingStatus(cameraStatus);
  const streamSrc = `${cameraStreamUrl(cameraId)}?camera=${encodeURIComponent(
    cameraStatus ?? "unknown"
  )}&state=${backendOnline ? "online" : "offline"}`;
  const showStream = backendOnline && streaming && !streamFailed;
  const zoomInteractive = enableZoom && showStream;

  useEffect(() => {
    setStreamFailed(false);
  }, [cameraId, backendOnline, cameraStatus]);

  const resetZoom = useCallback(() => {
    setZoom(ZOOM_MIN);
    setPan({ x: 0, y: 0 });
    dragRef.current = null;
    setDragging(false);
  }, []);

  useEffect(() => {
    resetZoom();
  }, [cameraId, showStream, resetZoom]);

  const applyZoom = useCallback((nextZoom: number) => {
    const clamped = clampZoomLevel(nextZoom);
    const rect = viewportRef.current?.getBoundingClientRect();
    setZoom(clamped);
    setPan((current) =>
      clampPanOffset(current, clamped, {
        width: rect?.width ?? 0,
        height: rect?.height ?? 0
      })
    );
  }, []);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element || !zoomInteractive) return;

    function handleWheel(event: WheelEvent) {
      event.preventDefault();
      const delta = event.deltaY < 0 ? 0.25 : -0.25;
      setZoom((currentZoom) => {
        const nextZoom = clampZoomLevel(currentZoom + delta);
        const rect = element?.getBoundingClientRect();
        setPan((currentPan) =>
          clampPanOffset(currentPan, nextZoom, {
            width: rect?.width ?? 0,
            height: rect?.height ?? 0
          })
        );
        return nextZoom;
      });
    }

    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [zoomInteractive]);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!zoomInteractive || zoom <= ZOOM_MIN || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: pan.x,
      originY: pan.y
    };
    setDragging(true);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const rect = viewportRef.current?.getBoundingClientRect();
    const nextPan = {
      x: drag.originX + (event.clientX - drag.startX),
      y: drag.originY + (event.clientY - drag.startY)
    };
    setPan(
      clampPanOffset(nextPan, zoom, {
        width: rect?.width ?? 0,
        height: rect?.height ?? 0
      })
    );
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  }

  function handleDoubleClick() {
    if (!zoomInteractive) return;
    if (zoom > ZOOM_MIN) {
      resetZoom();
    } else {
      applyZoom(2);
    }
  }

  let emptyTitle = "Stream unavailable";
  let emptyHint = "Waiting for camera feed";

  if (!backendOnline) {
    emptyTitle = "Backend offline";
    emptyHint = "Reconnecting to server";
  } else if (cameraStatus === "stopped") {
    emptyTitle = "Camera stopped";
    emptyHint = "Cameras are stopped on the backend";
  } else if (cameraStatus === "offline") {
    emptyTitle = "Camera offline";
    emptyHint = "Waiting for publisher stream";
  } else if (streamFailed) {
    emptyTitle = "Feed interrupted";
    emptyHint = "Retrying stream connection";
  }

  const isZoomed = zoom > ZOOM_MIN;
  const viewportClasses = [
    "camera-feed-viewport",
    compact ? "camera-feed-viewport-compact" : "",
    zoomInteractive ? "camera-feed-zoomable" : "",
    isZoomed ? "camera-feed-zoomed" : "",
    dragging ? "camera-feed-dragging" : ""
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={viewportRef}
      className={viewportClasses}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={handleDoubleClick}
    >
      {showStream ? (
        <div
          className={`camera-feed-zoom-layer ${dragging ? "no-transition" : ""}`}
          style={
            zoomInteractive
              ? {
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
                }
              : undefined
          }
        >
          <img
            className="camera-feed-image"
            src={streamSrc}
            alt={`${displayName} annotated FOD camera stream`}
            draggable={false}
            onError={() => setStreamFailed(true)}
          />
        </div>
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

      {zoomInteractive ? (
        <div
          className="camera-zoom-controls"
          role="group"
          aria-label="Camera zoom controls"
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="camera-zoom-btn"
            aria-label="Zoom out"
            title="Zoom out"
            disabled={zoom <= ZOOM_MIN}
            onClick={() => applyZoom(zoom - ZOOM_STEP)}
          >
            <ZoomOut size={14} />
          </button>
          <button
            type="button"
            className="camera-zoom-level"
            aria-label={`Zoom level ${zoom.toFixed(1)}x, click to reset`}
            title={isZoomed ? "Click to reset zoom" : "Current zoom level"}
            onClick={() => {
              if (isZoomed) resetZoom();
            }}
          >
            {zoom.toFixed(1)}×
          </button>
          <button
            type="button"
            className="camera-zoom-btn"
            aria-label="Zoom in"
            title="Zoom in"
            disabled={zoom >= ZOOM_MAX}
            onClick={() => applyZoom(zoom + ZOOM_STEP)}
          >
            <ZoomIn size={14} />
          </button>
          {isZoomed ? (
            <button
              type="button"
              className="camera-zoom-btn"
              aria-label="Reset zoom"
              title="Reset zoom"
              onClick={resetZoom}
            >
              <RotateCcw size={13} />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
