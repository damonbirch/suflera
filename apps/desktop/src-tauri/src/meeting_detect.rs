// Wykrywanie spotkania: która aplikacja (Teams, Zoom, przeglądarka z Meet…) używa teraz mikrofonu.
// macOS 14.2+: Core Audio udostępnia listę procesów z flagą „nagrywa wejście” i ich bundle ID.
// Windows: do zrobienia (rejestr CapabilityAccessManager), na razie nic nie wykrywa.

use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

/// Ile sekund aplikacja musi trzymać mikrofon, żeby uznać to za spotkanie.
const START_AFTER: Duration = Duration::from_secs(4);
/// Ile sekund bez mikrofonu, żeby uznać spotkanie za zakończone.
const END_AFTER: Duration = Duration::from_secs(15);
const POLL: Duration = Duration::from_secs(2);

/// Prefiksy bundle ID aplikacji do rozmów i ich nazwy dla użytkownika.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
const MEETING_APPS: &[(&str, &str)] = &[
    ("us.zoom.", "Zoom"),
    ("com.microsoft.teams", "Microsoft Teams"),
    ("com.tinyspeck.slackmacgap", "Slack"),
    ("Cisco-Systems.Spark", "Webex"),
    ("com.cisco.webexmeetingsapp", "Webex"),
    ("com.google.Chrome", "przeglądarce (Google Meet?)"),
    ("com.apple.WebKit.GPU", "przeglądarce (Google Meet?)"),
    ("com.apple.Safari", "przeglądarce (Google Meet?)"),
    ("company.thebrowser.", "przeglądarce (Google Meet?)"),
    ("com.microsoft.edgemac", "przeglądarce (Google Meet?)"),
    ("com.brave.Browser", "przeglądarce (Google Meet?)"),
    ("org.mozilla.firefox", "przeglądarce (Google Meet?)"),
];

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn meeting_app_name(bundle_id: &str) -> Option<&'static str> {
    MEETING_APPS
        .iter()
        .find(|(prefix, _)| bundle_id.starts_with(prefix))
        .map(|(_, name)| *name)
}

#[derive(Serialize, Clone)]
pub struct MeetingEvent {
    pub app: String,
}

/// Prosta maszyna stanów: tłumi krótkie użycia mikrofonu (np. dyktowanie) i chwilowe przerwy.
#[derive(Default)]
pub struct Detector {
    active_since: Option<(Instant, String)>,
    idle_since: Option<Instant>,
    in_meeting: Option<String>,
}

pub enum Change {
    Started(String),
    Ended(String),
}

impl Detector {
    pub fn update(&mut self, now: Instant, app: Option<&str>) -> Option<Change> {
        match app {
            Some(app) => {
                self.idle_since = None;
                if self.in_meeting.is_some() {
                    return None;
                }
                match &self.active_since {
                    Some((since, _)) if now.duration_since(*since) >= START_AFTER => {
                        self.in_meeting = Some(app.to_string());
                        self.active_since = None;
                        Some(Change::Started(app.to_string()))
                    }
                    Some(_) => None,
                    None => {
                        self.active_since = Some((now, app.to_string()));
                        None
                    }
                }
            }
            None => {
                self.active_since = None;
                self.in_meeting.as_ref()?;
                let since = *self.idle_since.get_or_insert(now);
                if now.duration_since(since) >= END_AFTER {
                    self.idle_since = None;
                    self.in_meeting.take().map(Change::Ended)
                } else {
                    None
                }
            }
        }
    }
}

/// Wątek w tle: co 2 s sprawdza mikrofon i wysyła zdarzenia "meeting-started" / "meeting-ended".
pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        let mut detector = Detector::default();
        loop {
            let current = platform::app_using_microphone();
            match detector.update(Instant::now(), current.as_deref()) {
                Some(Change::Started(name)) => {
                    let _ = app.emit("meeting-started", MeetingEvent { app: name });
                }
                Some(Change::Ended(name)) => {
                    let _ = app.emit("meeting-ended", MeetingEvent { app: name });
                }
                None => {}
            }
            std::thread::sleep(POLL);
        }
    });
}

#[cfg(target_os = "macos")]
mod platform {
    use std::ffi::c_void;
    use std::os::raw::{c_char, c_long};

    type OSStatus = i32;
    type AudioObjectID = u32;
    type CFStringRef = *const c_void;

    #[repr(C)]
    struct AudioObjectPropertyAddress {
        selector: u32,
        scope: u32,
        element: u32,
    }

    const SYSTEM_OBJECT: AudioObjectID = 1;
    const SCOPE_GLOBAL: u32 = 0x676c_6f62; // 'glob'
    const ELEMENT_MAIN: u32 = 0;
    const PROCESS_OBJECT_LIST: u32 = 0x7072_7323; // 'prs#'
    const PROCESS_PID: u32 = 0x7070_6964; // 'ppid'
    const PROCESS_BUNDLE_ID: u32 = 0x7062_6964; // 'pbid'
    const PROCESS_IS_RUNNING_INPUT: u32 = 0x7069_7269; // 'piri'
    const UTF8: u32 = 0x0800_0100;

