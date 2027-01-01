#[cfg(windows)]
mod windows;

#[cfg(windows)]
use self::windows as imp;

use std::path::PathBuf;

use base64::Engine;
use seelen_core::{
    Rect,
    resource::WidgetId,
    state::{Widget, WidgetLoader, WidgetPreset},
    system_state::{AppBarEdge, MonitorId, WindowHandle},
};

use tauri::Manager;

use crate::{
    app::get_app_handle,
    error::{Result, ResultLogExt},
    platform::{shell, window::Window},
    state::FULL_STATE,
};

pub struct WidgetWebview(pub tauri::WebviewWindow);

impl WidgetWebview {
    pub fn create(
        widget: &Widget,
        label: &WidgetWebviewLabel,
        owner_hwnd: Option<WindowHandle>,
    ) -> Result<Self> {
        let state = FULL_STATE.load();
        let title = widget.metadata.display_name.get(state.locale());

        let args = WebviewArgs::create(
            state.settings.hardware_acceleration || widget.force_hardware_acceleration,
            state.settings.unstable_optimizations || state.settings.shared_widget_renderer,
        );

        let url = match widget.loader {
            WidgetLoader::Legacy => {
                return Err("Legacy widgets are not supported by the new widget loader".into());
            }
            WidgetLoader::InternalReact => {
                let resource_name = widget
                    .id
                    .resource_name()
                    .ok_or("Can't get internal resource path")?;
                tauri::WebviewUrl::App(format!("react/{resource_name}/index.html").into())
            }
            WidgetLoader::Internal => {
                let resource_name = widget
                    .id
                    .resource_name()
                    .ok_or("Can't get internal resource path")?;
                tauri::WebviewUrl::App(format!("svelte/{resource_name}/index.html").into())
            }
            WidgetLoader::ThirdParty => {
                tauri::WebviewUrl::App("vanilla/third_party/index.html".into())
            }
        };

        let mut builder = tauri::WebviewWindowBuilder::new(get_app_handle(), &label.raw, url)
            .title(title)
            .zoom_hotkeys_enabled(false)
            .initialization_script(crate::aevora_appearance::bootstrap_script());
        // Workspaces and the Settings wallpaper preview accept native file drops.
        // Tauri's drag-drop handler is the only way to receive absolute dropped paths in WebView2;
        // all other widgets keep the WebView2-native HTML5 behavior.
        if !matches!(
            widget.id.to_string().as_str(),
            "@local/developer-shortcuts" | "@seelen/settings"
        ) {
            builder = builder.disable_drag_drop_handler();
        }
        builder = builder.transparent(true).visible(false);

        if matches!(
            widget.preset,
            WidgetPreset::Desktop | WidgetPreset::Overlay | WidgetPreset::Popup
        ) {
            builder = builder
                .decorations(false)
                .shadow(false)
                .skip_taskbar(true)
                .minimizable(false)
                .maximizable(false)
                .closable(false);
        }

        if matches!(widget.preset, WidgetPreset::Desktop | WidgetPreset::Overlay) {
            builder = builder.focusable(false).focused(false);
        }

        match widget.preset {
            WidgetPreset::Desktop => {
                builder = builder.always_on_bottom(true);
            }
            WidgetPreset::Overlay | WidgetPreset::Popup => {
                // the window manager overlay is not topmost, its z-order is handled by the wm hook
                let always_on_top = widget.id != WidgetId::known_wm();
                builder = builder.always_on_top(always_on_top).resizable(false);
            }
            _ => {}
        }

        if let Some(owner) = owner_hwnd {
            builder = imp::set_owner(builder, &Window::from(owner));
        }

        let window = builder
            // wry silently denies new windows if no handler is set, so `target="_blank"` links
            // and `window.open` did nothing (tauri-plugin-shell used to intercept these clicks).
            // External links are opened on the default handler instead.
            .on_new_window(|url, _features| {
                if matches!(url.scheme(), "http" | "https" | "mailto" | "tel") {
                    shell::open(url.as_str()).log_error();
                }
                tauri::webview::NewWindowResponse::Deny
            })
            .data_directory(args.data_directory())
            .additional_browser_args(&args.to_string())
            .build()?;

        // Restore the geometry saved by the visual desktop edit mode before the widget
        // gets a chance to paint at its default position.
        if let Some(saved) = crate::aevora_desktop::override_rect(label) {
            imp::set_position(&window, &saved).log_error();
        }

        // Widgets handle their own show/hide animations, avoid the ones from the system.
        imp::disable_system_transitions(&window).log_error();
        Ok(Self(window))
    }

