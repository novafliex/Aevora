//! Shared Win32 + Direct2D + DirectWrite helpers for the Aevora Phase 3 native lab.
//!
//! This crate is an independent experiment. It is not part of the main Aevora
//! workspace, does not read or write product settings, and is never deployed.

#![allow(non_snake_case)]

use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Direct2D::Common::*;
use windows::Win32::Graphics::Direct2D::*;
use windows::Win32::Graphics::DirectWrite::*;
use windows::Win32::Graphics::Dxgi::Common::DXGI_FORMAT_B8G8R8A8_UNORM;
use windows::Win32::System::SystemInformation::GetLocalTime;
use windows::Win32::UI::HiDpi::*;
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::Win32::Graphics::Gdi::*;

/// UTF-16 string with trailing NUL, for Win32 `PCWSTR` APIs.
pub fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Enable Per-Monitor V2 DPI awareness for the current prototype process.
pub fn enable_dpi_awareness() {
    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    }
}

/// Current system DPI scale (1.0 = 96 DPI).
pub fn system_scale() -> f32 {
    unsafe {
        let dpi = GetDpiForSystem();
        if dpi == 0 { 1.0 } else { dpi as f32 / 96.0 }
    }
}

pub fn dpi_scale(hwnd: HWND) -> f32 {
    unsafe {
        let dpi = GetDpiForWindow(hwnd);
        if dpi == 0 { system_scale() } else { dpi as f32 / 96.0 }
    }
}

pub fn color(r: f32, g: f32, b: f32, a: f32) -> D2D1_COLOR_F {
    D2D1_COLOR_F { r, g, b, a }
}

pub fn create_d2d_factory() -> Result<ID2D1Factory> {
    unsafe { D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, None) }
}

pub fn create_dwrite_factory() -> Result<IDWriteFactory> {
    unsafe { DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED) }
}

/// Create a no-wrap DirectWrite format with the system UI font family.
pub fn create_text_format(
    factory: &IDWriteFactory,
    family: &str,
    size_px: f32,
    weight: DWRITE_FONT_WEIGHT,
    align: DWRITE_TEXT_ALIGNMENT,
) -> Result<IDWriteTextFormat> {
    let family_w = wide(family);
    let locale_w = wide("en-us");
    let fmt = unsafe {
        factory.CreateTextFormat(
            PCWSTR(family_w.as_ptr()),
            None,
            weight,
            DWRITE_FONT_STYLE_NORMAL,
            DWRITE_FONT_STRETCH_NORMAL,
            size_px,
            PCWSTR(locale_w.as_ptr()),
        )?
    };
    unsafe {
        let _ = fmt.SetTextAlignment(align);
        let _ = fmt.SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_CENTER);
        let _ = fmt.SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
    }
    Ok(fmt)
}

/// Create a GDI-backed Direct2D HWND render target sized to the window client area.
pub fn create_hwnd_target(
    factory: &ID2D1Factory,
    hwnd: HWND,
    width: u32,
    height: u32,
) -> Result<ID2D1HwndRenderTarget> {
    let rt_props = D2D1_RENDER_TARGET_PROPERTIES {
        r#type: D2D1_RENDER_TARGET_TYPE_DEFAULT,
        pixelFormat: D2D1_PIXEL_FORMAT {
            format: DXGI_FORMAT_B8G8R8A8_UNORM,
            alphaMode: D2D1_ALPHA_MODE_IGNORE,
        },
        dpiX: 0.0,
        dpiY: 0.0,
        usage: D2D1_RENDER_TARGET_USAGE_NONE,
        minLevel: D2D1_FEATURE_LEVEL_DEFAULT,
    };
    let hwnd_props = D2D1_HWND_RENDER_TARGET_PROPERTIES {
        hwnd,
        pixelSize: D2D_SIZE_U { width, height },
        presentOptions: D2D1_PRESENT_OPTIONS_NONE,
    };
    unsafe { factory.CreateHwndRenderTarget(&rt_props, &hwnd_props) }
}

/// Layered window transparency: pure black pixels are keyed out, rest uses `alpha`.
pub fn setup_layered(hwnd: HWND, alpha: u8) {
    unsafe {
        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), alpha, LWA_COLORKEY | LWA_ALPHA);
    }
}

