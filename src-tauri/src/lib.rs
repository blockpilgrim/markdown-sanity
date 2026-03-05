mod sanitizer;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem},
    tray::TrayIconBuilder,
    Emitter, Manager, WindowEvent,
};

static HYGIENE_ACTIVE: AtomicBool = AtomicBool::new(false);

fn hygiene_loop(running: Arc<AtomicBool>) {
    let mut clipboard = match arboard::Clipboard::new() {
        Ok(c) => c,
        Err(_) => return,
    };

    let mut last_written: Option<String> = None;
    let mut last_seen: Option<String> = None;

    while running.load(Ordering::Relaxed) {
        if let Ok(text) = clipboard.get_text() {
            if !text.trim().is_empty() {
                let skip = last_written.as_deref() == Some(&text)
                    || last_seen.as_deref() == Some(&text);

                if !skip {
                    last_seen = Some(text.clone());
                    let cleaned = sanitizer::sanitize(&text);
                    if cleaned != text {
                        last_written = Some(cleaned.clone());
                        last_seen = Some(cleaned.clone());
                        let _ = clipboard.set_text(cleaned);
                    }
                }
            }
        }

        thread::sleep(Duration::from_secs(2));
    }
}

#[tauri::command]
fn set_hygiene_active(active: bool, state: tauri::State<'_, HygieneState>) {
    HYGIENE_ACTIVE.store(active, Ordering::Relaxed);

    if active {
        // Only spawn if not already running
        let mut handle = state.thread_handle.lock().unwrap();
        if handle.is_none() {
            let flag = state.running.clone();
            flag.store(true, Ordering::Relaxed);
            *handle = Some(thread::spawn(move || hygiene_loop(flag)));
        }
    } else {
        // Signal thread to stop
        state.running.store(false, Ordering::Relaxed);
        let mut handle = state.thread_handle.lock().unwrap();
        if let Some(h) = handle.take() {
            let _ = h.join();
        }
    }
}

struct HygieneState {
    running: Arc<AtomicBool>,
    thread_handle: std::sync::Mutex<Option<thread::JoinHandle<()>>>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .manage(HygieneState {
            running: Arc::new(AtomicBool::new(false)),
            thread_handle: std::sync::Mutex::new(None),
        })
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
                            let _ = app.emit("window-shown", ());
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
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                            let _ = app.emit("window-shown", ());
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
                    let _ = window.emit("window-hidden", ());
                }
                // Otherwise, default behavior (close/quit)
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
