use tauri::{plugin::PluginHandle, AppHandle, Runtime};
use crate::models::*;
use crate::Result;

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "ru.tripscheduler.tracking";

pub fn init<R: Runtime>(
    _app: &AppHandle<R>,
    api: tauri::plugin::PluginApi<R, ()>,
) -> Result<Tracking<R>> {
    #[cfg(target_os = "android")]
    let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, "TrackingPlugin")?;
    #[cfg(target_os = "ios")]
    let handle = unimplemented!();
    Ok(Tracking(handle))
}

pub struct Tracking<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> Tracking<R> {
    pub fn start_tracking(&self, owner_id: String, session_id: String) -> Result<bool> {
        self.0.run_mobile_plugin("startTracking", serde_json::json!({ "ownerId": owner_id, "sessionId": session_id })).map_err(Into::into)
    }

    pub fn set_tracking_offline(&self, offline: bool) -> Result<bool> {
        self.0.run_mobile_plugin("setTrackingOffline", serde_json::json!({ "offline": offline })).map_err(Into::into)
    }
    pub fn set_tracking_mode(&self, mode: String) -> Result<bool> { self.0.run_mobile_plugin("setTrackingMode", serde_json::json!({ "mode": mode })).map_err(Into::into) }
    pub fn sync_tracking_now(&self) -> Result<u32> { self.0.run_mobile_plugin("syncTrackingNow", ()).map_err(Into::into) }
    pub fn export_tracking_gpx(&self, file_name: String, contents: String) -> Result<String> {
        self.0.run_mobile_plugin("exportTrackingGpx", serde_json::json!({ "fileName": file_name, "contents": contents })).map_err(Into::into)
    }
    pub fn configure_tracking(&self, config: Option<serde_json::Value>) -> Result<bool> {
        self.0.run_mobile_plugin("configureTracking", serde_json::json!({ "config": config })).map_err(Into::into)
    }
    pub fn get_local_tracking_points(&self, owner_id: String, from: i64, until: i64, replay_session: Option<String>) -> Result<Vec<LocationRecord>> {
        self.0.run_mobile_plugin("getLocalTrackingPoints", serde_json::json!({ "ownerId": owner_id, "from": from, "until": until, "replaySession": replay_session })).map_err(Into::into)
    }

    pub fn stop_tracking(&self) -> Result<bool> {
        self.0.run_mobile_plugin("stopTracking", ()).map_err(Into::into)
    }

    pub fn is_tracking_running(&self) -> Result<bool> {
        self.0.run_mobile_plugin("isTrackingRunning", ()).map_err(Into::into)
    }

    pub fn get_buffered_locations(&self, owner_id: String) -> Result<Vec<LocationRecord>> {
        self.0.run_mobile_plugin("getBufferedLocations", serde_json::json!({ "ownerId": owner_id })).map_err(Into::into)
    }

    pub fn acknowledge_buffered_locations(&self, client_point_ids: Vec<String>, owner_id: String) -> Result<bool> {
        self.0.run_mobile_plugin("acknowledgeBufferedLocations", serde_json::json!({ "clientPointIds": client_point_ids, "ownerId": owner_id })).map_err(Into::into)
    }

    pub fn get_push_token(&self) -> Result<String> {
        self.0.run_mobile_plugin("getPushToken", ()).map_err(Into::into)
    }

    pub fn check_permissions(&self) -> Result<TrackingPermissionsStatus> {
        self.0.run_mobile_plugin("checkPermissions", ()).map_err(Into::into)
    }

    pub fn request_notification_permission(&self) -> Result<bool> {
        self.0.run_mobile_plugin("requestNotificationPermission", ()).map_err(Into::into)
    }

    pub fn request_ignore_battery_optimizations(&self) -> Result<bool> {
        self.0.run_mobile_plugin("requestIgnoreBatteryOptimizations", ()).map_err(Into::into)
    }

    pub fn request_activity_permission(&self) -> Result<bool> {
        self.0.run_mobile_plugin("requestActivityPermission", ()).map_err(Into::into)
    }

    pub fn open_app_settings(&self) -> Result<bool> {
        self.0.run_mobile_plugin("openAppSettings", ()).map_err(Into::into)
    }

    pub fn set_system_bars_theme(&self, payload: SystemBarsThemePayload) -> Result<bool> {
        self.0.run_mobile_plugin("setSystemBarsTheme", payload).map_err(Into::into)
    }

    pub fn install_apk(&self, payload: InstallApkPayload) -> Result<bool> {
        self.0.run_mobile_plugin("installApk", payload).map_err(Into::into)
    }

    pub fn export_memory(&self, payload: serde_json::Value) -> Result<u64> {
        self.0.run_mobile_plugin("exportMemory", payload).map_err(Into::into)
    }

    pub fn memory_upload(&self, payload: serde_json::Value) -> Result<serde_json::Value> {
        self.0.run_mobile_plugin("memoryUpload", payload).map_err(Into::into)
    }

    pub fn start_memory_export(&self, payload: serde_json::Value) -> Result<bool> {
        self.0.run_mobile_plugin("startMemoryExport", payload).map_err(Into::into)
    }

    pub fn memory_export_status(&self) -> Result<serde_json::Value> {
        self.0.run_mobile_plugin("memoryExportStatus", ()).map_err(Into::into)
    }

    pub fn open_kmz_in_maps_me(&self, payload: OpenKmzPayload) -> Result<OpenKmzResult> {
        self.0.run_mobile_plugin("openKmzInMapsMe", payload).map_err(Into::into)
    }
}