/// Create an icon bitmap on a Direct2D render target from a 32-bit BGRA buffer.
pub fn create_bitmap_from_bgra(
    rt: &ID2D1RenderTarget,
    width: u32,
    height: u32,
    bgra: &[u8],
) -> Result<ID2D1Bitmap> {
    let props = D2D1_BITMAP_PROPERTIES {
        pixelFormat: D2D1_PIXEL_FORMAT {
            format: DXGI_FORMAT_B8G8R8A8_UNORM,
            alphaMode: D2D1_ALPHA_MODE_PREMULTIPLIED,
        },
        dpiX: 96.0,
        dpiY: 96.0,
    };
    unsafe {
        rt.CreateBitmap(
            D2D_SIZE_U { width, height },
            Some(bgra.as_ptr() as *const core::ffi::c_void),
            width * 4,
            &props,
        )
    }
}

pub fn fill_rounded(
    rt: &ID2D1RenderTarget,
    rect: D2D_RECT_F,
    radius: f32,
    brush: &ID2D1SolidColorBrush,
) {
    let rounded = D2D1_ROUNDED_RECT { rect, radiusX: radius, radiusY: radius };
    unsafe { rt.FillRoundedRectangle(&rounded, brush) };
}

pub fn stroke_rounded(
    rt: &ID2D1RenderTarget,
    rect: D2D_RECT_F,
    radius: f32,
    width: f32,
    brush: &ID2D1SolidColorBrush,
) {
    let rounded = D2D1_ROUNDED_RECT { rect, radiusX: radius, radiusY: radius };
    unsafe { rt.DrawRoundedRectangle(&rounded, brush, width, None) };
}

pub fn fill_rect(rt: &ID2D1RenderTarget, rect: D2D_RECT_F, brush: &ID2D1SolidColorBrush) {
    unsafe { rt.FillRectangle(&rect, brush) };
}

/// Draw a single-line or multi-line string inside `rect` (DIPs = pixels / dpi).
pub fn draw_text(
    rt: &ID2D1RenderTarget,
    text: &str,
    format: &IDWriteTextFormat,
    rect: D2D_RECT_F,
    brush: &ID2D1SolidColorBrush,
) {
    let units: Vec<u16> = text.encode_utf16().collect();
    unsafe {
        rt.DrawText(
            &units,
            format,
            &rect,
            brush,
            D2D1_DRAW_TEXT_OPTIONS_CLIP,
            DWRITE_MEASURING_MODE_NATURAL,
        );
    }
}

pub fn rect(left: f32, top: f32, right: f32, bottom: f32) -> D2D_RECT_F {
    D2D_RECT_F { left, top, right, bottom }
}

/// Local wall-clock snapshot used by the native clock prototype.
#[derive(Clone, Copy)]
pub struct LocalParts {
    pub year: u16,
    pub month: u16,
    pub day: u16,
    pub weekday: u16,
    pub hour: u16,
    pub minute: u16,
    pub second: u16,
    pub millis: u16,
}

pub fn local_parts() -> LocalParts {
    let st = unsafe { GetLocalTime() };
    LocalParts {
        year: st.wYear,
        month: st.wMonth,
        day: st.wDay,
        weekday: st.wDayOfWeek,
        hour: st.wHour,
        minute: st.wMinute,
        second: st.wSecond,
        millis: st.wMilliseconds,
    }
}

pub fn weekday_name(weekday: u16) -> &'static str {
    match weekday {
        0 => "Sunday",
        1 => "Monday",
        2 => "Tuesday",
        3 => "Wednesday",
        4 => "Thursday",
        5 => "Friday",
        _ => "Saturday",
    }
}

pub fn month_name(month: u16) -> &'static str {
    match month {
        1 => "January",
        2 => "February",
        3 => "March",
        4 => "April",
        5 => "May",
        6 => "June",
        7 => "July",
        8 => "August",
        9 => "September",
        10 => "October",
        11 => "November",
        _ => "December",
    }
}

