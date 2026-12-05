import { useState } from "react";

import { MonitoringPage } from "./components/MonitoringPage";
import { StartPage } from "./components/StartPage";
import { useSystemStatus } from "./hooks/useSystemStatus";

type Screen = "start" | "monitoring";

export default function App() {
  const [screen, setScreen] = useState<Screen>("start");
  const status = useSystemStatus();

  if (screen === "monitoring") {
    return (
      <MonitoringPage
        status={status}
        onBackToStart={() => setScreen("start")}
      />
    );
  }

  return (
    <StartPage
      status={status}
      onStartMonitoring={() => setScreen("monitoring")}
    />
  );
}
