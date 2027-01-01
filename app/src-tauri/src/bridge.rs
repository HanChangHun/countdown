//! Local file exchange for the desktop timer. The WebView owns all timer
//! changes. It can publish a snapshot and acknowledge a request, never pick
//! a path. The native wait also works when WebView timers slow down in the tray.
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::Path,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::Manager;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Timer {
    id: String,
    title: String,
    target_ms: Option<i64>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Snapshot {
    revision: String,
    selected_id: String,
    timers: Vec<Timer>,
    pomodoro_count: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Published {
    version: u8,
    updated_at: u64,
    #[serde(flatten)]
    state: Snapshot,
}

// Null explicitly clears a target. A missing field must never do that.
fn target<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<i64>, D::Error> {
    Option::<i64>::deserialize(d)
}

#[derive(Deserialize, Serialize)]
#[serde(
    tag = "op",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum Action {
    Select {
        timer_id: String,
    },
    Set {
        timer_id: String,
        title: String,
        #[serde(deserialize_with = "target")]
        target_ms: Option<i64>,
    },
    Add {
        title: String,
        #[serde(deserialize_with = "target")]
        target_ms: Option<i64>,
    },
    Delete {
        timer_id: String,
    },
    Shift {
        timer_id: String,
        minutes: i8,
    },
    Reset {
        timer_id: String,
    },
    Pomodoro {
        timer_id: String,
    },
    RemovePomodoro {},
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Request {
    id: String,
    expires_at: u64,
    revision: String,
    #[serde(flatten)]
    action: Action,
}

#[derive(Serialize)]
pub struct Delivery {
    id: String,
    request: Option<Request>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Failure {
    Conflict,
    Invalid,
    Expired,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ack {
    id: String,
    error: Option<Failure>,
}

fn valid_id(id: &str) -> bool {
    id.len() == 32
        && id
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn entry_id<'a>(name: &'a str, prefix: &str) -> Option<&'a str> {
    name.strip_prefix(prefix)?
        .strip_suffix(".json")
        .filter(|id| valid_id(id))
}

fn replace(dir: &Path, name: &str, value: &impl Serialize) -> io::Result<()> {
    let bytes = serde_json::to_vec(value)?;
    if bytes.len() > 256 * 1024 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let tmp = dir.join(format!(".swap-{nonce:032x}.json"));
    let mut file = File::create_new(&tmp)?;
    let written = file.write_all(&bytes);
    drop(file);
    let result = written.and_then(|_| fs::rename(&tmp, dir.join(name)));
    if result.is_err() {
        let _ = fs::remove_file(tmp);
    }
    result
}

fn next_request(dir: &Path) -> io::Result<Option<Delivery>> {
    for item in fs::read_dir(dir)?.take(512) {
        let entry = item?;
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        if let Some(id) = entry_id(name, "req-") {
            if !entry.file_type()?.is_file() {
                continue;
            }
            if dir.join(format!("ack-{id}.json")).exists() {
                let _ = fs::remove_file(entry.path());
                continue;
            }
            let mut bytes = Vec::new();
            File::open(entry.path())?
                .take(4097)
                .read_to_end(&mut bytes)?;
            let request = if bytes.len() <= 4096 {
                serde_json::from_slice::<Request>(&bytes)
                    .ok()
                    .filter(|r| r.id == id)
            } else {
                None
            };
            return Ok(Some(Delivery {
                id: id.to_owned(),
                request,
            }));
        }
        if (entry_id(name, "ack-").is_some() || entry_id(name, ".swap-").is_some())
            && entry.file_type()?.is_file()
            && entry
                .metadata()?
                .modified()?
                .elapsed()
                .is_ok_and(|age| age.as_secs() > 60)
        {
            let _ = fs::remove_file(entry.path());
        }
    }
    Ok(None)
}

fn exchange(
    dir: &Path,
    snapshot: Option<Snapshot>,
    ack: Option<Ack>,
) -> io::Result<Option<Delivery>> {
    if ack
        .as_ref()
        .is_some_and(|a| snapshot.is_none() || !valid_id(&a.id))
    {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    if let Some(state) = snapshot {
        fs::create_dir_all(dir)?;
        let updated_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        replace(
            dir,
            "state.json",
            &Published {
                version: 1,
                updated_at,
                state,
            },
        )?;
    }
    // Publish first. An observer can read the new state as soon as it sees ok.
    if let Some(Ack { id, error }) = ack {
        let reply = match error {
            Some(error) => serde_json::json!({"ok":false, "error":error}),
            None => serde_json::json!({"ok":true}),
        };
        replace(dir, &format!("ack-{id}.json"), &reply)?;
        let _ = fs::remove_file(dir.join(format!("req-{id}.json")));
        // A client removing its response must not race a subsequent scan.
        return Ok(None);
    }
    next_request(dir)
}

#[tauri::command]
pub async fn countdown_exchange(
    app: tauri::AppHandle,
    snapshot: Option<Snapshot>,
    ack: Option<Ack>,
) -> Result<Option<Delivery>, ()> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|_| ())?
        .join("bridge-v1");
    tauri::async_runtime::spawn_blocking(move || {
        if snapshot.is_none() {
            std::thread::sleep(Duration::from_millis(350));
        }
        exchange(&dir, snapshot, ack)
    })
    .await
    .map_err(|_| ())?
    .map_err(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    const ID: &str = "0123456789abcdeffedcba9876543210";

    fn snapshot(title: &str) -> Snapshot {
        Snapshot {
            revision: "a".repeat(32),
            selected_id: "t1".to_owned(),
            pomodoro_count: 2,
            timers: vec![Timer {
                id: "t1".to_owned(),
                title: title.to_owned(),
                target_ms: None,
            }],
        }
    }

    fn request() -> Value {
        json!({"id": ID, "revision":"abc", "expiresAt": 5000, "op":"set",
               "timerId":"t1", "title":"Lunch", "targetMs":null})
    }

    #[test]
    fn only_known_requests_and_explicit_targets() {
        let req = request();
        let decoded: Request = serde_json::from_value(req.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), req);
        for field in ["timerId", "title", "targetMs", "revision", "expiresAt"] {
            let mut invalid = req.clone();
            invalid.as_object_mut().unwrap().remove(field);
            assert!(
                serde_json::from_value::<Request>(invalid).is_err(),
                "{field}"
            );
        }
        for (name, val) in [
            ("targetMs", json!(1.5)),
            ("op", json!("other")),
            ("path", json!("x")),
        ] {
            let mut invalid = req.clone();
            invalid[name] = val;
            assert!(
                serde_json::from_value::<Request>(invalid).is_err(),
                "{name}"
            );
        }
        for name in [
            "req-../foo.json",
            "req-0123.json",
            "req-ABCDEF0123456789abcdef0123456789.json",
        ] {
            assert_eq!(entry_id(name, "req-"), None);
        }
    }

    #[test]
    fn exchange_publishes_before_ack_and_limits_input() {
        let dir = std::env::temp_dir().join(format!(
            "countdown-test-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        let req = dir.join(format!("req-{ID}.json"));
        let ack = dir.join(format!("ack-{ID}.json"));
        let read = |path: &Path| serde_json::from_slice::<Value>(&fs::read(path).unwrap()).unwrap();
        let reply = || Ack {
            id: ID.to_owned(),
            error: None,
        };
        fs::write(&req, request().to_string()).unwrap();
        let received = exchange(&dir, Some(snapshot("Before")), None)
            .unwrap()
            .unwrap();
        assert_eq!(received.id, ID);
        assert_eq!(serde_json::to_value(received.request).unwrap(), request());
        assert!(exchange(&dir, None, Some(reply())).is_err());
        assert!(!ack.exists());
        exchange(&dir, Some(snapshot("After")), Some(reply())).unwrap();
        let state = read(&dir.join("state.json"));
        assert_eq!(state["version"], 1);
        assert!(state["updatedAt"].as_u64().unwrap() > 0);
        assert_eq!(state["timers"][0]["title"], "After");
        assert!(state["timers"][0]["targetMs"].is_null());
        assert_eq!(state["selectedId"], "t1");
        assert_eq!(state["pomodoroCount"], 2);
        assert_eq!(read(&ack), json!({"ok": true}));
        assert!(!req.exists());
        fs::remove_file(&ack).unwrap();
        for bad in [
            "{".to_owned(),
            " ".repeat(4097) + &request().to_string(),
            request().to_string().replace(ID, "wrong"),
        ] {
            fs::write(&req, bad).unwrap();
            assert!(next_request(&dir).unwrap().unwrap().request.is_none());
        }
        let failure = Ack {
            id: ID.to_owned(),
            error: Some(Failure::Invalid),
        };
        exchange(&dir, Some(snapshot("After")), Some(failure)).unwrap();
        assert_eq!(read(&ack), json!({"ok":false,"error":"invalid"}));
        fs::remove_dir_all(dir).unwrap();
    }
}
