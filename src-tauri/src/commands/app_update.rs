//! The newest published phone build, for the update hint of the open Android
//! package (the APK from GitHub has no store that would tell its users).
//!
//! One fixed address and nothing from the caller: no parameter, no cookie, no
//! account, no device data. It reads the rolling release `android-latest` of
//! this app's own repository: a note "build: <commit>" and the APK. The phone
//! compares that commit with the one it was built from (`lib/app-update.ts`).
//! In Rust and not in the WebView so the content security policy of the app
//! does not have to open for another host.

use std::time::Duration;

/// This app's own repository by its number: a phone package does not spell the
/// long product name (`app_identity.rs`), and the number survives a rename.
const LATEST_URL: &str = "https://api.github.com/repositories/1490425509/releases/tags/android-latest";
/// A release with its notes is a few dozen KB.
const MAX_ANSWER_BYTES: usize = 2 * 1024 * 1024;

fn too_large(declared: Option<u64>) -> bool {
    declared.is_some_and(|n| n > MAX_ANSWER_BYTES as u64)
}

/// Only what the hint reads: the build note ("build: <commit>") and the assets.
fn slim(raw: &serde_json::Value) -> serde_json::Value {
    let assets: Vec<serde_json::Value> = raw["assets"]
        .as_array()
        .map(|list| {
            list.iter()
                .map(|a| serde_json::json!({ "name": a["name"], "digest": a["digest"], "url": a["browser_download_url"] }))
                .collect()
        })
        .unwrap_or_default();
    serde_json::json!({ "tag": raw["tag_name"], "body": raw["body"], "assets": assets })
}

#[tauri::command]
pub async fn app_latest_release() -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .redirect(reqwest::redirect::Policy::none())
        // GitHub refuses a call without a User-Agent. This one is the short name, without a version.
        .user_agent(crate::app_identity::PRODUCT_NAME)
        .build()
        .map_err(|_| "update check unavailable".to_string())?;
    let answer = client
        .get(LATEST_URL)
        .header("accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|_| "update check failed".to_string())?;
    if !answer.status().is_success() || too_large(answer.content_length()) {
        return Err("update check failed".to_string());
    }
    let bytes = answer.bytes().await.map_err(|_| "update check failed".to_string())?;
    if bytes.len() > MAX_ANSWER_BYTES {
        return Err("update check failed".to_string());
    }
    let raw: serde_json::Value = serde_json::from_slice(&bytes).map_err(|_| "update check failed".to_string())?;
    Ok(slim(&raw))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_fields_of_the_hint_leave_this_file() {
        let v = slim(&serde_json::json!({
            "tag_name": "android-latest", "draft": false, "prerelease": true, "body": "build: abc1234", "author": { "login": "x" },
            "assets": [{ "name": "2pctAi-debug.apk", "digest": "sha256:ab", "browser_download_url": "https://github.com/a", "uploader": {} }],
        }));
        assert_eq!(v["tag"], "android-latest");
        assert_eq!(v["body"], "build: abc1234");
        assert!(v.get("author").is_none() && v.get("draft").is_none());
        assert_eq!(v["assets"][0], serde_json::json!({ "name": "2pctAi-debug.apk", "digest": "sha256:ab", "url": "https://github.com/a" }));
    }

    #[test]
    fn a_large_answer_is_refused_before_it_is_read() {
        assert!(too_large(Some(MAX_ANSWER_BYTES as u64 + 1)));
        assert!(!too_large(Some(1000)) && !too_large(None));
    }

    #[test]
    fn the_address_is_this_apps_own_phone_release() {
        assert_eq!(LATEST_URL, "https://api.github.com/repositories/1490425509/releases/tags/android-latest");
    }
}
