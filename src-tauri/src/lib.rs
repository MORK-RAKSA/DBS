mod storage;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            storage::init_root(data_dir.join("school-data"))?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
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