    /// Handle to the underlying webview, cheap to clone, safe to hold outside
    /// this struct's lifetime (unlike `WidgetWebview` itself, which destroys the
    /// native window on drop).
    pub fn handle(&self) -> tauri::WebviewWindow {
        self.0.clone()
    }
}

/// Starts the OS workarounds that keep the widgets z-order healthy (e.g. always-on-top widgets
/// losing their topmost effect because of third-party apps).
pub fn start_z_order_guard() {
    imp::start_topmost_guard();
    imp::start_desktop_z_order_guard();
}

pub fn listen_for_shell_restart() {
    imp::listen_for_shell_restart();
}

/// Native window of a webview, to use the generic window operations on it.
pub fn native_window(webview: &tauri::WebviewWindow) -> Result<Window> {
    imp::native_window(webview)
}

/// Moves and resizes the webview window, redrawing its content.
pub fn set_position(webview: &tauri::WebviewWindow, rect: &Rect) -> Result<()> {
    imp::set_position(webview, rect)
}

/// Reserves the area of the screen edge occupied by the webview (toolbar, dock), so maximized
/// windows of other apps don't cover it.
pub fn register_app_bar(
    webview: &tauri::WebviewWindow,
    rect: &Rect,
    edge: AppBarEdge,
) -> Result<()> {
    imp::register_app_bar(webview, rect, edge)
}

pub fn unregister_app_bar(webview: &tauri::WebviewWindow) -> Result<()> {
    imp::unregister_app_bar(webview)
}

/// Makes the webview render 1 CSS px = 1 physical px (`devicePixelRatio` = 1) on every monitor.
pub fn lock_rasterization_scale_to_one(webview: &tauri::WebviewWindow) -> Result<()> {
    imp::lock_rasterization_scale_to_one(webview)
}

/// Ask the runtime to manage idle memory without suspending scripts.
pub fn set_idle_memory_target(
    webview: &tauri::WebviewWindow,
    low: std::sync::Arc<std::sync::atomic::AtomicBool>,
) {
    imp::set_idle_memory_target(webview, low)
}

impl Drop for WidgetWebview {
    fn drop(&mut self) {
        // Only destroy if Tauri's manager still holds the window. When
        // WindowEvent::Destroyed fires, Tauri has already removed it from the
        // manager (get_webview_window returns None), so calling destroy() again
        // would cause re-entrant ZwUserDestroyWindow → FATAL_USER_CALLBACK_EXCEPTION.
        let label = self.0.label().to_owned();
        if get_app_handle().get_webview_window(&label).is_some() {
            let _ = self.0.destroy();
        }
    }
}

// =============================================================================

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct WidgetWebviewLabel {
    /// this should be used as the real webview label
    pub raw: String,
    /// this is the decoded label, useful for debugging and logging
    pub decoded: String,
    /// widget id from this label was created
    pub widget_id: WidgetId,
    pub monitor_id: Option<MonitorId>,
    pub instance_id: Option<uuid::Uuid>,
}

