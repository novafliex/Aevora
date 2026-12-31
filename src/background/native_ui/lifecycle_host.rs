//! Protocol: generation-scoped creation/destroy bookkeeping for the native
//! clock host. Pure host-side logic (no OS calls), unit-tested without GUI.
//! The GUI message loop in `host.rs` enforces the same rules for real windows.
//!
//! Agreement with the Widget Engine owner (`aevora_engine`):
//! - the reducer's `HostEffect`s become discrete host actions;
//! - a window is created **hidden**; `Show(generation_id)` is only requested for the live
//!   generation while the reducer is `Active`;
//! - `Destroy(generation_id)` is idempotent and is acknowledged only after the window and
//!   its render resources were released (`ack_destroyed`);
//! - stale generation effects are ignored (a late `ready` for an old pod never
//!   produces a show).

use std::collections::{HashMap, VecDeque};

use crate::widgets::aevora_engine::{HostEffect, InstanceLifecycle, RuntimeState, Visibility};

/// What the GUI thread must perform for one pod instance.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HostAction {
    /// Build the window/resources for this generation; keep it hidden.
    CreateWindow {
        instance_id: String,
        generation: u64,
    },
    ShowWindow {
        instance_id: String,
        generation: u64,
    },
    HideWindow {
        instance_id: String,
        generation: u64,
    },
    Suspend {
        instance_id: String,
        generation: u64,
    },
    DestroyWindow {
        instance_id: String,
        generation: u64,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HostPod {
    pub instance_id: String,
    lifecycle: InstanceLifecycle,
    /// Generation whose window is currently allocated (created, ready or
    /// pending destroy). `None` when no window exists.
    window_generation: Option<u64>,
    /// True while a `DestroyWindow` for `window_generation` is queued/running.
    destroy_pending: bool,
    visibility: Visibility,
    enabled: bool,
}

impl HostPod {
    pub fn new(instance_id: impl Into<String>) -> Self {
        Self {
            instance_id: instance_id.into(),
            lifecycle: InstanceLifecycle::new(),
            window_generation: None,
            destroy_pending: false,
            visibility: Visibility::Hidden,
            enabled: false,
        }
    }

    pub fn state(&self) -> RuntimeState {
        self.lifecycle.state()
    }

    pub fn generation(&self) -> u64 {
        self.lifecycle.generation()
    }

    pub fn window_generation(&self) -> Option<u64> {
        self.window_generation
    }

    pub fn visibility(&self) -> Visibility {
        self.visibility
    }

    pub fn enabled(&self) -> bool {
        self.enabled
    }

    pub fn destroy_pending(&self) -> bool {
        self.destroy_pending
    }

    fn translate_effects(&mut self, effects: Vec<HostEffect>, out: &mut VecDeque<HostAction>) {
        for effect in effects {
            match effect {
                HostEffect::Create(generation_id) => {
                    // Never keep two live windows for one instance.
                    if let Some(old) = self.window_generation
                        && old != generation_id
                    {
                        out.push_back(HostAction::DestroyWindow {
                            instance_id: self.instance_id.clone(),
                            generation: old,
                        });
                    }
                    self.window_generation = Some(generation_id);
                    self.destroy_pending = false;
                    out.push_back(HostAction::CreateWindow {
                        instance_id: self.instance_id.clone(),
                        generation: generation_id,
                    });
                }
                HostEffect::Show(generation_id) => {
                    if self.window_generation == Some(generation_id)
                        && !self.destroy_pending
                        && self.lifecycle.state() == RuntimeState::Active
                    {
                        out.push_back(HostAction::ShowWindow {
                            instance_id: self.instance_id.clone(),
                            generation: generation_id,
                        });
                    }
                }
                HostEffect::Hide(generation_id) => {
                    if self.window_generation == Some(generation_id) && !self.destroy_pending {
                        out.push_back(HostAction::HideWindow {
                            instance_id: self.instance_id.clone(),
                            generation: generation_id,
                        });
                    }
                }
                HostEffect::Suspend(generation_id) => {
                    if self.window_generation == Some(generation_id) && !self.destroy_pending {
                        out.push_back(HostAction::Suspend {
                            instance_id: self.instance_id.clone(),
                            generation: generation_id,
                        });
                    }
                }
                HostEffect::Destroy(generation_id) => {
                    if self.window_generation == Some(generation_id) {
                        if !self.destroy_pending {
                            self.destroy_pending = true;
                            out.push_back(HostAction::DestroyWindow {
                                instance_id: self.instance_id.clone(),
                                generation: generation_id,
                            });
                        }
                    } else if self.window_generation.is_none()
                        && self.lifecycle.state() == RuntimeState::Destroying
                    {
                        // Nothing was ever created for this generation (e.g. the
                        // pod was disabled before its window was built), so the
                        // destroy is already complete and can be acknowledged.
                        self.ack_destroyed_locked(generation_id, out);
                    }
                }
            }
        }
    }

    /// Called by the GUI thread after a `DestroyWindow` action really released
    /// the window and render resources for `generation`.
    pub fn ack_destroyed(&mut self, generation: u64, out: &mut VecDeque<HostAction>) {
        if self.window_generation == Some(generation) {
            self.window_generation = None;
            self.destroy_pending = false;
        } else if self.window_generation.is_some() {
            // Stale ack for an older window; ignore.
            return;
        }
        if self.lifecycle.state() == RuntimeState::Destroying
            && self.lifecycle.generation() == generation
        {
            let effects = self.lifecycle.destroyed(generation);
            self.translate_effects(effects, out);
        }
    }

    fn ack_destroyed_locked(&mut self, generation: u64, out: &mut VecDeque<HostAction>) {
        let effects = self.lifecycle.destroyed(generation);
        self.translate_effects(effects, out);
    }

    pub fn set_enabled(&mut self, enabled: bool, out: &mut VecDeque<HostAction>) {
        self.enabled = enabled;
        let effects = self.lifecycle.set_enabled(enabled);
        self.translate_effects(effects, out);
    }

    pub fn set_visibility(&mut self, visibility: Visibility, out: &mut VecDeque<HostAction>) {
        self.visibility = visibility;
        let effects = self.lifecycle.set_visibility(visibility);
        self.translate_effects(effects, out);
    }

    /// Report that a hidden creation completed. The window stays hidden until
    /// this call; the reducer decides whether to show.
    pub fn ready(&mut self, generation: u64, out: &mut VecDeque<HostAction>) {
        let live_created = self.window_generation == Some(generation);
        let effects = self.lifecycle.ready(generation);
        if !live_created {
            // Stale completion: reducer asks to destroy the old generation; the
            // host has nothing to release, so let the queue handle Destroy(generation_id)
            // as a no-op only when no current window exists.
            let mut translated = VecDeque::new();
            self.translate_effects(effects, &mut translated);
            for action in translated {
                if !matches!(action, HostAction::ShowWindow { .. }) {
                    out.push_back(action);
                }
            }
            return;
        }
        self.translate_effects(effects, out);
    }

    /// Creation or runtime failure; the reducer requests Destroy(generation_id) and the
    /// host acknowledges through `ack_destroyed` once resources are released.
    pub fn failed(&mut self, generation: u64, out: &mut VecDeque<HostAction>) {
        let effects = self.lifecycle.failed(generation);
        self.translate_effects(effects, out);
    }

    pub fn reclaim_hidden(&mut self, out: &mut VecDeque<HostAction>) {
        let effects = self.lifecycle.reclaim_hidden();
        self.translate_effects(effects, out);
    }

    pub fn retry(&mut self, out: &mut VecDeque<HostAction>) {
        let effects = self.lifecycle.retry();
        self.translate_effects(effects, out);
    }
}

/// Collection of native pods keyed by instance id plus the host action queue.
/// The OS/window host drains the queue on its GUI thread and acknowledges
/// destroys. This struct owns no locks and is meant to be driven from one place.
#[derive(Default)]
pub struct HostPods {
    pods: HashMap<String, HostPod>,
    queue: VecDeque<HostAction>,
}

impl HostPods {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn ensure_pod(&mut self, instance_id: &str) -> &mut HostPod {
        self.pods
            .entry(instance_id.to_string())
            .or_insert_with(|| HostPod::new(instance_id))
    }

    pub fn get(&self, instance_id: &str) -> Option<&HostPod> {
        self.pods.get(instance_id)
    }

    pub fn remove(&mut self, instance_id: &str) -> Option<HostPod> {
        self.pods.remove(instance_id)
    }

    pub fn ids(&self) -> Vec<String> {
        let mut ids: Vec<String> = self.pods.keys().cloned().collect();
        ids.sort();
        ids
    }

    pub fn len(&self) -> usize {
        self.pods.len()
    }

    pub fn is_empty(&self) -> bool {
        self.pods.is_empty()
    }

    /// Convenience wrappers that drive a pod and keep the shared queue in sync.
    pub fn set_enabled(&mut self, instance_id: &str, enabled: bool) {
        let mut out = VecDeque::new();
        let pod = self
            .pods
            .entry(instance_id.to_string())
            .or_insert_with(|| HostPod::new(instance_id));
        pod.set_enabled(enabled, &mut out);
        self.queue.extend(out);
    }

    pub fn set_visibility(&mut self, instance_id: &str, visibility: Visibility) {
        let mut out = VecDeque::new();
        let pod = self
            .pods
            .entry(instance_id.to_string())
            .or_insert_with(|| HostPod::new(instance_id));
        pod.set_visibility(visibility, &mut out);
        self.queue.extend(out);
    }

    pub fn ready(&mut self, instance_id: &str, generation: u64) {
        let mut out = VecDeque::new();
        if let Some(pod) = self.pods.get_mut(instance_id) {
            pod.ready(generation, &mut out);
        }
        self.queue.extend(out);
    }

    pub fn failed(&mut self, instance_id: &str, generation: u64) {
        let mut out = VecDeque::new();
        if let Some(pod) = self.pods.get_mut(instance_id) {
            pod.failed(generation, &mut out);
        }
        self.queue.extend(out);
    }

    pub fn ack_destroyed(&mut self, instance_id: &str, generation: u64) {
        let mut out = VecDeque::new();
        if let Some(pod) = self.pods.get_mut(instance_id) {
            pod.ack_destroyed(generation, &mut out);
        }
        self.queue.extend(out);
    }

    pub fn reclaim_hidden(&mut self) {
        let mut out = VecDeque::new();
        for pod in self.pods.values_mut() {
            pod.reclaim_hidden(&mut out);
        }
        self.queue.extend(out);
    }

    pub fn drain_actions(&mut self) -> Vec<HostAction> {
        self.queue.drain(..).collect()
    }

    pub fn push_action(&mut self, action: HostAction) {
        self.queue.push_back(action);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn enable_visible(pod: &mut HostPod, out: &mut VecDeque<HostAction>) {
        pod.set_visibility(Visibility::Visible, out);
        pod.set_enabled(true, out);
    }

    #[test]
    fn enable_creates_hidden_then_ready_shows() {
        let mut pod = HostPod::new("clock-1");
        let mut out = VecDeque::new();
        enable_visible(&mut pod, &mut out);
        let generation_id = pod.generation();
        assert!(out.iter().any(|a| matches!(a, HostAction::CreateWindow { generation, .. } if *generation == generation_id)));
        assert!(
            !out.iter()
                .any(|a| matches!(a, HostAction::ShowWindow { .. }))
        );
        assert_eq!(pod.state(), RuntimeState::Creating);

        out.clear();
        pod.ready(generation_id, &mut out);
        assert_eq!(pod.state(), RuntimeState::Active);
        assert!(out.iter().any(|a| matches!(a, HostAction::ShowWindow { generation, .. } if *generation == generation_id)));

        out.clear();
        pod.set_enabled(false, &mut out);
        assert!(out.iter().any(|a| matches!(a, HostAction::DestroyWindow { generation, .. } if *generation == generation_id)));
        assert_eq!(pod.state(), RuntimeState::Destroying);
        out.clear();
        pod.ack_destroyed(generation_id, &mut out);
        assert_eq!(pod.state(), RuntimeState::Disabled);
        assert_eq!(pod.window_generation(), None);
    }

    #[test]
    fn stale_generation_ready_is_never_shown() {
        let mut pod = HostPod::new("clock-2");
        let mut out = VecDeque::new();
        enable_visible(&mut pod, &mut out);
        let old_gen = pod.generation();
        pod.set_enabled(false, &mut out);
        out.clear();
        pod.ack_destroyed(old_gen, &mut out);
        assert_eq!(pod.state(), RuntimeState::Disabled);
        pod.set_enabled(true, &mut out);
        let new_gen = pod.generation();
        assert_ne!(new_gen, old_gen);
        out.clear();
        pod.ready(old_gen, &mut out);
        assert!(
            !out.iter()
                .any(|a| matches!(a, HostAction::ShowWindow { .. }))
        );
    }

    #[test]
    fn visibility_hidden_and_fullscreen_never_show() {
        let mut pod = HostPod::new("clock-3");
        let mut out = VecDeque::new();
        enable_visible(&mut pod, &mut out);
        let generation_id = pod.generation();
        out.clear();
        pod.ready(generation_id, &mut out);
        assert_eq!(pod.state(), RuntimeState::Active);

        out.clear();
        pod.set_visibility(Visibility::Hidden, &mut out);
        assert_eq!(pod.state(), RuntimeState::Hidden);
        assert!(out.iter().any(|a| matches!(a, HostAction::HideWindow { generation, .. } if *generation == generation_id)));

        out.clear();
        pod.set_visibility(Visibility::Fullscreen, &mut out);
        assert_eq!(pod.state(), RuntimeState::Suspended);
        assert!(out.iter().any(
            |a| matches!(a, HostAction::Suspend { generation, .. } if *generation == generation_id)
        ));

        out.clear();
        pod.set_visibility(Visibility::Visible, &mut out);
        assert_eq!(pod.state(), RuntimeState::Active);
        assert!(out.iter().any(|a| matches!(a, HostAction::ShowWindow { generation, .. } if *generation == generation_id)));
    }

    #[test]
    fn failed_creation_destroys_and_visibility_cannot_retry_storm() {
        let mut pod = HostPod::new("clock-4");
        let mut out = VecDeque::new();
        enable_visible(&mut pod, &mut out);
        let generation_id = pod.generation();
        out.clear();
        pod.failed(generation_id, &mut out);
        assert_eq!(pod.state(), RuntimeState::Destroying);
        assert!(out.iter().any(|a| matches!(a, HostAction::DestroyWindow { generation, .. } if *generation == generation_id)));
        out.clear();
        pod.ack_destroyed(generation_id, &mut out);
        assert_eq!(pod.state(), RuntimeState::Failed);
        out.clear();
        pod.set_visibility(Visibility::Hidden, &mut out);
        pod.set_visibility(Visibility::Visible, &mut out);
        assert!(
            !out.iter()
                .any(|a| matches!(a, HostAction::CreateWindow { .. }))
        );
        pod.retry(&mut out);
        assert!(
            out.iter()
                .any(|a| matches!(a, HostAction::CreateWindow { .. }))
        );
    }

    #[test]
    fn reclaim_hidden_destroys_only_hidden_pods_and_resumes_after_ack() {
        let mut pod = HostPod::new("clock-5");
        let mut out = VecDeque::new();
        enable_visible(&mut pod, &mut out);
        let generation_id = pod.generation();
        out.clear();
        pod.ready(generation_id, &mut out);
        out.clear();
        pod.reclaim_hidden(&mut out);
        assert!(out.is_empty(), "active pod must not be reclaimed");
        pod.set_visibility(Visibility::Hidden, &mut out);
        out.clear();
        pod.reclaim_hidden(&mut out);
        assert_eq!(pod.state(), RuntimeState::Destroying);
        assert!(out.iter().any(|a| matches!(a, HostAction::DestroyWindow { generation, .. } if *generation == generation_id)));
        out.clear();
        pod.ack_destroyed(generation_id, &mut out);
        assert_eq!(pod.state(), RuntimeState::Dormant);
        assert!(
            !out.iter()
                .any(|a| matches!(a, HostAction::CreateWindow { .. }))
        );
        pod.set_visibility(Visibility::Visible, &mut out);
        // Desired state became visible while dormant -> new generation is created.
        assert!(
            out.iter()
                .any(|a| matches!(a, HostAction::CreateWindow { .. }))
        );
    }

    #[test]
    fn disable_during_creation_acks_destroy_without_window() {
        let mut pod = HostPod::new("clock-6");
        let mut out = VecDeque::new();
        enable_visible(&mut pod, &mut out);
        let generation_id = pod.generation();
        assert_eq!(pod.state(), RuntimeState::Creating);
        out.clear();
        pod.set_enabled(false, &mut out);
        // Window was already queued for creation; its destroy must be queued so
        // the GUI thread releases the hidden window it builds.
        assert!(out.iter().any(|a| matches!(a, HostAction::DestroyWindow { generation, .. } if *generation == generation_id)));
        assert_eq!(pod.state(), RuntimeState::Destroying);
        out.clear();
        pod.ack_destroyed(generation_id, &mut out);
        assert_eq!(pod.state(), RuntimeState::Disabled);
        // A late ready for the canceled generation must never show anything.
        out.clear();
        pod.ready(generation_id, &mut out);
        assert!(
            !out.iter()
                .any(|a| matches!(a, HostAction::ShowWindow { .. }))
        );
    }

    #[test]
    fn registry_keeps_pending_destroy_until_ack_and_ignores_late_failures() {
        let mut pods = HostPods::new();
        assert!(pods.is_empty());
        assert!(!pods.ensure_pod("clock").enabled());
        assert_eq!(pods.ids(), ["clock"]);
        pods.set_visibility("clock", Visibility::Visible);
        pods.set_enabled("clock", true);
        let generation = pods.get("clock").unwrap().generation();
        let create = pods.drain_actions().pop().unwrap();
        pods.push_action(create.clone());
        assert_eq!(pods.drain_actions(), [create]);
        pods.ready("clock", generation);
        pods.set_visibility("clock", Visibility::Hidden);
        assert_eq!(pods.get("clock").unwrap().visibility(), Visibility::Hidden);
        pods.reclaim_hidden();
        assert!(pods.get("clock").unwrap().destroy_pending());
        pods.ack_destroyed("clock", generation);
        assert!(pods.remove("clock").is_some());
        pods.drain_actions();
        pods.failed("clock", generation);
        assert_eq!(pods.len(), 0);
        assert!(pods.drain_actions().is_empty());
    }
}
