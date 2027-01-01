use std::fs;
use std::path::{Path, PathBuf};

use tauri::Manager;
#[cfg(desktop)]
use tauri_plugin_dialog::DialogExt;

/// Приложение запущено под Hyprland (или другим специфичным окружением) —
/// оставлено по аналогии с insight-book как точка для платформенных хаков UI.
#[tauri::command]
fn is_hyprland() -> bool {
    std::env::var("HYPRLAND_INSTANCE_SIGNATURE").is_ok()
        || std::env::var("XDG_CURRENT_DESKTOP")
            .map(|v| v.to_lowercase().contains("hyprland"))
            .unwrap_or(false)
}

/// Настройки vault хранятся в app-config dir (аналог Electron userData/vault-settings.json).
fn settings_file(app: &tauri::AppHandle) -> PathBuf {
    let dir = app.path().app_config_dir().unwrap_or_else(|_| std::env::temp_dir());
    let _ = fs::create_dir_all(&dir);
    dir.join("vault-settings.json")
}

fn read_vault_path(app: &tauri::AppHandle) -> Option<String> {
    let file = settings_file(app);
    let data = fs::read_to_string(file).ok()?;
    let parsed = serde_json::from_str::<serde_json::Value>(&data).ok()?;
    let saved = parsed.get("vaultPath")?.as_str()?.to_string();
    if !Path::new(&saved).exists() {
        return None;
    }
    Some(saved)
}

fn write_vault_path(app: &tauri::AppHandle, vault_path: &str) {
    let payload = serde_json::json!({ "vaultPath": vault_path });
    let _ = fs::write(settings_file(app), payload.to_string());
}

#[tauri::command]
fn vault_get_path(app: tauri::AppHandle) -> Option<String> {
    #[cfg(mobile)]
    {
        if let Some(saved) = read_vault_path(&app) {
            return Some(saved);
        }
        if let Some(path) = pick_vault_folder(&app) {
            write_vault_path(&app, &path);
            return Some(path);
        }
        None
    }
    #[cfg(desktop)]
    {
        read_vault_path(&app)
    }
}

/// Диалог выбора папки существует только на десктопе: в tauri-plugin-dialog
/// pick_folder/blocking_pick_folder объявлены под #[cfg(desktop)].
#[cfg(desktop)]
fn pick_vault_folder(app: &tauri::AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .set_title("Выберите папку для хранения фотографий")
        .blocking_pick_folder()
        .map(|p| p.to_string())
}

/// На мобильных SAF-диалога выбора папки в плагине нет, а URI content://
/// несовместим с std::fs, которым работают остальные vault-команды.
/// Используем приватную папку приложения — она всегда доступна для записи.
#[cfg(mobile)]
fn pick_vault_folder(app: &tauri::AppHandle) -> Option<String> {
    let dir = app.path().app_local_data_dir().ok()?.join("vault");
    fs::create_dir_all(&dir).ok()?;
    Some(dir.display().to_string())
}

#[tauri::command]
async fn vault_select_folder(app: tauri::AppHandle) -> Option<String> {
    let path = pick_vault_folder(&app)?;
    write_vault_path(&app, &path);
    Some(path)
}

/// Безопасное сопоставление относительного пути внутри корня vault.
/// Защищает от Path Traversal, абсолютных путей и выхода за пределы корня хранилища.
fn safe_vault_path(root_str: &str, rel: &str) -> Result<PathBuf, String> {
    let rel_path = Path::new(rel);
    if rel_path.is_absolute() || rel.contains("..") {
        return Err("Invalid path".to_string());
    }

    let mut clean_rel = PathBuf::new();
    for comp in rel_path.components() {
        match comp {
            std::path::Component::Normal(c) => clean_rel.push(c),
            _ => return Err("Invalid path component".to_string()),
        }
    }

    if clean_rel.as_os_str().is_empty() {
        return Err("Empty path".to_string());
    }

    let root = Path::new(root_str);
    let target = root.join(clean_rel);

    if !target.starts_with(root) {
        return Err("Path traversal detected".to_string());
    }

    Ok(target)
}

/// Проверка существования файлов в vault (аналог Electron IPC vault:check-files).
#[tauri::command]
fn vault_check_files(app: tauri::AppHandle, relative_paths: Vec<String>) -> Vec<String> {
    let Some(root) = read_vault_path(&app) else {
        return vec![];
    };

    relative_paths
        .into_iter()
        .filter(|rel| {
            safe_vault_path(&root, rel).map(|p| p.is_file()).unwrap_or(false)
        })
        .collect()
}

