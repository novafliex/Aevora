use std::collections::HashMap;

fn canonical(keys: &[String]) -> Vec<String> {
    let mut result: Vec<_> = keys
        .iter()
        .map(|k| match k.trim().to_ascii_lowercase().as_str() {
            "control" => "ctrl".into(),
            "meta" => "win".into(),
            name => name.to_string(),
        })
        .collect();
    result.sort_unstable();
    result
}

// Neither a Windows chord nor an ambiguous command should reach the service.
pub(crate) fn filter<T>(entries: &mut Vec<T>, keys: impl Fn(&T) -> &[String]) -> bool {
    let mut counts = HashMap::new();
    for item in entries.iter() {
        *counts.entry(canonical(keys(item))).or_insert(0usize) += 1;
    }
    entries.retain(|item| {
        let key = canonical(keys(item));
        let native = matches!(
            key.join("+").as_str(),
            "ctrl+d+win"
                | "ctrl+f4+win"
                | "ctrl+left+win"
                | "ctrl+right+win"
                | "left+shift+win"
                | "right+shift+win"
                | "alt+tab"
                | "alt+f4"
                | "tab+win"
                | "l+win"
                | "ctrl+esc+shift"
                | "ctrl+escape+shift"
        );
        !key.is_empty() && counts[&key] == 1 && !native
    });
    counts.values().any(|n| *n > 1)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn run(input: &[&str]) -> (bool, Vec<Vec<String>>) {
        let mut list: Vec<Vec<String>> = input
            .iter()
            .map(|s| s.split_whitespace().map(String::from).collect())
            .collect();
        (filter(&mut list, Vec::as_slice), list)
    }
    #[test]
    fn native_keys() {
        assert_eq!(
            run(&[
                "Ctrl Win D",
                "Win Ctrl F4",
                "Ctrl Win Right",
                "Win Control Left",
                "Shift Win Left",
                "Win Shift Right"
            ]),
            (false, vec![])
        );
    }
    #[test]
    fn duplicates_and_empty() {
        let (conflict, kept) = run(&["Ctrl Alt K", "alt K Control", "Shift Alt 3", ""]);
        assert!(conflict);
        assert_eq!(kept, [vec!["Shift", "Alt", "3"]]);
    }
    #[test]
    fn custom_keys() {
        let (conflict, kept) = run(&["Ctrl Win Shift D", "Alt 2", "Ctrl Win Alt P"]);
        assert!(!conflict);
        assert_eq!(kept.len(), 3);
    }
}
