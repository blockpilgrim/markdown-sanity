use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem},
    tray::TrayIconBuilder,
    Emitter, Manager, WindowEvent,
};

static HYGIENE_ACTIVE: AtomicBool = AtomicBool::new(false);

#[tauri::command]
fn set_hygiene_active(active: bool) {
    HYGIENE_ACTIVE.store(active, Ordering::Relaxed);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![set_hygiene_active])
        .setup(|app| {
            let show = MenuItemBuilder::with_id("show", "Show Window").build(app)?;
            let hygiene = MenuItemBuilder::with_id("hygiene", "Clipboard Hygiene").build(app)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let quit = MenuItemBuilder::with_id("quit", "Quit").build(app)?;

            let menu = MenuBuilder::new(app)
                .items(&[&show, &hygiene, &separator, &quit])
                .build()?;

            let icon = app.default_window_icon().cloned().unwrap();

            TrayIconBuilder::new()
                .icon(icon)
                .menu(&menu)
                .tooltip("Markdown Sanity")
                .on_menu_event(move |app, event| match event.id().as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "hygiene" => {
                        let _ = app.emit("tray-hygiene-toggle", ());
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click { .. } = event {
                        if let Some(w) = tray.app_handle().get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if HYGIENE_ACTIVE.load(Ordering::Relaxed) {
                    // Hide to tray instead of quitting
                    api.prevent_close();
                    let _ = window.hide();
                }
                // Otherwise, default behavior (close/quit)
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