/// Скачивание файла с сервера в vault (аналог Electron IPC vault:download-file).
#[tauri::command]
async fn vault_download_file(
    app: tauri::AppHandle,
    url: String,
    relative_path: String,
) -> Result<bool, String> {
    let root = read_vault_path(&app).ok_or_else(|| "Vault not set".to_string())?;
    let dest = safe_vault_path(&root, &relative_path)?;

    let dir = dest
        .parent()
        .ok_or_else(|| "Invalid destination".to_string())?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;

    let bytes = reqwest::get(&url)
        .await
        .map_err(|e| format!("Network error: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Status: {e}"))?
        .bytes()
        .await
        .map_err(|e| e.to_string())?;

    fs::write(&dest, &bytes).map_err(|e| e.to_string())?;
    log::info!("[Vault] Saved: {} ({} bytes)", dest.display(), bytes.len());
    Ok(true)
}

#[tauri::command]
fn vault_delete_file(app: tauri::AppHandle, relative_path: String) {
    let Some(root) = read_vault_path(&app) else {
        return;
    };
    if let Ok(target) = safe_vault_path(&root, &relative_path) {
        let _ = fs::remove_file(target);
    }
}

/// A destination selected for this export, independent of the offline vault.
#[tauri::command]
async fn memory_export_folder(app: tauri::AppHandle) -> Option<String> {
    #[cfg(desktop)]
    {
        app.dialog().file()
            .set_title("Выберите папку для скачивания воспоминаний")
            .blocking_pick_folder().map(|path| path.to_string())
    }
    #[cfg(mobile)]
    {
        let _ = app;
        Some("Downloads/TripScheduler".to_string())
    }
}

#[tauri::command]
async fn memory_export_file(
    app: tauri::AppHandle,
    folder: String,
    url: String,
    file_name: String,
    mime_type: String,
) -> Result<u64, String> {
    // Filenames must be single path components on every supported platform.
    if file_name.is_empty() || file_name.contains(['/', '\\']) || file_name == "." || file_name == ".." {
        return Err("Invalid filename".into());
    }
    #[cfg(mobile)]
    {
        use tauri_plugin_tracking::TrackingExt;
        let _ = folder;
        app.tracking().export_memory(serde_json::json!({
            "url": url, "fileName": file_name, "mimeType": mime_type
        })).map_err(|e| e.to_string())
    }
    #[cfg(desktop)]
    {
        let _ = (app, mime_type);
        // Also serialize native calls from multiple windows.
        static EXPORT_LOCK: std::sync::OnceLock<futures_util::lock::Mutex<()>> = std::sync::OnceLock::new();
        let _guard = EXPORT_LOCK.get_or_init(|| futures_util::lock::Mutex::new(())).lock().await;
        let destination = safe_vault_path(&folder, &file_name)?;
        // Check the actual destination, so this survives navigation and app restarts.
        if fs::metadata(&destination).is_ok_and(|meta| meta.is_file() && meta.len() > 0) {
            return Ok(0); // Already saved; no network request.
        }
        // Publish only complete files. A crash must not leave a partial original
        // that a later export would mistake for a successful download.
        let temporary = destination.with_file_name(format!(".{}.{}.part", file_name, std::process::id()));
        let mut output = fs::OpenOptions::new().write(true).create(true).truncate(true)
            .open(&temporary).map_err(|e| e.to_string())?;
        let result: Result<u64, String> = async {
            use std::io::Write;
            let client = reqwest::Client::builder().timeout(std::time::Duration::from_secs(600))
                .build().map_err(|e| e.to_string())?;
            let mut response = client.get(url).send().await.map_err(|e| e.to_string())?
                .error_for_status().map_err(|e| e.to_string())?;
            let expected = response.content_length();
            let mut bytes = 0u64;
            while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
                output.write_all(&chunk).map_err(|e| e.to_string())?;
                bytes += chunk.len() as u64;
            }
            if bytes == 0 || expected.is_some_and(|size| size != bytes) {
                return Err("Incomplete download".into());
            }
            output.sync_all().map_err(|e| e.to_string())?;
            Ok(bytes)
        }.await;
        drop(output);
        if result.is_ok() {
            // An empty destination is not a completed export and can be replaced.
            if destination.exists() {
                fs::remove_file(&destination).map_err(|e| e.to_string())?;
            }
            if let Err(error) = fs::rename(&temporary, &destination) {
                let _ = fs::remove_file(&temporary);
                return Err(error.to_string());
            }
        } else {
            let _ = fs::remove_file(&temporary);
        }
        result
    }
}