impl LocalParts {
    pub fn time_text(&self, seconds: bool) -> String {
        if seconds {
            format!("{:02}:{:02}:{:02}", self.hour, self.minute, self.second)
        } else {
            format!("{:02}:{:02}", self.hour, self.minute)
        }
    }

    pub fn date_text(&self) -> String {
        format!(
            "{}, {} {} {}",
            weekday_name(self.weekday),
            self.day,
            month_name(self.month),
            self.year
        )
    }

    /// Milliseconds until the next visible clock tick (minute or second boundary).
    pub fn ms_to_next_tick(&self, seconds: bool) -> u32 {
        let ms = self.millis as u32;
        if seconds {
            (1000u32.saturating_sub(ms)).max(30)
        } else {
            let into_minute = (self.second as u32) * 1000 + ms;
            (60_000u32.saturating_sub(into_minute)).max(30)
        }
    }
}

/// Simple DIB icon extraction used by the native Dock prototype.
/// Returns premultiplied BGRA pixels (top-down) for a `size` x `size` icon.
pub fn load_icon_bgra(path: &str, size: u32) -> Option<Vec<u8>> {
    use windows::Win32::UI::Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON, SHGFI_SMALLICON};
    let path_w = wide(path);
    let mut info = SHFILEINFOW::default();
    let flags = SHGFI_ICON | SHGFI_LARGEICON;
    let ok = unsafe {
        SHGetFileInfoW(
            PCWSTR(path_w.as_ptr()),
            windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES(0),
            Some(&mut info as *mut _),
            std::mem::size_of::<SHFILEINFOW>() as u32,
            flags,
        )
    };
    if ok == 0 || info.hIcon.is_invalid() {
        // Some shell paths (e.g. virtual items) only resolve with the small icon flag.
        let mut info2 = SHFILEINFOW::default();
        let ok2 = unsafe {
            SHGetFileInfoW(
                PCWSTR(path_w.as_ptr()),
                windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES(0),
                Some(&mut info2 as *mut _),
                std::mem::size_of::<SHFILEINFOW>() as u32,
                SHGFI_ICON | SHGFI_SMALLICON,
            )
        };
        if ok2 == 0 || info2.hIcon.is_invalid() {
            return None;
        }
        let result = hicon_to_bgra(info2.hIcon, size);
        unsafe { let _ = DestroyIcon(info2.hIcon); }
        return result;
    }
    let result = hicon_to_bgra(info.hIcon, size);
    unsafe { let _ = DestroyIcon(info.hIcon); }
    result
}

fn hicon_to_bgra(hicon: HICON, size: u32) -> Option<Vec<u8>> {
    let pixels = unsafe {
        let screen_dc = GetDC(None);
        let mem_dc = CreateCompatibleDC(Some(screen_dc));
        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: size as i32,
                biHeight: -(size as i32),
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits: *mut core::ffi::c_void = std::ptr::null_mut();
        let dib = CreateDIBSection(Some(mem_dc), &bmi, DIB_RGB_COLORS, &mut bits, None, 0).ok();
        let Some(dib) = dib else {
            let _ = DeleteDC(mem_dc);
            ReleaseDC(None, screen_dc);
            return None;
        };
        let old = SelectObject(mem_dc, HGDIOBJ(dib.0));
        let _ = DrawIconEx(mem_dc, 0, 0, hicon, size as i32, size as i32, 0, None, DI_NORMAL);
        let mut out = vec![0u8; (size * size * 4) as usize];
        if !bits.is_null() {
            std::ptr::copy_nonoverlapping(bits as *const u8, out.as_mut_ptr(), out.len());
        }
        SelectObject(mem_dc, old);
        let _ = DeleteObject(HGDIOBJ(dib.0));
        let _ = DeleteDC(mem_dc);
        ReleaseDC(None, screen_dc);
        out
    };
    if pixels.iter().all(|&b| b == 0) { None } else { Some(pixels) }
}