impl WidgetWebviewLabel {
    pub fn new(
        widget_id: &WidgetId,
        monitor_id: Option<&str>,
        instance_id: Option<&uuid::Uuid>,
    ) -> Self {
        let mut label = widget_id.to_string();
        let with_monitor_id = monitor_id.is_some();
        let with_instance_id = instance_id.is_some();
        if with_monitor_id || with_instance_id {
            label.push('?');
        }

        if let Some(monitor_id) = monitor_id {
            label.push_str(&format!("monitorId={}", urlencoding::encode(monitor_id)));
        }

        if let Some(instance_id) = instance_id {
            if with_monitor_id {
                label.push('&');
            }
            label.push_str(&format!(
                "instanceId={}",
                urlencoding::encode(&instance_id.to_string())
            ));
        }

        Self {
            raw: base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(&label),
            decoded: label,
            widget_id: widget_id.clone(),
            monitor_id: monitor_id.map(MonitorId::from),
            instance_id: instance_id.cloned(),
        }
    }

    pub fn try_from_raw(raw: &str) -> Result<Self> {
        let decoded = base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(raw)?;
        let decoded = String::from_utf8(decoded)?;

        let mut parts = decoded.splitn(2, '?');
        let widget_id = WidgetId::from(parts.next().expect("Invalid label"));

        let mut monitor_id = None;
        let mut instance_id = None;
        if let Some(query) = parts.next() {
            for param in query.split('&') {
                if let Some(value) = param.strip_prefix("monitorId=") {
                    let decoded_value = urlencoding::decode(value).unwrap_or_default();
                    monitor_id = Some(MonitorId::from(decoded_value.as_ref()));
                } else if let Some(value) = param.strip_prefix("instanceId=") {
                    let decoded_value = urlencoding::decode(value).unwrap_or_default();
                    instance_id = decoded_value.parse::<uuid::Uuid>().ok();
                }
            }
        }

        Ok(Self {
            raw: raw.to_string(),
            decoded,
            widget_id,
            monitor_id,
            instance_id,
        })
    }
}

impl std::fmt::Display for WidgetWebviewLabel {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.decoded)
    }
}

// =============================================================================

pub struct WebviewArgs {
    args: Vec<String>,
    with_gpu: bool,
}

impl WebviewArgs {
    const BASE_ARGS: &[&str] = &[
        "--disable-features=translate,msWebOOUI,msPdfOOUI,BackForwardCache,InterestCohort,SharedArrayBuffer,CalculateNativeWinOcclusion,OptimizationHints,AutofillServerCommunication,PaintHolding",
        "--no-first-run",
        "--disk-cache-size=0",
        "--disable-application-cache",
        "--media-cache-size=0",
        "--disable-extensions",
        "--disable-component-extensions-with-background-pages",
        "--disable-breakpad",
        "--disable-crash-reporter",
        "--disable-background-networking",
        "--disable-component-update",
        // Background/occluded widgets must be throttled by Chromium; every widget stays visible
        // enough for Dock/media when it matters, and the old flags kept hidden WebViews awake.
        // "--disable-background-timer-throttling",
        // "--disable-backgrounding-occluded-windows",
        // prevents the browser from lowering the CPU priority of invisible windows, oposite of what we want
        // "--disable-renderer-backgrounding"
        "--disable-sync",
        "--no-pings",
        // maybe causes more resources than it reduces
        // "--aggressive-cache-discard",
    ];

    const GPU_ARGS: &[&str] = &[
        "--enable-gpu",
        "--enable-gpu-rasterization",
        "--enable-native-gpu-memory-buffers",
        "--use-angle=d3d11", // Media Foundation + DXVA + D3D11 in windows is the most optimized
        // Aevora V2.0 (measured): keep hardware compositing and rasterization, but avoid
        // extra zero-copy/out-of-process buffer copies and video decode for the tiny desktop
        // widgets. GPU process private memory dropped from ~161 MB to ~140 MB in the experiment.
        "--disable-oop-rasterization",
        "--disable-zero-copy",
        "--disable-accelerated-video-decode",
    ];

    const PERFORMANCE_ARGS: &[&str] = &[
        // unstable flag that causes more issues than it solves
        // "--enable-low-end-device-mode",
        // this completely removes the gpu process
        "--in-process-gpu",
        "--disable-gpu",
        "--disable-gpu-compositing",
        "--disable-gpu-shader-disk-cache",
        "--disable-accelerated-video-encode",
        "--disable-gpu-rasterization",
        "--disable-software-rasterizer",
    ];