#[tauri::command]
async fn memory_upload(app: tauri::AppHandle, operation: String, payload: Option<serde_json::Value>) -> Result<serde_json::Value, String> {
    #[cfg(mobile)]
    {
        use tauri_plugin_tracking::TrackingExt;
        app.tracking().memory_upload(serde_json::json!({ "operation": operation, "payload": payload })).map_err(|e| e.to_string())
    }
    #[cfg(desktop)]
    {
        let _ = (app, operation, payload);
        Err("Android background upload only".into())
    }
}

/// Android owns the complete batch so WebView suspension cannot pause the queue.
#[tauri::command]
async fn memory_export_start(app: tauri::AppHandle, files: Vec<serde_json::Value>) -> Result<bool, String> {
    #[cfg(mobile)]
    {
        use tauri_plugin_tracking::TrackingExt;
        app.tracking().start_memory_export(serde_json::json!({ "files": files })).map_err(|e| e.to_string())
    }
    #[cfg(desktop)]
    {
        let _ = (app, files);
        Err("Background export is only available on Android".into())
    }
}

#[tauri::command]
async fn memory_export_status(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    #[cfg(mobile)]
    {
        use tauri_plugin_tracking::TrackingExt;
        app.tracking().memory_export_status().map_err(|e| e.to_string())
    }
    #[cfg(desktop)]
    {
        let _ = app;
        Err("Background export is only available on Android".into())
    }
}

#[derive(Clone, serde::Serialize)]
struct DownloadProgressPayload {
    downloaded: u64,
    total: Option<u64>,
    percentage: f32,
    done: bool,
    path: Option<String>,
}

#[tauri::command]
async fn download_app_update(
    app: tauri::AppHandle,
    url: String,
    filename: Option<String>,
) -> Result<String, String> {
    use futures_util::StreamExt;
    use std::io::Write;
    use tauri::Emitter;

    let target_dir = app
        .path()
        .app_cache_dir()
        .or_else(|_| app.path().app_local_data_dir())
        .map_err(|e| e.to_string())?;

    let updates_dir = target_dir.join("updates");
    fs::create_dir_all(&updates_dir).map_err(|e| e.to_string())?;

    let file_name = filename.unwrap_or_else(|| "update.apk".to_string());
    let dest_path = updates_dir.join(&file_name);

    let client = reqwest::Client::new();
    let response = client
        .get(&url)
        .header(reqwest::header::USER_AGENT, "TripScheduler-App")
        .send()
        .await
        .map_err(|e| format!("Network error: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Status error: {e}"))?;

    let total_size = response.content_length();
    let mut downloaded: u64 = 0;

    let mut file = fs::File::create(&dest_path).map_err(|e| e.to_string())?;
    let mut stream = response.bytes_stream();

    let _ = app.emit(
        "app-update://progress",
        DownloadProgressPayload {
            downloaded: 0,
            total: total_size,
            percentage: 0.0,
            done: false,
            path: None,
        },
    );

    while let Some(chunk_result) = stream.next().await {
        let chunk = chunk_result.map_err(|e| format!("Error downloading chunk: {e}"))?;
        file.write_all(&chunk).map_err(|e| e.to_string())?;
        downloaded += chunk.len() as u64;

        let percentage = match total_size {
            Some(total) if total > 0 => {
                ((downloaded as f64 / total as f64) * 100.0) as f32
            }
            _ => 0.0,
        };

        let _ = app.emit(
            "app-update://progress",
            DownloadProgressPayload {
                downloaded,
                total: total_size,
                percentage,
                done: false,
                path: None,
            },
        );
    }

    file.flush().map_err(|e| e.to_string())?;

    let final_path = dest_path.display().to_string();

    let _ = app.emit(
        "app-update://progress",
        DownloadProgressPayload {
            downloaded,
            total: total_size,
            percentage: 100.0,
            done: true,
            path: Some(final_path.clone()),
        },
    );

    Ok(final_path)
}

#[derive(Clone, serde::Serialize)]
struct PlatformInfo {
    os: String,
    is_appimage: bool,
    appimage_path: Option<String>,
}

#[cfg(target_os = "linux")]
fn current_appimage_path() -> Option<PathBuf> {
    let from_environment = std::env::var_os("APPIMAGE")
        .map(PathBuf::from)
        .filter(|path| path.is_file());

    from_environment.or_else(|| {
        std::env::current_exe().ok().filter(|path| {
            path.is_file()
                && path
                    .extension()
                    .and_then(|extension| extension.to_str())
                    .is_some_and(|extension| extension.eq_ignore_ascii_case("AppImage"))
        })
    })
}

