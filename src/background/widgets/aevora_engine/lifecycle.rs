//! Generation-tagged lifecycle reducer for native widget hosts.
//! Added by Fliex's Aevora project, 2026-12-21.
//! SPDX-License-Identifier: AGPL-3.0-or-later

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Visibility {
    Visible,
    PartiallyOccluded,
    FullyOccluded,
    Hidden,
    Fullscreen,
    Locked,
    Suspended,
}

#[cfg(test)]
impl Visibility {
    fn can_render(self) -> bool {
        matches!(self, Self::Visible | Self::PartiallyOccluded)
    }

    fn can_keep_hidden(self) -> bool {
        matches!(self, Self::Hidden | Self::FullyOccluded)
    }
}

#[cfg(test)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RuntimeState {
    Disabled,
    Dormant,
    Creating,
    Active,
    Hidden,
    Suspended,
    Destroying,
    Failed,
}

/// Host operations are generation-scoped. A host must ignore old generation
/// visibility requests, make destruction idempotent, and report destruction only
/// once pending creation and all resources of that generation are disposed.
#[cfg(test)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostEffect {
    Create(u64),
    Show(u64),
    Hide(u64),
    Suspend(u64),
    Destroy(u64),
}

#[cfg(test)]
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstanceLifecycle {
    state: RuntimeState,
    desired_enabled: bool,
    visibility: Visibility,
    generation: u64,
    /// Once a creation or runtime failure occurs, only a retry or explicit
    /// disable/enable can resume. Visibility changes cannot cause a retry storm.
    failed: bool,
}

#[cfg(test)]
impl InstanceLifecycle {
    pub fn new() -> Self {
        Self {
            state: RuntimeState::Disabled,
            desired_enabled: false,
            visibility: Visibility::Hidden,
            generation: 0,
            failed: false,
        }
    }

    pub fn state(&self) -> RuntimeState {
        self.state
    }

    pub fn generation(&self) -> u64 {
        self.generation
    }

    pub fn set_enabled(&mut self, enabled: bool) -> Vec<HostEffect> {
        if self.desired_enabled != enabled {
            self.failed = false;
        }
        self.desired_enabled = enabled;
        self.reconcile()
    }

    pub fn set_visibility(&mut self, visibility: Visibility) -> Vec<HostEffect> {
        self.visibility = visibility;
        self.reconcile()
    }

    pub fn ready(&mut self, generation: u64) -> Vec<HostEffect> {
        if generation != self.generation {
            // A canceled or superseded asynchronous create may complete late.
            // It must not leave an orphan window or replace the current instance.
            return vec![HostEffect::Destroy(generation)];
        }
        match self.state {
            RuntimeState::Creating => {
                self.state = RuntimeState::Active;
                let mut effects = self.reconcile();
                if self.state == RuntimeState::Active {
                    // Creation deliberately starts hidden. Only the reducer
                    // grants display after checking the latest visibility state.
                    effects.push(HostEffect::Show(generation));
                }
                effects
            }
            RuntimeState::Destroying
            | RuntimeState::Disabled
            | RuntimeState::Dormant
            | RuntimeState::Failed => {
                vec![HostEffect::Destroy(generation)]
            }
            _ => Vec::new(), // Duplicate readiness for this live resource.
        }
    }

    /// Creation can fail after allocating partial resources. The host must
    /// clean those up through Destroy before acknowledging completion.
    pub fn failed(&mut self, generation: u64) -> Vec<HostEffect> {
        if generation != self.generation
            || !matches!(
                self.state,
                RuntimeState::Creating
                    | RuntimeState::Active
                    | RuntimeState::Hidden
                    | RuntimeState::Suspended
            )
        {
            return Vec::new();
        }
        self.failed = true;
        self.state = RuntimeState::Destroying;
        vec![HostEffect::Destroy(generation)]
    }

    pub fn destroyed(&mut self, generation: u64) -> Vec<HostEffect> {
        if generation != self.generation || self.state != RuntimeState::Destroying {
            return Vec::new();
        }
        self.state = RuntimeState::Dormant;
        self.reconcile()
    }

    /// Reclaim hidden or suspended resources on a host-chosen low-frequency
    /// deadline. This reducer does not create or own any background timer.
    pub fn reclaim_hidden(&mut self) -> Vec<HostEffect> {
        if matches!(self.state, RuntimeState::Hidden | RuntimeState::Suspended) {
            self.state = RuntimeState::Destroying;
            return vec![HostEffect::Destroy(self.generation)];
        }
        Vec::new()
    }

    pub fn retry(&mut self) -> Vec<HostEffect> {
        self.failed = false;
        self.reconcile()
    }

