mod storage;

use tauri::Manager;

#[tauri::command]
fn desktop_updates_enabled(app: tauri::AppHandle) -> bool {
    cfg!(any(target_os = "macos", target_os = "windows"))
        && app.config().plugins.0.contains_key("updater")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            if desktop_updates_enabled(app.handle().clone()) {
                app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
                app.handle().plugin(tauri_plugin_process::init())?;
            }

            let data_dir = app.path().app_data_dir()?;
            storage::init_root(data_dir.join("school-data"))?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            desktop_updates_enabled,
            storage::storage_init,
            storage::storage_read_text,
            storage::storage_read_binary,
            storage::storage_write_text,
            storage::storage_write_binary,
            storage::storage_list,
            storage::storage_remove,
            storage::storage_exists,
            storage::storage_usage,
            storage::storage_clear,
            storage::keyring_set,
            storage::keyring_get,
            storage::keyring_delete,
        ])
        .run(tauri::generate_context!())
        .expect("error while running the school management application");
}