#[tauri::command]
fn get_platform_info() -> PlatformInfo {
    let os = std::env::consts::OS.to_string();
    #[cfg(target_os = "linux")]
    let appimage_path = current_appimage_path().map(|path| path.to_string_lossy().into_owned());
    #[cfg(not(target_os = "linux"))]
    let appimage_path = None;
    let is_appimage = appimage_path.is_some();
    PlatformInfo {
        os,
        is_appimage,
        appimage_path,
    }
}

#[tauri::command]
async fn install_app_update(app: tauri::AppHandle, path: String) -> Result<(), String> {
    #[cfg(mobile)]
    {
        use tauri_plugin_tracking::{InstallApkPayload, TrackingExt};
        app.tracking()
            .install_apk(InstallApkPayload { path })
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    #[cfg(desktop)]
    {
        let downloaded_file = std::path::PathBuf::from(&path);

        #[cfg(target_os = "linux")]
        {
            if let Some(running_path) = current_appimage_path() {
                if running_path.exists() && downloaded_file.exists() {
                    use std::os::unix::fs::PermissionsExt;
                    if let Ok(meta) = fs::metadata(&downloaded_file) {
                        let mut perms = meta.permissions();
                        perms.set_mode(0o755);
                        let _ = fs::set_permissions(&downloaded_file, perms);
                    }

                    // In Linux, unlinking/renaming a running binary is allowed.
                    let backup_path = running_path.with_extension("AppImage.old");
                    let _ = fs::remove_file(&backup_path);
                    if let Err(e) = fs::rename(&running_path, &backup_path) {
                        return Err(format!("Не удалось подготовить AppImage к замене: {e}"));
                    }

                    let copy_res = fs::copy(&downloaded_file, &running_path)
                        .map(|_| ())
                        .or_else(|_| fs::rename(&downloaded_file, &running_path));

                    match copy_res {
                        Ok(_) => {
                            let _ = fs::remove_file(&backup_path);
                            if let Ok(meta) = fs::metadata(&running_path) {
                                let mut perms = meta.permissions();
                                perms.set_mode(0o755);
                                let _ = fs::set_permissions(&running_path, perms);
                            }
                            app.restart();
                        }
                        Err(err) => {
                            let _ = fs::rename(&backup_path, &running_path);
                            return Err(format!("Не удалось установить новый AppImage: {err}"));
                        }
                    }
                }
            }
        }

        use tauri_plugin_opener::OpenerExt;
        app.opener()
            .open_path(path, None::<&str>)
            .map_err(|e| e.to_string())
    }
}

#[tauri::command]
async fn open_downloaded_apk(app: tauri::AppHandle, path: String) -> Result<(), String> {
    install_app_update(app, path).await
}

#[tauri::command]
async fn tracking_start(app: tauri::AppHandle, owner_id: String, session_id: String) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().start_tracking(owner_id, session_id).map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_set_offline(app: tauri::AppHandle, offline: bool) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().set_tracking_offline(offline).map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_set_mode(app: tauri::AppHandle, mode: String) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().set_tracking_mode(mode).map_err(|e| e.to_string())
}
#[tauri::command]
async fn tracking_sync_now(app: tauri::AppHandle) -> Result<u32, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().sync_tracking_now().map_err(|e| e.to_string())
}
#[tauri::command]
async fn tracking_export_gpx(app: tauri::AppHandle, file_name: String, contents: String) -> Result<String, String> {
    if !file_name.ends_with(".gpx") || file_name.contains('/') || file_name.contains('\\') || file_name.len() > 160 {
        return Err("Invalid GPX name".into());
    }
    #[cfg(mobile)] {
        use tauri_plugin_tracking::TrackingExt;
        app.tracking().export_tracking_gpx(file_name, contents).map_err(|e| e.to_string())
    }
    #[cfg(desktop)] {
        use std::io::Write;
        let path = app.path().download_dir().map_err(|e| e.to_string())?.join(file_name);
        let mut output = std::fs::OpenOptions::new().write(true).create_new(true).open(&path).map_err(|e| e.to_string())?;
        output.write_all(contents.as_bytes()).map_err(|e| e.to_string())?;
        output.sync_all().map_err(|e| e.to_string())?;
        Ok(path.display().to_string())
    }
}
#[tauri::command]
async fn tracking_configure(app: tauri::AppHandle, config: Option<serde_json::Value>) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().configure_tracking(config).map_err(|e| e.to_string())
}
#[tauri::command]
async fn tracking_get_local_points(app: tauri::AppHandle, owner_id: String, from: i64, until: i64, replay_session: Option<String>) -> Result<Vec<tauri_plugin_tracking::LocationRecord>, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().get_local_tracking_points(owner_id, from, until, replay_session).map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_stop(app: tauri::AppHandle) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().stop_tracking().map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_is_running(app: tauri::AppHandle) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().is_tracking_running().map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_get_buffered(
    app: tauri::AppHandle, owner_id: String,
) -> Result<Vec<tauri_plugin_tracking::LocationRecord>, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().get_buffered_locations(owner_id).map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_ack_buffered(app: tauri::AppHandle, client_point_ids: Vec<String>, owner_id: String) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().acknowledge_buffered_locations(client_point_ids, owner_id).map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_get_push_token(
    app: tauri::AppHandle,
) -> Result<String, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().get_push_token().map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_check_permissions(
    app: tauri::AppHandle,
) -> Result<tauri_plugin_tracking::TrackingPermissionsStatus, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().check_permissions().map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_request_notification_permission(
    app: tauri::AppHandle,
) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().request_notification_permission().map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_request_ignore_battery_optimizations(
    app: tauri::AppHandle,
) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().request_ignore_battery_optimizations().map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_request_activity_permission(
    app: tauri::AppHandle,
) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().request_activity_permission().map_err(|e| e.to_string())
}

