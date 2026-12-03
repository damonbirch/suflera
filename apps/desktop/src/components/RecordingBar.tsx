import { useState } from "react";
import { formatElapsed } from "../lib/format";
import type { RecordingStatus } from "../lib/types";

export const CONSENT_TEXT =
  "Informuję, że nagrywam to spotkanie, żeby przygotować notatki i podsumowanie. " +
  "Jeśli wolą Państwo rozmawiać bez nagrywania, proszę dać znać.";

// Poziom szczytowy 0..1 -> szerokość paska. Pierwiastek, żeby cichy głos też był widoczny.
const meterWidth = (level: number) => `${Math.min(100, Math.round(Math.sqrt(Math.max(0, level)) * 100))}%`;

export function RecordingBar({
  status,
  title,
  stopping,
  onStop,
}: {
  status: RecordingStatus;
  title: string;
  stopping: boolean;
  onStop: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const copyConsent = async () => {
    try {
      await navigator.clipboard.writeText(CONSENT_TEXT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="recording-bar" role="region" aria-label="Nagrywanie">
      <div className="row">
        <span className="rec-dot" aria-hidden="true" />
        <span className="timer" aria-live="off">
          {formatElapsed(status.elapsedSecs)}
        </span>
        <span className="name">{title}</span>
        <button className="stop" onClick={onStop} disabled={stopping}>
          {stopping ? "Zapisuję…" : "Zakończ"}
        </button>
      </div>
      <div className="meters">
        <div className="meter">
          <span>Ty · mikrofon</span>
          <div className="track">
            <div className="fill" style={{ width: meterWidth(status.micLevel) }} />
          </div>
        </div>
        <div className="meter">
          <span>Klient · dźwięk komputera</span>
          <div className="track">
            <div className="fill" style={{ width: meterWidth(status.systemLevel) }} />
          </div>
        </div>
      </div>
      <button className="chip" onClick={copyConsent}>
        {copied ? "Skopiowano, wklej na czat spotkania" : "Kopiuj informację o nagrywaniu na czat"}
      </button>
    </div>
  );
}