    const UNSTABLE_OPTIMIZATIONS: &[&str] = &[
        // Aevora V2.0: share one Chromium renderer across all same-site widget webviews.
        // Now enabled by default through `shared_widget_renderer`; the legacy
        // `unstable_optimizations` switch still enables it too. A widget crash then
        // affects every shared widget and is recovered by the liveness reload loop.
        "--process-per-site",
    ];

    pub fn create(with_gpu: bool, shared_renderer: bool) -> Self {
        let mut args: Vec<String> = Self::BASE_ARGS.iter().map(|s| s.to_string()).collect();

        if with_gpu {
            args.extend(Self::GPU_ARGS.iter().map(|s| s.to_string()));
        } else {
            args.extend(Self::PERFORMANCE_ARGS.iter().map(|s| s.to_string()));
        };

        if shared_renderer {
            args.extend(Self::UNSTABLE_OPTIMIZATIONS.iter().map(|s| s.to_string()));
        }

        Self { args, with_gpu }
    }

    pub fn data_directory(&self) -> PathBuf {
        // Environment/profile is chosen by GPU compatibility only. The old "*-unstable"
        // profiles created a second WebView2 browser group for no benefit and are merged into
        // the stable gpu / no-gpu environments.
        let foldername = if self.with_gpu { "gpu" } else { "no-gpu" };

        // `SEELEN_COMMON` needs a Tauri AppHandle; unit tests resolve to a temp base instead
        // (the folder suffix contract is what the tests assert).
        #[cfg(test)]
        let base = std::env::temp_dir().join(format!("aevora-webview-test-{}", std::process::id()));
        #[cfg(not(test))]
        let base = crate::utils::constants::SEELEN_COMMON.app_cache_dir();
        base.join(foldername)
    }
}

impl std::fmt::Display for WebviewArgs {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.args.join(" "))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gpu_and_no_gpu_share_stable_profiles_only() {
        let gpu = WebviewArgs::create(true, false);
        let gpu_unstable = WebviewArgs::create(true, true);
        let no_gpu = WebviewArgs::create(false, false);
        let no_gpu_unstable = WebviewArgs::create(false, true);

        assert!(gpu.data_directory().ends_with("gpu"));
        assert!(gpu_unstable.data_directory().ends_with("gpu"));
        assert!(no_gpu.data_directory().ends_with("no-gpu"));
        assert!(no_gpu_unstable.data_directory().ends_with("no-gpu"));
    }

    #[test]
    fn shared_renderer_flag_is_added_only_when_enabled() {
        for with_gpu in [true, false] {
            let enabled = WebviewArgs::create(with_gpu, true).to_string();
            let disabled = WebviewArgs::create(with_gpu, false).to_string();
            assert_eq!(enabled.matches("--process-per-site").count(), 1);
            assert!(!disabled.contains("--process-per-site"));
        }
    }

    #[test]
    fn hidden_widgets_keep_chromium_background_throttling() {
        let rendered = WebviewArgs::create(true, false).to_string();
        assert!(!rendered.contains("--disable-background-timer-throttling"));
        assert!(!rendered.contains("--disable-backgrounding-occluded-windows"));
    }

    #[test]
    fn gpu_and_performance_flags_remain_compatible_with_their_profiles() {
        let gpu = WebviewArgs::create(true, false).to_string();
        let performance = WebviewArgs::create(false, false).to_string();
        for flags in [&gpu, &performance] {
            for unsafe_flag in [
                "disable-ipc-flooding-protection",
                "disable-site-isolation-trials",
                "msSmartScreenProtection",
                "RendererAppContainer",
            ] {
                assert!(!flags.contains(unsafe_flag));
            }
        }
        assert!(gpu.contains("--enable-gpu"));
        assert!(!gpu.contains("--disable-gpu "));
        assert!(performance.contains("--disable-gpu"));
        assert!(performance.contains("--in-process-gpu"));
    }
}