#[tauri::command]
async fn tracking_open_app_settings(
    app: tauri::AppHandle,
) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().open_app_settings().map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_system_bars_theme(
    app: tauri::AppHandle,
    payload: tauri_plugin_tracking::SystemBarsThemePayload,
) -> Result<bool, String> {
    use tauri_plugin_tracking::TrackingExt;
    app.tracking().set_system_bars_theme(payload).map_err(|e| e.to_string())
}

#[tauri::command]
async fn export_and_open_in_mapsme(
    app: tauri::AppHandle,
    file_name: String,
    base64_data: String,
    google_earth: Option<bool>,
) -> Result<tauri_plugin_tracking::OpenKmzResult, String> {
    if !file_name.ends_with(".kmz") || file_name.contains('/') || file_name.contains('\\') || file_name.contains(':') {
        return Err("Invalid KMZ name".into());
    }
    let google_earth = google_earth.unwrap_or(false);
    #[cfg(mobile)]
    {
        use tauri_plugin_tracking::{OpenKmzPayload, TrackingExt};
        app.tracking()
            .open_kmz_in_maps_me(OpenKmzPayload {
                google_earth,
                file_name,
                base64_data,
            })
            .map_err(|e| e.to_string())
    }

    #[cfg(desktop)]
    {
        use base64::Engine;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(&base64_data)
            .map_err(|e| format!("Base64 decode error: {e}"))?;

        let download_dir = app
            .path()
            .download_dir()
            .unwrap_or_else(|_| std::env::temp_dir());
        let file_path = download_dir.join(&file_name);
        fs::write(&file_path, &bytes).map_err(|e| format!("Save error: {e}"))?;

        let path_str = file_path.display().to_string();
        use tauri_plugin_opener::OpenerExt;
        if !google_earth {
            let _ = app.opener().open_path(&path_str, None::<&str>);
        }

        Ok(tauri_plugin_tracking::OpenKmzResult {
            file_name,
            downloads_path: Some(path_str),
            status: if google_earth { "saved_only" } else { "opened_desktop" }.to_string(),
            message: "Файл сохранён в Загрузки".to_string(),
        })
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_geolocation::init())
        .plugin(tauri_plugin_tracking::init())
        .invoke_handler(tauri::generate_handler![
            is_hyprland,
            vault_get_path,
            vault_select_folder,
            vault_check_files,
            vault_download_file,
            vault_delete_file,
            memory_export_folder,
            memory_export_file,
            memory_export_start,
            memory_upload,
            memory_export_status,
            download_app_update,
            open_downloaded_apk,
            install_app_update,
            get_platform_info,
            tracking_start,
            tracking_configure,
            tracking_export_gpx,
            tracking_sync_now,
            tracking_set_mode,
            tracking_set_offline,
            tracking_get_local_points,
            tracking_stop,
            tracking_is_running,
            tracking_get_buffered,
            tracking_ack_buffered,
            tracking_get_push_token,
            tracking_check_permissions,
            tracking_request_notification_permission,
            tracking_request_ignore_battery_optimizations,
            tracking_request_activity_permission,
            tracking_open_app_settings,
            set_system_bars_theme,
            export_and_open_in_mapsme
        ])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
