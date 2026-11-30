import { useState } from "react";
import { CheckIcon, Logo, MicIcon, ServerIcon, SpeakerIcon } from "../components/Icons";
import { isTauri, startRecording, stopRecording } from "../lib/native";
import type { Settings } from "../lib/types";

type Step = 1 | 2 | 3;

export function Onboarding({
  settings,
  onDone,
  initialStep = 1,
}: {
  settings: Settings;
  onDone: (s: Settings) => void;
  /** 3 otwiera od razu ekran z adresem serwera i kluczem (zmiana połączenia po konfiguracji). */
  initialStep?: Step;
}) {
  const [step, setStep] = useState<Step>(initialStep);
  const [audioOk, setAudioOk] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState(settings.apiBaseUrl);
  const [apiKey, setApiKey] = useState(settings.apiKey);

  // Krótkie nagranie testowe wywołuje systemowe pytania o zgodę (mikrofon i dźwięk systemu).
  const testAudio = async () => {
    setTesting(true);
    setAudioError(null);
    try {
      if (!isTauri()) throw new Error("Test działa tylko w aplikacji na komputerze.");
      await startRecording();
      await new Promise((r) => setTimeout(r, 1500));
      await stopRecording();
      setAudioOk(true);
    } catch (e) {
      setAudioError(String(e));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="onboarding">
      <div className="onboarding-card">
        {step === 1 && (
          <>
            <Logo size={44} />
            <div className="section">
              <p className="step">Krok 1 z 3</p>
              <h1 className="page-title">Notatki ze spotkań, zanim się rozłączysz</h1>
              <p className="subtle">
                Suflera nagrywa rozmowę w Teams, Google Meet lub Zoom bezpośrednio na Twoim komputerze. Po
                spotkaniu dostajesz podsumowanie, listę zadań i gotowy mail do klienta.
              </p>
            </div>
            <div className="actions" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
              <button className="btn btn-dark btn-lg" onClick={() => setStep(2)}>
                Zaczynamy
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="section">
              <p className="step">Krok 2 z 3</p>
              <h1 className="page-title">Pozwól Suflerze nagrywać rozmowy</h1>
              <p className="subtle">
                Bez bota w spotkaniu. System zapyta o dostęp do mikrofonu i do dźwięku z komputera (głos klienta).
              </p>
            </div>
            <div className="section" style={{ gap: 12 }}>
              <div className={`permission ${audioOk ? "" : "active"}`}>
                <MicIcon color={audioOk ? "#1F7A4D" : "#3A4FD8"} />
                <SpeakerIcon color={audioOk ? "#1F7A4D" : "#3A4FD8"} />
                <div className="text">
                  <strong>Mikrofon i dźwięk z komputera</strong>
                  <span className="subtle">Twój głos i głos klienta, nagrywane na dwóch osobnych ścieżkach</span>
                </div>
                {audioOk ? (
                  <span className="ok">
                    <CheckIcon /> Działa
                  </span>
                ) : (
                  <button className="btn btn-primary" onClick={testAudio} disabled={testing}>
                    {testing ? "Sprawdzam…" : "Zezwól i sprawdź"}
                  </button>
                )}
              </div>
              {audioError && (
                <p className="banner error" role="alert">
                  Nie udało się nagrać dźwięku: {audioError}. Na Macu sprawdź Ustawienia systemowe › Prywatność i
                  ochrona › Mikrofon oraz Nagrywanie dźwięku systemu (wymagany macOS 14.6 lub nowszy).
                </p>
              )}
            </div>
            <p className="banner">
              Przed każdym nagraniem poinformuj klienta. Suflera ma gotową formułkę do wklejenia na czat spotkania.
            </p>
            <div className="actions" style={{ justifyContent: "space-between", marginTop: "auto" }}>
              <button className="btn btn-ghost" onClick={() => setStep(1)}>
                Wstecz
              </button>
              <button className="btn btn-dark btn-lg" onClick={() => setStep(3)}>
                {audioOk ? "Dalej" : "Pomiń na razie"}
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="section">
              <p className="step">Krok 3 z 3</p>
              <h1 className="page-title">Połącz z kontem firmy</h1>
              <p className="subtle">
                Mowę rozpoznajemy na tym komputerze, a na serwer Suflery trafia tylko tekst rozmowy, z którego powstają notatki i mail. Adres i klucz dostajesz od administratora konta. Do testów bez serwera wpisz w polu klucza własny klucz Anthropic (zaczyna się od „sk-ant-”); adres serwera nie jest wtedy używany. Tylko na testy: wpisz „claude-code”, żeby użyć Claude Code zalogowanego na tym Macu.
              </p>
            </div>
            <div className="permission">
              <ServerIcon color="#5B5E66" />
              <div className="text" style={{ gap: 12 }}>
                <div className="field">
                  <label htmlFor="api-url">Adres serwera</label>
                  <input
                    id="api-url"
                    className="input"
                    value={apiBaseUrl}
                    onChange={(e) => setApiBaseUrl(e.target.value)}
                    placeholder="https://api.suflera.com"
                  />
                </div>
                <div className="field">
                  <label htmlFor="api-key">Klucz dostępu</label>
                  <input
                    id="api-key"
                    className="input"
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    autoComplete="off"
                  />
                </div>
              </div>
            </div>
            <div className="actions" style={{ justifyContent: "space-between", marginTop: "auto" }}>
              <button className="btn btn-ghost" onClick={() => setStep(2)}>
                Wstecz
              </button>
              <button
                className="btn btn-dark btn-lg"
                onClick={() => onDone({ apiBaseUrl: apiBaseUrl.trim(), apiKey: apiKey.trim(), onboarded: true })}
              >
                Gotowe
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
