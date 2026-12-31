//! Native clock component model (Classic wallpaper-direct visual semantics).
//!
//! Phase 5 migration: this renders the new `@aevora/clock` native component with
//! the Classic clock's transparent, card-less layout (Segoe UI Variable Display
//! weight 720, date line with red accent bar). The legacy `@local/fliex-clock`
//! WebView component, its settings and state remain untouched unless explicitly
//! suppressed by the transition layer while an enabled native clock instance exists.

use serde_json::{Map, Value};

use crate::widgets::aevora_engine::{LayoutDocument, LayoutRect};

// Nominal logical rectangle at 150% on the 2560 x 1440 reference desktop.
pub(crate) const SIGNATURE_RECT: LayoutRect = LayoutRect {
    x: 103,
    y: 121,
    w: 394,
    h: 116,
};

pub const NATIVE_CLOCK_COMPONENT: &str = "@aevora/clock";
pub const LEGACY_CLOCK_WIDGET: &str = "@local/fliex-clock";

#[derive(Debug, Clone, PartialEq)]
pub struct ClockSettings {
    pub show_seconds: bool,
    pub show_date: bool,
    pub show_accent: bool,
    pub use_24h: bool,
    /// 0 = left, 1 = center, 2 = right
    pub alignment: u8,
    pub time_weight: u16,
    pub font_family: String,
    pub date_format: String,
    /// `auto`, `zh` or `en`
    pub date_language: String,
    /// Logical (96-DPI) pixel sizes, matching the Classic CSS before scale.
    pub time_size: f32,
    pub date_size: f32,
    pub time_color: [f32; 4],
    pub date_color: [f32; 4],
    pub accent_color: [f32; 4],
    pub background_color: [f32; 4],
}

impl Default for ClockSettings {
    fn default() -> Self {
        Self {
            show_seconds: false,
            show_date: true,
            show_accent: false,
            use_24h: true,
            alignment: 0,
            time_weight: 650,
            font_family: "Segoe UI Variable Display".into(),
            date_format: "EEEE, d MMMM yyyy".into(),
            date_language: "en-GB".into(),
            time_size: 56.0,
            date_size: 14.0,
            time_color: [0.98, 0.973, 0.961, 1.0], // #faf8f5 (Classic body color)
            date_color: [0.98, 0.973, 0.961, 1.0],
            background_color: [0., 0., 0., 1.],
            accent_color: [0.929, 0.149, 0.22, 1.0], // #ed2638 (Classic date border)
        }
    }
}

fn sanitize_font_family(value: &str) -> String {
    let cleaned: String = value
        .trim()
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || matches!(ch, ' ' | '-' | '_'))
        .take(80)
        .collect();
    let cleaned = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    if cleaned.is_empty() {
        "Segoe UI Variable Display".into()
    } else {
        cleaned
    }
}

