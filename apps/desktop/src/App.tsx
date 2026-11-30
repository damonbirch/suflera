import { useCallback, useEffect, useRef, useState } from "react";
import { Logo } from "./components/Icons";
import { RecordingBar } from "./components/RecordingBar";
import { formatDuration, groupByDay } from "./lib/format";
import {
  analyzeMeeting,
  announceMeeting,
  calendarMeeting,
  downloadModel,
  isTauri,
  modelReady,
  onMeetingEnded,
  onMeetingStarted,
  onModelDownloadProgress,
  onTrayToggleRecording,
  recordingStatus,
  startRecording,
  stopRecording,
  transcribeRecording,
} from "./lib/native";
import { mergeTracks } from "./lib/transcript";
import {
  loadMeetings,
  loadPending,
  loadSettings,
  saveMeetings,
  savePending,
  saveSettings,
  type PendingRecording,
} from "./lib/store";
import type { Attendee, Meeting, RecordingStatus, Settings } from "./lib/types";
import { MeetingView } from "./screens/MeetingView";
import { Onboarding } from "./screens/Onboarding";

type Stage = "model" | "transcribe" | "analyze";
const stageText: Record<Stage, string> = {
  model: "Czekam na pobranie modelu rozpoznawania mowy…",
  transcribe: "Rozpoznaję mowę na tym komputerze. Przy godzinnym spotkaniu zajmuje to kilka minut.",
  analyze: "Przygotowuję notatki i mail…",
};

type ModelState =
  | { kind: "checking" | "ready" }
  | { kind: "downloading"; received: number; total: number | null }
  | { kind: "error"; message: string };

const idle: RecordingStatus = { recording: false, id: null, elapsedSecs: 0, micLevel: 0, systemLevel: 0 };