    fn reconcile(&mut self) -> Vec<HostEffect> {
        match self.state {
            RuntimeState::Destroying => return Vec::new(),
            RuntimeState::Creating => {
                if !self.desired_enabled {
                    self.state = RuntimeState::Destroying;
                    return vec![HostEffect::Destroy(self.generation)];
                }
                return Vec::new();
            }
            RuntimeState::Active | RuntimeState::Hidden | RuntimeState::Suspended => {
                if !self.desired_enabled {
                    self.state = RuntimeState::Destroying;
                    return vec![HostEffect::Destroy(self.generation)];
                }
                let desired = if self.visibility.can_render() {
                    RuntimeState::Active
                } else if self.visibility.can_keep_hidden() {
                    RuntimeState::Hidden
                } else {
                    RuntimeState::Suspended
                };
                if self.state == desired {
                    return Vec::new();
                }
                self.state = desired;
                return vec![match desired {
                    RuntimeState::Active => HostEffect::Show(self.generation),
                    RuntimeState::Hidden => HostEffect::Hide(self.generation),
                    RuntimeState::Suspended => HostEffect::Suspend(self.generation),
                    _ => unreachable!(),
                }];
            }
            RuntimeState::Disabled | RuntimeState::Dormant | RuntimeState::Failed => {}
        }
        if !self.desired_enabled {
            self.state = RuntimeState::Disabled;
        } else if self.failed {
            self.state = RuntimeState::Failed;
        } else if self.visibility.can_render() {
            // Never reuse an old generation; fail closed on exhaustion.
            let Some(next_generation) = self.generation.checked_add(1) else {
                self.failed = true;
                self.state = RuntimeState::Failed;
                return Vec::new();
            };
            self.generation = next_generation;
            self.state = RuntimeState::Creating;
            return vec![HostEffect::Create(self.generation)];
        } else {
            self.state = RuntimeState::Dormant;
        }
        Vec::new()
    }
}

#[cfg(test)]
impl Default for InstanceLifecycle {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn disabled_or_hidden_before_activation_allocates_nothing() {
        let mut instance = InstanceLifecycle::new();
        assert!(instance.set_visibility(Visibility::Visible).is_empty());
        assert!(instance.set_visibility(Visibility::Hidden).is_empty());
        assert!(instance.set_enabled(true).is_empty());
        assert_eq!(instance.state(), RuntimeState::Dormant);
        assert_eq!(
            instance.set_visibility(Visibility::Visible),
            vec![HostEffect::Create(1)]
        );
        assert_eq!(instance.ready(1), vec![HostEffect::Show(1)]);
    }

    #[test]
    fn hide_suspend_reclaim_resume_and_disable_are_generation_scoped() {
        let mut instance = InstanceLifecycle::new();
        instance.set_enabled(true);
        instance.set_visibility(Visibility::Visible);
        instance.ready(1);
        assert_eq!(
            instance.set_visibility(Visibility::Hidden),
            vec![HostEffect::Hide(1)]
        );
        assert_eq!(
            instance.set_visibility(Visibility::Locked),
            vec![HostEffect::Suspend(1)]
        );
        assert!(instance.set_visibility(Visibility::Locked).is_empty());
        assert_eq!(instance.reclaim_hidden(), vec![HostEffect::Destroy(1)]);
        assert!(instance.set_visibility(Visibility::Visible).is_empty());
        assert_eq!(instance.destroyed(1), vec![HostEffect::Create(2)]);
        assert_eq!(instance.ready(2), vec![HostEffect::Show(2)]);
        assert_eq!(instance.set_enabled(false), vec![HostEffect::Destroy(2)]);
        assert!(instance.destroyed(2).is_empty());
        assert_eq!(instance.state(), RuntimeState::Disabled);
    }

    #[test]
    fn delayed_creation_cannot_overwrite_new_generation_and_failed_retries_are_explicit() {
        let mut instance = InstanceLifecycle::new();
        instance.set_visibility(Visibility::Visible);
        assert_eq!(instance.set_enabled(true), vec![HostEffect::Create(1)]);
        assert_eq!(instance.set_enabled(false), vec![HostEffect::Destroy(1)]);
        assert!(instance.set_enabled(true).is_empty());
        assert_eq!(instance.ready(1), vec![HostEffect::Destroy(1)]);
        assert_eq!(instance.destroyed(1), vec![HostEffect::Create(2)]);
        assert_eq!(instance.ready(1), vec![HostEffect::Destroy(1)]);
        assert_eq!(instance.failed(2), vec![HostEffect::Destroy(2)]);
        assert!(instance.destroyed(2).is_empty());
        assert_eq!(instance.state(), RuntimeState::Failed);
        assert!(instance.set_visibility(Visibility::Hidden).is_empty());
        assert!(instance.set_visibility(Visibility::Visible).is_empty());
        assert_eq!(instance.retry(), vec![HostEffect::Create(3)]);
    }

    #[test]
    fn hidden_while_creating_never_shows_resource() {
        let mut instance = InstanceLifecycle::new();
        instance.set_visibility(Visibility::Visible);
        instance.set_enabled(true);
        instance.set_visibility(Visibility::Fullscreen);
        assert_eq!(instance.ready(1), vec![HostEffect::Suspend(1)]);
        assert_eq!(instance.state(), RuntimeState::Suspended);
    }
}