impl ClockSettings {
    pub fn from_map(map: &Map<String, Value>) -> Self {
        let mut out = Self::default();
        if let Some(v) = map.get("showSeconds").and_then(Value::as_bool) {
            out.show_seconds = v;
        }
        if let Some(v) = map.get("showDate").and_then(Value::as_bool) {
            out.show_date = v;
        }
        if let Some(v) = map.get("showAccent").and_then(Value::as_bool) {
            out.show_accent = v;
        }
        if let Some(v) = map.get("use24Hour").and_then(Value::as_bool) {
            out.use_24h = v;
        }
        if let Some(v) = map.get("alignment").and_then(Value::as_str) {
            out.alignment = match v.trim().to_ascii_lowercase().as_str() {
                "center" => 1,
                "right" => 2,
                _ => 0,
            };
        }
        if let Some(v) = map.get("timeWeight").and_then(Value::as_u64) {
            out.time_weight = (v as u16).clamp(100, 900);
        }
        if let Some(v) = map.get("fontFamily").and_then(Value::as_str) {
            out.font_family = sanitize_font_family(v);
        }
        if let Some(v) = map.get("dateFormat").and_then(Value::as_str) {
            out.date_format = v.trim().chars().take(64).collect();
        }
        if let Some(v) = map.get("dateLanguage").and_then(Value::as_str) {
            out.date_language = match v.trim().to_ascii_lowercase().as_str() {
                "zh" | "zh-cn" | "zh-hans" => "zh".into(),
                "en" | "en-gb" | "en-us" => "en".into(),
                _ => "auto".into(),
            };
        }
        if let Some(v) = map.get("timeSize").and_then(Value::as_f64) {
            out.time_size = (v as f32).clamp(24.0, 240.0);
        }
        if let Some(v) = map.get("dateSize").and_then(Value::as_f64) {
            out.date_size = (v as f32).clamp(10.0, 72.0);
        }
        if let Some(v) = map.get("timeColor").and_then(Value::as_str) {
            out.time_color = super::graphics::parse_hex_color(v).unwrap_or(out.time_color);
        }
        if let Some(v) = map.get("dateColor").and_then(Value::as_str) {
            out.date_color = super::graphics::parse_hex_color(v).unwrap_or(out.date_color);
        }
        if let Some(v) = map.get("backgroundColor").and_then(Value::as_str) {
            out.background_color =
                super::graphics::parse_hex_color(v).unwrap_or(out.background_color);
        }
        if let Some(v) = map.get("accentColor").and_then(Value::as_str) {
            out.accent_color = super::graphics::parse_hex_color(v).unwrap_or(out.accent_color);
        }
        out
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct ClockSpec {
    pub instance_id: String,
    pub rect: LayoutRect,
    pub settings: ClockSettings,
}

/// Extract enabled native clock instances from the active layout.
/// New components are disabled by default; disabled/legacy/unknown entries are ignored.
pub fn extract_specs(document: &LayoutDocument) -> Vec<ClockSpec> {
    let mut specs = Vec::new();
    let Ok(layout) = document.active() else {
        return specs;
    };
    for zone in &layout.zones {
        for item in &zone.items {
            if item.component != NATIVE_CLOCK_COMPONENT || !item.enabled {
                continue;
            }
            if item.rect.w <= 0 || item.rect.h <= 0 {
                continue;
            }
            let mut settings = ClockSettings::from_map(&item.settings);
            // Signature uses reference pixels. Keep explicit sizes and Classic defaults.
            if item.rect == SIGNATURE_RECT {
                if !item.settings.contains_key("timeSize") {
                    settings.time_size = 100.0;
                }
                if !item.settings.contains_key("dateSize") {
                    settings.date_size = 26.0;
                }
            }
            specs.push(ClockSpec {
                instance_id: item.instance_id.clone(),
                rect: item.rect,
                settings,
            });
        }
    }
    specs.sort_by(|a, b| a.instance_id.cmp(&b.instance_id));
    specs
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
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
    let st = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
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

impl LocalParts {
    pub fn time_text(&self, settings: &ClockSettings) -> String {
        let hour = if settings.use_24h {
            self.hour
        } else {
            match self.hour % 12 {
                0 => 12,
                h => h,
            }
        };
        if settings.show_seconds {
            format!("{hour:02}:{:02}:{:02}", self.minute, self.second)
        } else {
            format!("{hour:02}:{:02}", self.minute)
        }
    }

    /// Same en-GB style used by the Classic `@local/fliex-clock` widget.
    #[cfg(test)]
    pub fn date_text(&self) -> String {
        format!(
            "{}, {} {} {}",
            weekday_name(self.weekday),
            self.day,
            month_name(self.month),
            self.year
        )
    }

    /// Formats date tokens once, longest first. YYYY/YY and yyyy/yy/y are
    /// supported, as are month, day and weekday tokens. Use [text] for literals;
    /// an empty format selects the language-specific default.
    pub fn date_text_with(&self, settings: &ClockSettings, locale: &str) -> String {
        let chinese = match settings.date_language.to_ascii_lowercase().as_str() {
            "zh" | "zh-cn" | "zh-hans" => true,
            "en" | "en-gb" | "en-us" => false,
            _ => locale.to_ascii_lowercase().starts_with("zh"),
        };
        let format = if settings.date_format.trim().is_empty() {
            if chinese {
                "M月D日 dddd"
            } else {
                "EEEE, d MMMM yyyy"
            }
        } else {
            settings.date_format.as_str()
        };
        // Scan the original format once, longest token first. Square brackets
        // delimit literal text, as in common date-format configuration syntax.
        let tokens: [(&str, String); 20] = [
            ("YYYY", format!("{:04}", self.year)),
            ("yyyy", format!("{:04}", self.year)),
            ("MMMM", month_name_locale(self.month, chinese, false)),
            ("DDDD", weekday_name_locale(self.weekday, chinese, false)),
            ("dddd", weekday_name_locale(self.weekday, chinese, false)),
            ("EEEE", weekday_name_locale(self.weekday, chinese, false)),
            ("MMM", month_name_locale(self.month, chinese, true)),
            ("DDD", weekday_name_locale(self.weekday, chinese, true)),
            ("ddd", weekday_name_locale(self.weekday, chinese, true)),
            ("EEE", weekday_name_locale(self.weekday, chinese, true)),
            ("YY", format!("{:02}", self.year % 100)),
            ("yy", format!("{:02}", self.year % 100)),
            ("MM", format!("{:02}", self.month)),
            ("DD", format!("{:02}", self.day)),
            ("dd", format!("{:02}", self.day)),
            ("y", self.year.to_string()),
            ("M", self.month.to_string()),
            ("D", self.day.to_string()),
            ("d", self.day.to_string()),
            ("E", weekday_name_locale(self.weekday, chinese, false)),
        ];
        let mut output = String::new();
        let mut remaining = format;
        while !remaining.is_empty() {
            if let Some(literal) = remaining.strip_prefix('[')
                && let Some(end) = literal.find(']')
            {
                output.push_str(&literal[..end]);
                remaining = &literal[end + 1..];
                continue;
            }
            // Treat an ASCII word as literal when it cannot be fully parsed as
            // date tokens. This leaves ordinary words intact while allowing
            // compact formats such as yyyyMMdd and legacy adjacent tokens.
            if remaining.as_bytes()[0].is_ascii_alphabetic() {
                let end = remaining
                    .bytes()
                    .take_while(u8::is_ascii_alphabetic)
                    .count();
                let word = &remaining[..end];
                let mut probe = word;
                while !probe.is_empty() {
                    if let Some((token, _)) =
                        tokens.iter().find(|(token, _)| probe.starts_with(token))
                    {
                        probe = &probe[token.len()..];
                    } else {
                        output.push_str(word);
                        remaining = &remaining[end..];
                        break;
                    }
                }
                if !probe.is_empty() {
                    continue;
                }
            }
            if let Some((token, value)) = tokens
                .iter()
                .find(|(token, _)| remaining.starts_with(token))
            {
                output.push_str(value);
                remaining = &remaining[token.len()..];
            } else {
                let ch = remaining.chars().next().unwrap();
                output.push(ch);
                remaining = &remaining[ch.len_utf8()..];
            }
        }
        output
    }

    pub fn ms_to_next_tick(&self, show_seconds: bool) -> u32 {
        let ms = self.millis as u32;
        if show_seconds {
            1000u32.saturating_sub(ms).max(30)
        } else {
            let into_minute = self.second as u32 * 1000 + ms;
            60_000u32.saturating_sub(into_minute).max(30)
        }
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

fn weekday_name_locale(weekday: u16, chinese: bool, short: bool) -> String {
    if !chinese {
        return if short {
            match weekday_name(weekday) {
                "Sunday" => "Sun",
                "Monday" => "Mon",
                "Tuesday" => "Tue",
                "Wednesday" => "Wed",
                "Thursday" => "Thu",
                "Friday" => "Fri",
                _ => "Sat",
            }
            .into()
        } else {
            weekday_name(weekday).into()
        };
    }
    let long = [
        "星期日",
        "星期一",
        "星期二",
        "星期三",
        "星期四",
        "星期五",
        "星期六",
    ];
    let short_names = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    let index = (weekday as usize).min(6);
    if short {
        short_names[index]
    } else {
        long[index]
    }
    .into()
}

fn month_name_locale(month: u16, chinese: bool, short: bool) -> String {
    if chinese {
        return format!("{}月", month.clamp(1, 12));
    }
    let name = month_name(month);
    if short {
        name[..3].to_string()
    } else {
        name.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn rect() -> LayoutRect {
        LayoutRect {
            x: 104,
            y: 120,
            w: 391,
            h: 118,
        }
    }

    #[test]
    fn clock_settings_defaults_and_parses_supported_fields() {
        let defaults = ClockSettings::default();
        assert!(!defaults.show_seconds);
        assert!(defaults.show_date);
        assert!(defaults.use_24h);

        let mut map = Map::new();
        map.insert("showSeconds".into(), json!(true));
        map.insert("showDate".into(), json!(false));
        map.insert("use24Hour".into(), json!(false));
        map.insert("showAccent".into(), json!(false));
        map.insert("alignment".into(), json!("center"));
        map.insert("timeWeight".into(), json!(600));
        map.insert("fontFamily".into(), json!("Segoe UI; bad{}"));
        map.insert("dateFormat".into(), json!("YYYY-MM-DD"));
        map.insert("dateLanguage".into(), json!("zh"));
        map.insert("timeSize".into(), json!(100));
        map.insert("timeColor".into(), json!("#112233"));
        let parsed = ClockSettings::from_map(&map);
        assert!(parsed.show_seconds);
        assert!(!parsed.show_date);
        assert!(!parsed.use_24h);
        assert!(!parsed.show_accent);
        assert_eq!(parsed.alignment, 1);
        assert_eq!(parsed.time_weight, 600);
        assert_eq!(parsed.font_family, "Segoe UI bad");
        assert_eq!(parsed.date_format, "YYYY-MM-DD");
        assert_eq!(parsed.date_language, "zh");
        assert_eq!(parsed.time_size, 100.0);
        assert_eq!(
            parsed.time_color,
            [
                0x11 as f32 / 255.0,
                0x22 as f32 / 255.0,
                0x33 as f32 / 255.0,
                1.0
            ]
        );
    }

    #[test]
    fn signature_date_keeps_english_on_chinese_windows() {
        let doc = crate::widgets::aevora_engine_service::signature_document();
        let specs = extract_specs(&doc);
        let parts = LocalParts {
            year: 2026,
            month: 12,
            day: 20,
            weekday: 0,
            hour: 22,
            minute: 48,
            second: 0,
            millis: 0,
        };
        assert_eq!(
            parts.date_text_with(&specs[0].settings, "zh-CN"),
            "Sunday, 20 December 2026"
        );
    }

    #[test]
    fn date_format_and_language_are_real() {
        let parts = LocalParts {
            year: 2026,
            month: 12,
            day: 28,
            weekday: 1,
            hour: 9,
            minute: 41,
            second: 5,
            millis: 0,
        };
        let mut settings = ClockSettings::default();
        assert_eq!(
            parts.date_text_with(&settings, "en-US"),
            "Monday, 28 December 2026"
        );
        settings.date_language = "zh".into();
        settings.date_format.clear();
        assert_eq!(parts.date_text_with(&settings, "en-US"), "12月28日 星期一");
        settings.date_format = "YYYY-MM-DD ddd".into();
        assert_eq!(parts.date_text_with(&settings, "zh-CN"), "2026-12-28 周一");
        settings.date_language = "en".into();
        settings.date_format = "DD/MM/YYYY ddd".into();
        assert_eq!(parts.date_text_with(&settings, "zh-CN"), "28/12/2026 Mon");
    }

    #[test]
    fn date_tokens_are_single_pass_and_preserve_literals() {
        let mut parts = LocalParts {
            year: 2026,
            month: 12,
            day: 30,
            weekday: 3,
            hour: 0,
            minute: 0,
            second: 0,
            millis: 0,
        };
        let mut settings = ClockSettings::default();
        assert_eq!(
            parts.date_text_with(&settings, "en-US"),
            "Wednesday, 30 December 2026"
        );
        settings.date_format = "yyyy yy y YYYY YY | EEEE EEE d dd | MMMM MMM MM M | [Today]".into();
        assert_eq!(
            parts.date_text_with(&settings, "en"),
            "2026 26 2026 2026 26 | Wednesday Wed 30 30 | December Dec 12 12 | Today"
        );
        settings.date_format = "Today is yyyyMMdd and [day]".into();
        assert_eq!(
            parts.date_text_with(&settings, "en"),
            "Today is 20261230 and day"
        );
        parts.year = 2000;
        parts.month = 1;
        parts.day = 1;
        parts.weekday = 6;
        settings.date_format = "yyyy-yy-y MM M dd d DDDD DDD dddd ddd".into();
        assert_eq!(
            parts.date_text_with(&settings, "en"),
            "2000-00-2000 01 1 01 1 Saturday Sat Saturday Sat"
        );
        parts.year = 1999;
        assert_eq!(
            parts.date_text_with(&settings, "en"),
            "1999-99-1999 01 1 01 1 Saturday Sat Saturday Sat"
        );
    }

    #[test]
    fn local_parts_formats_24h_and_seconds() {
        let parts = LocalParts {
            year: 2026,
            month: 12,
            day: 21,
            weekday: 1,
            hour: 14,
            minute: 5,
            second: 9,
            millis: 500,
        };
        let mut s = ClockSettings::default();
        assert_eq!(parts.time_text(&s), "14:05");
        assert_eq!(parts.date_text(), "Monday, 21 December 2026");
        s.show_seconds = true;
        assert_eq!(parts.time_text(&s), "14:05:09");
        s.use_24h = false;
        let noon = LocalParts { hour: 0, ..parts };
        assert_eq!(noon.time_text(&s), "12:05:09");
    }

    #[test]
    fn extract_specs_only_returns_enabled_native_clock_instances() {
        // Build a minimal layout document through the public decode path.
        let doc_json = json!({
            "version": 1,
            "revision": 0,
            "activeLayoutId": "aevora-classic",
            "layouts": [{
                "id": "aevora-classic",
                "name": "Aevora Classic",
                "builtin": true,
                "locked": true,
                "zones": [{
                    "id": "desktop",
                    "monitors": ["*"],
                    "items": [
                        { "instanceId": "clock-native", "component": "@aevora/clock", "enabled": true, "rect": { "x": 104, "y": 120, "w": 391, "h": 118 } },
                        { "instanceId": "clock-off", "component": "@aevora/clock", "enabled": false, "rect": { "x": 104, "y": 120, "w": 391, "h": 118 } },
                        { "instanceId": "legacy", "component": "@local/fliex-clock", "enabled": true, "rect": { "x": 104, "y": 120, "w": 391, "h": 118 } }
                    ]
                }]
            }],
            "components": {}
        });
        let doc =
            LayoutDocument::decode(doc_json.to_string().as_bytes()).expect("valid layout fixture");
        let specs = extract_specs(&doc);
        assert_eq!(specs.len(), 1);
        assert_eq!(specs[0].instance_id, "clock-native");
        assert_eq!(specs[0].rect, rect());
    }

    #[test]
    fn signature_sizes_respect_explicit_settings() {
        let mut doc = crate::widgets::aevora_engine_service::signature_document();
        let spec = extract_specs(&doc).remove(0);
        assert_eq!(
            (spec.settings.time_size, spec.settings.date_size),
            (100.0, 26.0)
        );
        for item in doc
            .layouts
            .iter_mut()
            .flat_map(|layout| &mut layout.zones)
            .flat_map(|zone| &mut zone.items)
        {
            if item.rect == SIGNATURE_RECT {
                item.settings
                    .insert("timeSize".into(), serde_json::json!(88));
            }
        }
        let spec = extract_specs(&doc).remove(0);
        assert_eq!(
            (spec.settings.time_size, spec.settings.date_size),
            (88.0, 26.0)
        );
    }
}
