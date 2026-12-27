use log::LevelFilter;

/// Local production builds should not serialize every high-frequency IPC
/// request or hotkey into a log file. Explicit diagnostics remain opt-in.
pub(super) fn service_log_level(override_value: Option<&str>, local: bool) -> LevelFilter {
    override_value
        .and_then(|value| value.parse().ok())
        .unwrap_or(if local {
            LevelFilter::Info
        } else {
            LevelFilter::Trace
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_build_defaults_to_info_and_diagnostics_are_opt_in() {
        assert_eq!(service_log_level(None, true), LevelFilter::Info);
        assert_eq!(service_log_level(Some("trace"), true), LevelFilter::Trace);
        assert_eq!(service_log_level(Some("invalid"), true), LevelFilter::Info);
        assert_eq!(service_log_level(None, false), LevelFilter::Trace);
    }
}
