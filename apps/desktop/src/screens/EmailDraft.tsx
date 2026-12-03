import { useState } from "react";
import { mailtoLink } from "../lib/format";
import { openExternal } from "../lib/native";
import type { Meeting } from "../lib/types";

export function EmailDraft({ meeting }: { meeting: Meeting }) {
  const [to, setTo] = useState(() => (meeting.attendees ?? []).map((a) => a.email).join(", "));
  const [subject, setSubject] = useState(meeting.analysis.email.subject);
  const [body, setBody] = useState(meeting.analysis.email.body);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="card" style={{ maxWidth: 820 }}>
      <div className="email-form">
        <div className="email-row">
          <label htmlFor="mail-to">Do</label>
          <input
            id="mail-to"
            className="input"
            type="text"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="adres klienta"
          />
        </div>
        <div className="email-row">
          <label htmlFor="mail-subject">Temat</label>
          <input id="mail-subject" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <label htmlFor="mail-body" className="sr-only">
          Treść maila
        </label>
        <textarea id="mail-body" className="textarea" rows={16} value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="actions">
          <button className="btn btn-primary btn-lg" onClick={() => openExternal(mailtoLink(to, subject, body))}>
            Otwórz w programie pocztowym
          </button>
          <button className="btn btn-lg" onClick={copy}>
            {copied ? "Skopiowano" : "Kopiuj"}
          </button>
          <span className="subtle" style={{ fontSize: 13 }}>
            Mail nie wyjdzie, dopóki nie wyślesz go ze swojej skrzynki.
          </span>
        </div>
      </div>
    </section>
  );
}
