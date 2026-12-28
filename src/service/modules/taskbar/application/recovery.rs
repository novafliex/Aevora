use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Recovery {
    pub original: u32,
    pub applied: u32,
}

impl Recovery {
    pub(super) fn valid(&self) -> bool {
        self.original <= 3 && matches!(self.applied, 1 | 3)
    }

    /// User changes to a different current state must not be overwritten.
    pub(super) fn restore_to(self, current: u32) -> Option<u32> {
        (self.valid() && current == self.applied && current != self.original)
            .then_some(self.original)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restore_only_the_state_aevora_applied() {
        let record = Recovery {
            original: 2,
            applied: 1,
        };
        assert_eq!(record.restore_to(1), Some(2));
        assert_eq!(record.restore_to(0), None);
        assert_eq!(record.restore_to(2), None);
        assert!(
            !Recovery {
                original: 4,
                applied: 1
            }
            .valid()
        );
        assert_eq!(
            Recovery {
                original: 3,
                applied: 3
            }
            .restore_to(3),
            None
        );
    }
}
