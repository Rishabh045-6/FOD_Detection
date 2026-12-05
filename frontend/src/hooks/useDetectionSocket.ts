import { useCallback, useEffect, useRef, useState } from "react";

import { EVENTS_WS_URL } from "../services/websocket";
import type { AlertEvent, FodDetectedData, FodDetectedEvent } from "../types/alert";

interface DetectionSocketState {
  connected: boolean;
  latestAlert: FodDetectedEvent | null;
  activeAlerts: FodDetectedEvent[];
  latestEvent: AlertEvent | null;
  error: string | null;
  clearLatestAlert: (detectionId: string) => void;
}

const RECONNECT_MS = 2000;

export function useDetectionSocket(enabled = true): DetectionSocketState {
  const [connected, setConnected] = useState(false);
  const [activeAlerts, setActiveAlerts] = useState<FodDetectedEvent[]>([]);
  const [latestEvent, setLatestEvent] = useState<AlertEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reconnectTimer = useRef<number | null>(null);
  const socketRef = useRef<WebSocket | null>(null);

  const clearLatestAlert = useCallback((detectionId: string) => {
    setActiveAlerts((current) =>
      current.filter((item) => item.data.detection_id !== detectionId)
    );
  }, []);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }
    let closedByHook = false;

    function connect() {
      const socket = new WebSocket(EVENTS_WS_URL);
      socketRef.current = socket;

      socket.onopen = () => {
        setConnected(true);
        setError(null);
      };

      socket.onmessage = (message) => {
        const event = JSON.parse(message.data) as AlertEvent;
        setLatestEvent(event);

        if (event.type === "fod.detected") {
          const detectedEvent = event as AlertEvent<FodDetectedData>;
          setActiveAlerts((current) => {
            const withoutDup = current.filter(
              (item) => item.data.detection_id !== detectedEvent.data.detection_id
            );
            return [detectedEvent, ...withoutDup];
          });
        } else if (event.type === "fod.acknowledged") {
          const ackId = (event.data as { detection_id?: string }).detection_id;
          if (ackId) {
            setActiveAlerts((current) =>
              current.filter((item) => item.data.detection_id !== ackId)
            );
          }
        }
      };

      socket.onerror = () => {
        setConnected(false);
        setError("WebSocket event channel unavailable");
      };

      socket.onclose = () => {
        setConnected(false);
        if (!closedByHook) {
          reconnectTimer.current = window.setTimeout(connect, RECONNECT_MS);
        }
      };
    }

    connect();

    return () => {
      closedByHook = true;
      if (reconnectTimer.current !== null) {
        window.clearTimeout(reconnectTimer.current);
      }
      socketRef.current?.close();
    };
  }, [enabled]);

  return {
    connected,
    latestAlert: activeAlerts[0] ?? null,
    activeAlerts,
    latestEvent,
    error,
    clearLatestAlert
  };
}
