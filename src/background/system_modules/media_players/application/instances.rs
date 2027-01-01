//! Keep strong references only for the latest OS snapshot. A removed key is never reused.
pub struct Instances<T>(Vec<(String, T)>);

impl<T> Default for Instances<T> {
    fn default() -> Self {
        Self(Vec::new())
    }
}

impl<T: Eq> Instances<T> {
    pub fn get(&self, key: &str) -> Option<&T> {
        self.0
            .iter()
            .find(|(id, _)| id == key)
            .map(|(_, value)| value)
    }

    pub fn key(&self, session: &T) -> Option<&str> {
        self.0
            .iter()
            .find(|(_, object)| object == session)
            .map(|(id, _)| id.as_str())
    }

    pub fn reconcile(
        &mut self,
        current: impl IntoIterator<Item = T>,
        mut allocate: impl FnMut() -> String,
    ) -> Vec<String> {
        let mut next = Self::default();
        for session in current {
            if next.key(&session).is_some() {
                continue;
            }
            let key = self
                .key(&session)
                .map(str::to_owned)
                .unwrap_or_else(&mut allocate);
            next.0.push((key, session));
        }
        *self = next;
        self.0.iter().map(|(key, _)| key.clone()).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_owner_sessions_survive_reordering_but_not_exit_or_replacement() {
        let mut sessions = Instances::default();
        let mut serial = 0;
        let mut issue = || {
            serial += 1;
            serial.to_string()
        };
        let first =
            sessions.reconcile([("chrome", 11), ("chrome", 22), ("chrome", 11)], &mut issue);
        assert_eq!(first.len(), 2);
        assert_ne!(first[0], first[1]);
        let reordered = sessions.reconcile([("chrome", 22), ("chrome", 11)], &mut issue);
        assert_eq!(reordered, [first[1].clone(), first[0].clone()]);
        let replaced = sessions.reconcile([("chrome", 33), ("chrome", 11)], &mut issue);
        assert_eq!(sessions.get(&first[1]), None);
        assert_eq!(sessions.get(&first[0]), Some(&("chrome", 11)));
        assert_eq!(sessions.get(&replaced[0]), Some(&("chrome", 33)));
        sessions.reconcile([], &mut issue);
        assert_ne!(sessions.reconcile([("chrome", 11)], issue)[0], first[0]);
    }
}