/// Render a prototype scene into an off-screen Direct2D DC render target and
/// save it as a 32-bit BMP. Used for deterministic visual review while the
/// interactive desktop is locked or covered by other windows.
pub fn snapshot_bmp(
    factory: &ID2D1Factory,
    path: &str,
    width: u32,
    height: u32,
    draw: impl FnOnce(&ID2D1RenderTarget),
) -> Result<()> {
    let width = width.max(1);
    let height = height.max(1);
    unsafe {
        let screen = GetDC(None);
        let memdc = CreateCompatibleDC(Some(screen));
        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width as i32,
                biHeight: -(height as i32),
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits: *mut core::ffi::c_void = std::ptr::null_mut();
        let dib = CreateDIBSection(Some(memdc), &bmi, DIB_RGB_COLORS, &mut bits, None, 0)?;
        let old = SelectObject(memdc, HGDIOBJ(dib.0));
        let props = D2D1_RENDER_TARGET_PROPERTIES {
            r#type: D2D1_RENDER_TARGET_TYPE_DEFAULT,
            pixelFormat: D2D1_PIXEL_FORMAT {
                format: DXGI_FORMAT_B8G8R8A8_UNORM,
                alphaMode: D2D1_ALPHA_MODE_PREMULTIPLIED,
            },
            dpiX: 96.0,
            dpiY: 96.0,
            usage: D2D1_RENDER_TARGET_USAGE_NONE,
            minLevel: D2D1_FEATURE_LEVEL_DEFAULT,
        };
        let result = (|| -> Result<()> {
            let rt = factory.CreateDCRenderTarget(&props)?;
            let dc_rect = RECT { left: 0, top: 0, right: width as i32, bottom: height as i32 };
            rt.BindDC(memdc, &dc_rect)?;
            rt.BeginDraw();
            draw(&rt);
            rt.EndDraw(None, None)?;
            Ok(())
        })();
        let _ = SelectObject(memdc, old);

        if result.is_ok() && !bits.is_null() {
            let row_bytes = (width * 4) as usize;
            let src = std::slice::from_raw_parts(bits as *const u8, row_bytes * height as usize);
            let file_size = 54 + row_bytes * height as usize;
            let mut out = Vec::with_capacity(file_size);
            out.extend_from_slice(b"BM");
            out.extend_from_slice(&(file_size as u32).to_le_bytes());
            out.extend_from_slice(&0u32.to_le_bytes());
            out.extend_from_slice(&54u32.to_le_bytes());
            out.extend_from_slice(&40u32.to_le_bytes());
            out.extend_from_slice(&(width as i32).to_le_bytes());
            out.extend_from_slice(&(height as i32).to_le_bytes());
            out.extend_from_slice(&1u16.to_le_bytes());
            out.extend_from_slice(&32u16.to_le_bytes());
            out.extend_from_slice(&0u32.to_le_bytes());
            out.extend_from_slice(&((row_bytes * height as usize) as u32).to_le_bytes());
            out.extend_from_slice(&2835i32.to_le_bytes());
            out.extend_from_slice(&2835i32.to_le_bytes());
            out.extend_from_slice(&0u32.to_le_bytes());
            out.extend_from_slice(&0u32.to_le_bytes());
            // DIB is top-down; BMP stores rows bottom-up.
            for y in (0..height as usize).rev() {
                out.extend_from_slice(&src[y * row_bytes..(y + 1) * row_bytes]);
            }
            std::fs::write(path, out).map_err(|e| Error::from(e))?;
        }
        let _ = DeleteObject(HGDIOBJ(dib.0));
        let _ = DeleteDC(memdc);
        ReleaseDC(None, screen);
        result
    }
}

/// Quit helper for automated trials: `--exit-after <seconds>` posts WM_CLOSE.
pub struct ExitAfter {
    pub seconds: u64,
}

pub fn parse_exit_after() -> Option<u64> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut i = 0;
    while i < args.len() {
        if args[i] == "--exit-after" {
            if let Some(v) = args.get(i + 1).and_then(|s| s.parse::<u64>().ok()) {
                return Some(v);
            }
        }
        i += 1;
    }
    None
}

pub fn arg_value(flag: &str) -> Option<String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut i = 0;
    while i < args.len() {
        if args[i] == flag {
            return args.get(i + 1).cloned();
        }
        i += 1;
    }
    None
}