    #[link(name = "CoreAudio", kind = "framework")]
    extern "C" {
        fn AudioObjectGetPropertyDataSize(
            id: AudioObjectID,
            address: *const AudioObjectPropertyAddress,
            qualifier_size: u32,
            qualifier: *const c_void,
            out_size: *mut u32,
        ) -> OSStatus;
        fn AudioObjectGetPropertyData(
            id: AudioObjectID,
            address: *const AudioObjectPropertyAddress,
            qualifier_size: u32,
            qualifier: *const c_void,
            io_size: *mut u32,
            out_data: *mut c_void,
        ) -> OSStatus;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFStringGetCString(s: CFStringRef, buf: *mut c_char, size: c_long, encoding: u32) -> u8;
        fn CFRelease(cf: *const c_void);
    }

    fn addr(selector: u32) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress { selector, scope: SCOPE_GLOBAL, element: ELEMENT_MAIN }
    }

    fn get<T: Default>(id: AudioObjectID, selector: u32) -> Option<T> {
        let mut value = T::default();
        let mut size = std::mem::size_of::<T>() as u32;
        let status = unsafe {
            AudioObjectGetPropertyData(id, &addr(selector), 0, std::ptr::null(), &mut size, &mut value as *mut T as *mut c_void)
        };
        (status == 0).then_some(value)
    }

    fn process_objects() -> Vec<AudioObjectID> {
        let a = addr(PROCESS_OBJECT_LIST);
        let mut size = 0u32;
        if unsafe { AudioObjectGetPropertyDataSize(SYSTEM_OBJECT, &a, 0, std::ptr::null(), &mut size) } != 0 {
            return vec![];
        }
        let mut ids = vec![0 as AudioObjectID; size as usize / std::mem::size_of::<AudioObjectID>()];
        let status = unsafe {
            AudioObjectGetPropertyData(SYSTEM_OBJECT, &a, 0, std::ptr::null(), &mut size, ids.as_mut_ptr() as *mut c_void)
        };
        if status != 0 {
            return vec![];
        }
        ids.truncate(size as usize / std::mem::size_of::<AudioObjectID>());
        ids
    }

    fn bundle_id(id: AudioObjectID) -> Option<String> {
        let s: usize = get::<usize>(id, PROCESS_BUNDLE_ID)?;
        let s = s as CFStringRef;
        if s.is_null() {
            return None;
        }
        let mut buf = [0 as c_char; 256];
        let ok = unsafe { CFStringGetCString(s, buf.as_mut_ptr(), buf.len() as c_long, UTF8) };
        unsafe { CFRelease(s) };
        if ok == 0 {
            return None;
        }
        let cstr = unsafe { std::ffi::CStr::from_ptr(buf.as_ptr()) };
        Some(cstr.to_string_lossy().into_owned())
    }

    /// Nazwa aplikacji do rozmów, która teraz nagrywa z mikrofonu (poza samą Suflerą).
    pub fn app_using_microphone() -> Option<String> {
        let own_pid = std::process::id() as i32;
        process_objects().into_iter().find_map(|id| {
            let running: u32 = get(id, PROCESS_IS_RUNNING_INPUT)?;
            let pid: i32 = get(id, PROCESS_PID)?;
            if running == 0 || pid == own_pid {
                return None;
            }
            super::meeting_app_name(&bundle_id(id)?).map(str::to_string)
        })
    }
}

#[cfg(not(target_os = "macos"))]
mod platform {
    pub fn app_using_microphone() -> Option<String> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_meeting_apps() {
        assert_eq!(meeting_app_name("us.zoom.xos"), Some("Zoom"));
        assert_eq!(meeting_app_name("com.microsoft.teams2"), Some("Microsoft Teams"));
        assert_eq!(meeting_app_name("com.google.Chrome.helper"), Some("przeglądarce (Google Meet?)"));
        assert_eq!(meeting_app_name("com.apple.VoiceMemos"), None);
    }

    #[test]
    fn starts_after_delay_and_ends_after_silence() {
        let mut d = Detector::default();
        let t0 = Instant::now();
        assert!(d.update(t0, Some("Zoom")).is_none());
        assert!(d.update(t0 + Duration::from_secs(2), Some("Zoom")).is_none());
        assert!(matches!(d.update(t0 + Duration::from_secs(4), Some("Zoom")), Some(Change::Started(a)) if a == "Zoom"));
        // Krótka przerwa (wyciszenie) nie kończy spotkania.
        assert!(d.update(t0 + Duration::from_secs(10), None).is_none());
        assert!(d.update(t0 + Duration::from_secs(12), Some("Zoom")).is_none());
        assert!(d.update(t0 + Duration::from_secs(20), None).is_none());
        assert!(matches!(d.update(t0 + Duration::from_secs(35), None), Some(Change::Ended(a)) if a == "Zoom"));
    }

    #[test]
    fn ignores_short_microphone_use() {
        let mut d = Detector::default();
        let t0 = Instant::now();
        d.update(t0, Some("Zoom"));
        assert!(d.update(t0 + Duration::from_secs(2), None).is_none());
        assert!(d.update(t0 + Duration::from_secs(4), Some("Zoom")).is_none());
    }
}
