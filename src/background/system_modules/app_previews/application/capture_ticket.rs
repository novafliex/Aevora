/// Native handles can be reused while a delayed capture is in flight. Include
/// both the process-scoped identity and a registration generation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub(super) struct CaptureTicket<I> {
    pub hwnd: isize,
    pub identity: I,
    pub generation: u64,
}

impl<I: PartialEq> CaptureTicket<I> {
    pub(super) fn matches(&self, other: &Self) -> bool {
        self == other
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_late_capture_cannot_publish_into_a_reused_handle_or_registration() {
        let old = CaptureTicket {
            hwnd: 10,
            identity: 100,
            generation: 1,
        };
        let new_process = CaptureTicket {
            hwnd: 10,
            identity: 101,
            generation: 2,
        };
        let same_process_new_registration = CaptureTicket {
            hwnd: 10,
            identity: 100,
            generation: 3,
        };
        assert!(old.matches(&old));
        assert!(!old.matches(&new_process));
        assert!(!old.matches(&same_process_new_registration));
    }
}
