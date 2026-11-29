// Spotkanie z kalendarza: tytuł i uczestnicy (z e-mailami) wydarzenia, które trwa teraz.
// macOS: EventKit, czyli aplikacja Kalendarz. Konta Google i Outlook/Exchange dodane do Kalendarza
// działają bez osobnego logowania. Windows: do zrobienia (Microsoft Graph).

use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Attendee {
    pub name: Option<String>,
    pub email: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct CalendarMeeting {
    pub title: String,
    pub attendees: Vec<Attendee>,
}

/// "mailto:Jan.Kowalski@firma.pl" -> "jan.kowalski@firma.pl"; inne adresy (np. sale) pomijamy.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn email_from_url(url: &str) -> Option<String> {
    let rest = url.strip_prefix("mailto:").or_else(|| url.strip_prefix("MAILTO:"))?;
    let email = rest.split('?').next()?.trim().to_lowercase();
    (email.contains('@') && !email.contains(' ')).then_some(email)
}

/// Z kilku wydarzeń wybiera to, które trwa teraz (albo zaczyna się za chwilę), najbliższe początkiem.
/// `start` i `end` to sekundy względem teraz (ujemne = w przeszłości).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn pick_event(events: &[(f64, f64, bool)]) -> Option<usize> {
    events
        .iter()
        .enumerate()
        .filter(|(_, (start, end, all_day))| !all_day && *start <= 10.0 * 60.0 && *end >= 0.0)
        .min_by(|(_, a), (_, b)| a.0.abs().total_cmp(&b.0.abs()))
        .map(|(i, _)| i)
}

#[tauri::command]
pub async fn calendar_meeting() -> Result<Option<CalendarMeeting>, String> {
    tauri::async_runtime::spawn_blocking(platform::current_meeting)
        .await
        .map_err(|e| e.to_string())
}

#[cfg(target_os = "macos")]
mod platform {
    use std::sync::mpsc;
    use std::time::Duration;

    use block2::RcBlock;
    use objc2::runtime::Bool;
    use objc2_event_kit::{EKAuthorizationStatus, EKEntityType, EKEventStore, EKParticipantType};
    use objc2_foundation::{NSDate, NSError};

    use super::{email_from_url, pick_event, Attendee, CalendarMeeting};

    fn ensure_access(store: &EKEventStore) -> bool {
        let status = unsafe { EKEventStore::authorizationStatusForEntityType(EKEntityType::Event) };
        if status == EKAuthorizationStatus::FullAccess {
            return true;
        }
        if status != EKAuthorizationStatus::NotDetermined {
            return false;
        }
        // Pierwsze użycie: macOS pyta o dostęp do kalendarza.
        let (tx, rx) = mpsc::channel();
        let block = RcBlock::new(move |granted: Bool, _err: *mut NSError| {
            let _ = tx.send(granted.as_bool());
        });
        unsafe { store.requestFullAccessToEventsWithCompletion(&*block as *const _ as *mut _) };
        rx.recv_timeout(Duration::from_secs(120)).unwrap_or(false)
    }

    pub fn current_meeting() -> Option<CalendarMeeting> {
        let store = unsafe { EKEventStore::new() };
        if !ensure_access(&store) {
            return None;
        }
        let from = NSDate::dateWithTimeIntervalSinceNow(-12.0 * 3600.0);
        let to = NSDate::dateWithTimeIntervalSinceNow(3600.0);
        let predicate = unsafe { store.predicateForEventsWithStartDate_endDate_calendars(&from, &to, None) };
        let events = unsafe { store.eventsMatchingPredicate(&predicate) };
        let events: Vec<_> = events.iter().collect();
        let times: Vec<(f64, f64, bool)> = events
            .iter()
            .map(|e| unsafe { (e.startDate().timeIntervalSinceNow(), e.endDate().timeIntervalSinceNow(), e.isAllDay()) })
            .collect();
        let event = &events[pick_event(&times)?];

        let title = unsafe { event.title() }.to_string();
        let mut attendees = Vec::new();
        if let Some(list) = unsafe { event.attendees() } {
            for p in list.iter() {
                let (is_me, kind) = unsafe { (p.isCurrentUser(), p.participantType()) };
                if is_me || (kind != EKParticipantType::Person && kind != EKParticipantType::Unknown) {
                    continue;
                }
                let url = unsafe { p.URL() };
                let Some(email) = url.absoluteString().and_then(|s| email_from_url(&s.to_string())) else {
                    continue;
                };
                let name = unsafe { p.name() }.map(|n| n.to_string()).filter(|n| !n.is_empty() && *n != email);
                attendees.push(Attendee { name, email });
            }
        }
        Some(CalendarMeeting { title, attendees })
    }
}

#[cfg(not(target_os = "macos"))]
mod platform {
    pub fn current_meeting() -> Option<super::CalendarMeeting> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_mailto() {
        assert_eq!(email_from_url("mailto:Jan.Kowalski@Firma.pl"), Some("jan.kowalski@firma.pl".into()));
        assert_eq!(email_from_url("mailto:a@b.pl?subject=x"), Some("a@b.pl".into()));
        assert_eq!(email_from_url("https://example.com"), None);
        assert_eq!(email_from_url("mailto:sala-konferencyjna"), None);
    }

    #[test]
    fn picks_current_event() {
        let events = [
            (-3.0 * 3600.0, -2.0 * 3600.0, false), // skończone
            (-300.0, 1800.0, false),               // trwa od 5 min
            (-3600.0, 3600.0, true),               // całodniowe
            (1200.0, 3000.0, false),               // za 20 min
        ];
        assert_eq!(pick_event(&events), Some(1));
        assert_eq!(pick_event(&[(300.0, 2000.0, false)]), Some(0)); // zaczyna się za 5 min
        assert_eq!(pick_event(&[(1200.0, 3000.0, false)]), None);
    }
}
