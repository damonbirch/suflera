import { useCallback, useEffect, useRef, useState } from "react";
import { Logo } from "./components/Icons";
import { RecordingBar } from "./components/RecordingBar";
import { formatDuration, groupByDay } from "./lib/format";
import {
  isTauri,
  onTrayToggleRecording,
  processRecording,
  recordingStatus,
  startRecording,
  stopRecording,
} from "./lib/native";
import {
  loadMeetings,
  loadPending,
  loadSettings,
  saveMeetings,
  savePending,
  saveSettings,
  type PendingRecording,
} from "./lib/store";
import type { Meeting, RecordingStatus, Settings } from "./lib/types";
import { MeetingView } from "./screens/MeetingView";
import { Onboarding } from "./screens/Onboarding";

const idle: RecordingStatus = { recording: false, id: null, elapsedSecs: 0, micLevel: 0, systemLevel: 0 };

function defaultTitle(d = new Date()): string {
  return `Spotkanie ${d.toLocaleString("pl-PL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
}

export function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [meetings, setMeetings] = useState<Meeting[]>(loadMeetings);
  const [pending, setPending] = useState<PendingRecording[]>(loadPending);
  const [selectedId, setSelectedId] = useState<string | null>(() => loadMeetings()[0]?.id ?? null);
  const [status, setStatus] = useState<RecordingStatus>(idle);
  const [recTitle, setRecTitle] = useState("");
  const [stopping, setStopping] = useState(false);
  const [processing, setProcessing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => saveMeetings(meetings), [meetings]);
  useEffect(() => savePending(pending), [pending]);

  // Stan nagrywania z Rusta: czas i poziomy dźwięku do pasków.
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    const tick = () =>
      recordingStatus()
        .then((s) => alive && setStatus(s))
        .catch(() => undefined);
    tick();
    const t = setInterval(tick, 500);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const process = useCallback(
    async (item: PendingRecording) => {
      setProcessing(item.files.id);
      try {
        const meeting = await processRecording(item.files, item.title, settings);
        const finished: Meeting = { ...meeting, createdAt: meeting.createdAt ?? item.createdAt };
        setMeetings((ms) => [finished, ...ms.filter((m) => !m.example)]);
        setPending((ps) => ps.filter((p) => p.files.id !== item.files.id));
        setSelectedId(finished.id);
      } catch (e) {
        setPending((ps) => ps.map((p) => (p.files.id === item.files.id ? { ...p, error: String(e) } : p)));
      } finally {
        setProcessing(null);
      }
    },
    [settings],
  );

  const start = useCallback(async () => {
    setError(null);
    try {
      await startRecording();
      setRecTitle(defaultTitle());
      setStatus(await recordingStatus());
    } catch (e) {
      setError(`Nie udało się zacząć nagrywania: ${String(e)}`);
    }
  }, []);

  const stop = useCallback(async () => {
    setStopping(true);
    try {
      const files = await stopRecording();
      setStatus(idle);
      const item: PendingRecording = {
        files,
        title: recTitle || defaultTitle(),
        createdAt: new Date().toISOString(),
        error: null,
      };
      setPending((ps) => [item, ...ps]);
      setSelectedId(null);
      void process(item);
    } catch (e) {
      setError(`Nie udało się zakończyć nagrywania: ${String(e)}`);
    } finally {
      setStopping(false);
    }
  }, [recTitle, process]);

  // Skrót z ikony w pasku menu: ten sam przycisk co „Nagrywaj” / „Zakończ”.
  const toggleRef = useRef<() => void>(() => undefined);
  toggleRef.current = () => void (status.recording ? stop() : start());
  useEffect(() => {
    if (!isTauri()) return;
    const off = onTrayToggleRecording(() => toggleRef.current());
    return () => void off.then((f) => f());
  }, []);

  if (!settings.onboarded) {
    return (
      <Onboarding
        settings={settings}
        onDone={(s) => {
          setSettings(s);
          saveSettings(s);
        }}
      />
    );
  }

  const selected = meetings.find((m) => m.id === selectedId) ?? null;
  const groups = groupByDay(meetings);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo /> Suflera
        </div>
        {!status.recording && (
          <button className="btn btn-record btn-lg" onClick={start} disabled={!isTauri()}>
            <span className="dot" aria-hidden="true" /> Nagrywaj
          </button>
        )}
      </header>

      <div className="body">
        <nav className="sidebar" aria-label="Spotkania">
          {pending.length > 0 && (
            <>
              <p className="group-label">Przetwarzane</p>
              {pending.map((p) => (
                <button
                  key={p.files.id}
                  className="meeting-item"
                  aria-current={selectedId === null}
                  onClick={() => setSelectedId(null)}
                >
                  <span className="title">{p.title}</span>
                  <span className="meta">
                    {p.error ? "Błąd, spróbuj ponownie" : "Notatki w przygotowaniu…"}
                  </span>
                </button>
              ))}
            </>
          )}
          {groups.map((g) => (
            <div key={g.label}>
              <p className="group-label">{g.label}</p>
              {g.items.map((m) => (
                <button
                  key={m.id}
                  className="meeting-item"
                  aria-current={m.id === selectedId}
                  onClick={() => setSelectedId(m.id)}
                  style={{ width: "100%" }}
                >
                  <span className="title">{m.title}</span>
                  <span className="meta">
                    {new Date(m.createdAt).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })} ·{" "}
                    {formatDuration(m.durationSecs)}
                  </span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <main className="content">
          {error && (
            <p className="banner error" role="alert">
              {error}
            </p>
          )}
          {!isTauri() && (
            <p className="banner info">Podgląd w przeglądarce. Nagrywanie działa tylko w aplikacji na komputerze.</p>
          )}

          {selected ? (
            <MeetingView key={selected.id} meeting={selected} />
          ) : pending.length > 0 ? (
            pending.map((p) => (
              <section key={p.files.id} className="card" style={{ maxWidth: 720 }}>
                <h1 className="page-title">{p.title}</h1>
                <p className="subtle" style={{ margin: 0 }}>
                  {formatDuration(p.files.duration_secs)} nagrania
                </p>
                {p.error ? (
                  <>
                    <p className="banner error" role="alert">
                      Nie udało się przygotować notatek: {p.error}. Nagranie jest zapisane na komputerze.
                    </p>
                    <div className="actions">
                      <button
                        className="btn btn-primary"
                        onClick={() => process(p)}
                        disabled={processing === p.files.id}
                      >
                        {processing === p.files.id ? "Wysyłam…" : "Spróbuj ponownie"}
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="banner info" aria-live="polite">
                    Transkrybuję rozmowę i przygotowuję notatki. Zwykle trwa to 1–2 minuty.
                  </p>
                )}
              </section>
            ))
          ) : (
            <div className="empty">
              <Logo size={44} />
              <h1 className="page-title">Brak spotkań</h1>
              <p>Kliknij „Nagrywaj”, gdy zaczyna się rozmowa. Notatki pojawią się tutaj po jej zakończeniu.</p>
            </div>
          )}
        </main>
      </div>

      {status.recording && (
        <RecordingBar status={status} title={recTitle || defaultTitle()} stopping={stopping} onStop={stop} />
      )}
    </div>
  );
}