function defaultTitle(d = new Date()): string {
  return `Spotkanie ${d.toLocaleString("pl-PL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
}

export function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [meetings, setMeetings] = useState<Meeting[]>(loadMeetings);
  const [pending, setPending] = useState<PendingRecording[]>(loadPending);
  const [selectedId, setSelectedId] = useState<string | null>(() => loadMeetings()[0]?.id ?? null);
  const [editingConnection, setEditingConnection] = useState(false);
  const [status, setStatus] = useState<RecordingStatus>(idle);
  const [recTitle, setRecTitle] = useState("");
  const [recAttendees, setRecAttendees] = useState<Attendee[]>([]);
  const [stopping, setStopping] = useState(false);
  const [processing, setProcessing] = useState<{ id: string; stage: Stage } | null>(null);
  const [detected, setDetected] = useState<string | null>(null);
  // Nagranie zaczęte z wykrytego spotkania kończy się samo, gdy aplikacja odda mikrofon.
  const autoStop = useRef(false);
  const detectedRef = useRef<string | null>(null);
  detectedRef.current = detected;
  const [model, setModel] = useState<ModelState>({ kind: "checking" });
  const modelPromise = useRef<Promise<void> | null>(null);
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

  // Model Whisper pobieramy raz, w tle, zaraz po pierwszym uruchomieniu.
  const ensureModel = useCallback((): Promise<void> => {
    modelPromise.current ??= (async () => {
      if (await modelReady()) return setModel({ kind: "ready" });
      setModel({ kind: "downloading", received: 0, total: null });
      const off = await onModelDownloadProgress((p) => setModel({ kind: "downloading", ...p }));
      try {
        await downloadModel();
        setModel({ kind: "ready" });
      } finally {
        off();
      }
    })().catch((e) => {
      modelPromise.current = null;
      setModel({ kind: "error", message: String(e) });
      throw e;
    });
    return modelPromise.current;
  }, []);

  useEffect(() => {
    if (isTauri() && settings.onboarded) ensureModel().catch(() => undefined);
  }, [settings.onboarded, ensureModel]);

  const process = useCallback(
    async (item: PendingRecording) => {
      const id = item.files.id;
      try {
        let transcript = item.transcript;
        if (!transcript) {
          setProcessing({ id, stage: "model" });
          await ensureModel();
          setProcessing({ id, stage: "transcribe" });
          const tracks = await transcribeRecording(item.files);
          transcript = mergeTracks({ me: tracks.mic, client: tracks.system });
          if (transcript.length === 0) throw new Error("w nagraniu nie rozpoznano mowy");
          const saved = transcript;
          setPending((ps) => ps.map((p) => (p.files.id === id ? { ...p, transcript: saved } : p)));
        }
        setProcessing({ id, stage: "analyze" });
        const attendees = item.attendees ?? [];
        const meeting = await analyzeMeeting(item.title, item.files.duration_secs, transcript, settings, attendees);
        const finished: Meeting = { ...meeting, createdAt: meeting.createdAt ?? item.createdAt, attendees };
        setMeetings((ms) => [finished, ...ms.filter((m) => !m.example)]);
        setPending((ps) => ps.filter((p) => p.files.id !== id));
        setSelectedId(finished.id);
      } catch (e) {
        setPending((ps) => ps.map((p) => (p.files.id === id ? { ...p, error: String(e) } : p)));
      } finally {
        setProcessing(null);
      }
    },
    [settings, ensureModel],
  );

  const start = useCallback(async (fromDetection = false) => {
    setError(null);
    setDetected(null);
    try {
      await startRecording();
      autoStop.current = fromDetection;
      setRecTitle(fromDetection && detectedRef.current ? `${defaultTitle()} · ${detectedRef.current}` : defaultTitle());
      setRecAttendees([]);
      setStatus(await recordingStatus());
      // Tytuł i uczestnicy z kalendarza, jeśli spotkanie w nim jest (nie blokuje nagrywania).
      calendarMeeting()
        .then((m) => {
          if (!m) return;
          if (m.title.trim()) setRecTitle(m.title.trim());
          setRecAttendees(m.attendees);
        })
        .catch(() => undefined);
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
        attendees: recAttendees,
      };
      setPending((ps) => [item, ...ps]);
      setSelectedId(null);
      void process(item);
    } catch (e) {
      setError(`Nie udało się zakończyć nagrywania: ${String(e)}`);
    } finally {
      setStopping(false);
    }
  }, [recTitle, recAttendees, process]);

  // Skrót z ikony w pasku menu: ten sam przycisk co „Nagrywaj” / „Zakończ”.
  const toggleRef = useRef<() => void>(() => undefined);
  toggleRef.current = () => void (status.recording ? stop() : start());
  useEffect(() => {
    if (!isTauri()) return;
    const off = onTrayToggleRecording(() => toggleRef.current());
    return () => void off.then((f) => f());
  }, []);

  // Wykrywanie spotkań: pytamy jednym kliknięciem, a po rozłączeniu kończymy nagranie.
  const meetingRef = useRef<{ started: (app: string) => void; ended: () => void }>({
    started: () => undefined,
    ended: () => undefined,
  });
  meetingRef.current = {
    started: (app) => {
      if (status.recording || !settings.onboarded) return;
      setDetected(app);
      void announceMeeting(app);
    },
    ended: () => {
      setDetected(null);
      if (status.recording && autoStop.current && !stopping) void stop();
    },
  };
  useEffect(() => {
    if (!isTauri()) return;
    const offs = [
      onMeetingStarted((app) => meetingRef.current.started(app)),
      onMeetingEnded(() => meetingRef.current.ended()),
    ];
    return () => offs.forEach((o) => void o.then((f) => f()));
  }, []);

  if (!settings.onboarded || editingConnection) {
    return (
      <Onboarding
        settings={settings}
        initialStep={editingConnection ? 3 : 1}
        onDone={(s) => {
          setSettings(s);
          saveSettings(s);
          setEditingConnection(false);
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
          <button className="btn btn-ghost" onClick={() => setEditingConnection(true)}>
            Połączenie
          </button>
        )}
        {!status.recording && (
          <button className="btn btn-record btn-lg" onClick={() => start()} disabled={!isTauri()}>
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
          {detected && !status.recording && (
            <div className="banner detected" role="alert">
              <span>
                <strong>Wykryto spotkanie w {detected}.</strong> Nagrać je i przygotować notatki?
              </span>
              <div className="actions">
                <button className="btn btn-record" onClick={() => start(true)}>
                  <span className="dot" aria-hidden="true" /> Nagrywaj
                </button>
                <button className="btn btn-ghost" onClick={() => setDetected(null)}>
                  Nie teraz
                </button>
              </div>
            </div>
          )}
          {model.kind === "downloading" && (
            <p className="banner info" aria-live="polite">
              Pobieram model rozpoznawania mowy (jednorazowo, ok. 550 MB)
              {model.total ? `: ${Math.round((model.received / model.total) * 100)}%` : "…"} Możesz już nagrywać.
            </p>
          )}
          {model.kind === "error" && (
            <p className="banner error" role="alert">
              Nie udało się pobrać modelu rozpoznawania mowy: {model.message}.{" "}
              <button className="btn btn-ghost" onClick={() => ensureModel().catch(() => undefined)}>
                Spróbuj ponownie
              </button>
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
                      Nie udało się przygotować notatek: {p.error}. Nagranie jest zapisane na komputerze
                      {p.transcript ? ", a transkrypcja gotowa" : ""}.
                    </p>
                    <div className="actions">
                      <button
                        className="btn btn-primary"
                        onClick={() => {
                          setPending((ps) => ps.map((x) => (x.files.id === p.files.id ? { ...x, error: null } : x)));
                          void process({ ...p, error: null });
                        }}
                        disabled={processing?.id === p.files.id}
                      >
                        Spróbuj ponownie
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="banner info" aria-live="polite">
                    {processing?.id === p.files.id ? stageText[processing.stage] : "W kolejce…"}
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
