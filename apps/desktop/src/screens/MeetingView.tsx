import { useState } from "react";
import { formatDuration, formatElapsed, ownerLabel, speakerLabel } from "../lib/format";
import type { Meeting } from "../lib/types";
import { EmailDraft } from "./EmailDraft";

type Tab = "summary" | "tasks" | "transcript" | "email";

function List({ items }: { items: string[] }) {
  if (items.length === 0) return <p className="subtle">Brak.</p>;
  return (
    <ul>
      {items.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </ul>
  );
}

function Tasks({ meeting }: { meeting: Meeting }) {
  const [done, setDone] = useState<Record<number, boolean>>({});
  const { tasks } = meeting.analysis;
  if (tasks.length === 0) return <p className="subtle">Nie padły żadne zadania.</p>;
  return (
    <>
      {tasks.map((t, i) => (
        <label key={i} className={`task ${done[i] ? "done" : ""}`}>
          <input type="checkbox" checked={!!done[i]} onChange={(e) => setDone({ ...done, [i]: e.target.checked })} />
          <span>
            <span className="title">{t.title}</span>
            <br />
            <span className="meta">
              {ownerLabel(t.owner)} · {t.due ?? "bez terminu"}
            </span>
          </span>
        </label>
      ))}
    </>
  );
}

export function MeetingView({ meeting }: { meeting: Meeting }) {
  const [tab, setTab] = useState<Tab>("summary");
  const a = meeting.analysis;
  const created = new Date(meeting.createdAt);

  const tabs: { id: Tab; label: string }[] = [
    { id: "summary", label: "Podsumowanie" },
    { id: "tasks", label: `Zadania (${a.tasks.length})` },
    { id: "transcript", label: "Transkrypcja" },
    { id: "email", label: "Mail do klienta" },
  ];

  return (
    <>
      <div className="section">
        <h1 className="page-title">{meeting.title}</h1>
        <p className="subtle" style={{ margin: 0 }}>
          {created.toLocaleString("pl-PL", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} ·{" "}
          {formatDuration(meeting.durationSecs)}
          {meeting.attendees && meeting.attendees.length > 0 && (
            <> · {meeting.attendees.map((a) => a.name ?? a.email).join(", ")}</>
          )}
        </p>
      </div>
      {meeting.example && (
        <p className="banner info" style={{ margin: 0 }}>
          To przykładowe spotkanie. Twoje nagrania pojawią się w tym miejscu.
        </p>
      )}

      <div role="tablist" aria-label="Widok spotkania" className="tabs">
        {tabs.map((t) => (
          <button key={t.id} role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "summary" && (
        <div className="columns">
          <section className="card card-main">
            <div className="section">
              <h2 className="section-label">Cel spotkania</h2>
              <p style={{ margin: 0 }}>{a.goal || "—"}</p>
            </div>
            <div className="section">
              <h2 className="section-label">Ustalenia</h2>
              <List items={a.agreements} />
            </div>
            <div className="section">
              <h2 className="section-label">Obiekcje klienta</h2>
              <List items={a.objections} />
            </div>
            <div className="section">
              <h2 className="section-label">Następne kroki</h2>
              <List items={a.nextSteps} />
            </div>
          </section>
          <aside className="card card-side" aria-label="Zadania">
            <h2 style={{ fontSize: 16 }}>Zadania</h2>
            <Tasks meeting={meeting} />
            <button className="btn btn-primary btn-lg" onClick={() => setTab("email")}>
              Przejdź do maila do klienta
            </button>
          </aside>
        </div>
      )}

      {tab === "tasks" && (
        <section className="card" style={{ maxWidth: 720 }}>
          <Tasks meeting={meeting} />
        </section>
      )}

      {tab === "transcript" && (
        <section className="card transcript" style={{ maxWidth: 860 }}>
          {meeting.transcript.length === 0 && <p className="subtle">Brak transkrypcji.</p>}
          {meeting.transcript.map((s, i) => (
            <div key={i} className="utterance">
              <span className={`who ${s.speaker}`}>
                {speakerLabel(s.speaker)}
                <span className="when">{formatElapsed(s.start)}</span>
              </span>
              <p style={{ margin: 0 }}>{s.text}</p>
            </div>
          ))}
        </section>
      )}

      {tab === "email" && <EmailDraft key={meeting.id} meeting={meeting} />}
    </>
  );
}
