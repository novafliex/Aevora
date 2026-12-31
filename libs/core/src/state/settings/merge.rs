//! Three-way merge for edits to settings snapshots.
//! Objects are merged by key. Scalars and arrays are atomic; simultaneous
//! different edits to the same value are rejected rather than silently lost.
use serde_json::Value;

pub(super) fn merge_value(
    expected: Option<&Value>,
    desired: Option<&Value>,
    current: Option<&Value>,
    path: &str,
) -> Result<Option<Value>, String> {
    if expected == desired {
        return Ok(current.cloned());
    }
    if current == expected || current == desired {
        return Ok(desired.cloned());
    }
    match (expected, desired, current) {
        (
            Some(Value::Object(expected)),
            Some(Value::Object(desired)),
            Some(Value::Object(current)),
        ) => {
            let mut result = current.clone();
            // Keys only present in current were not edited by the caller.
            let keys: std::collections::BTreeSet<_> =
                expected.keys().chain(desired.keys()).collect();
            for key in keys {
                let key_path = format!("{path}/{}", key.replace('~', "~0").replace('/', "~1"));
                match merge_value(
                    expected.get(key),
                    desired.get(key),
                    current.get(key),
                    &key_path,
                )? {
                    Some(value) => {
                        result.insert(key.clone(), value);
                    }
                    None => {
                        result.remove(key);
                    }
                }
            }
            Ok(Some(Value::Object(result)))
        }
        _ => Err(format!(
            "Settings changed concurrently at {path}; review the conflicting edit"
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn merge(expected: Value, desired: Value, current: Value) -> Result<Value, String> {
        merge_value(Some(&expected), Some(&desired), Some(&current), "").map(|value| value.unwrap())
    }

    #[test]
    fn preserves_unedited_native_changes_and_merges_disjoint_nested_fields() {
        let expected =
            json!({"byWidget":{"dock":{"enabled":true,"size":40},"notes":{"enabled":true}}});
        let desired =
            json!({"byWidget":{"dock":{"enabled":true,"size":48},"notes":{"enabled":true}}});
        let current = json!({"byWidget":{"dock":{"enabled":false,"size":40},"notes":{"enabled":false},"calendar":{"enabled":true}}});
        assert_eq!(
            merge(expected, desired, current).unwrap(),
            json!({"byWidget":{"dock":{"enabled":false,"size":48},"notes":{"enabled":false},"calendar":{"enabled":true}}})
        );
    }

    #[test]
    fn same_field_conflicts_do_not_overwrite_current_and_arrays_are_atomic() {
        let conflict =
            merge(json!({"size":40}), json!({"size":48}), json!({"size":56})).unwrap_err();
        assert!(conflict.contains("/size"));
        assert!(
            merge(
                json!({"active":["a"]}),
                json!({"active":["a","b"]}),
                json!({"active":["a","c"]})
            )
            .is_err()
        );
        assert_eq!(
            merge(json!({"size":40}), json!({"size":48}), json!({"size":48})).unwrap(),
            json!({"size":48})
        );
    }

    #[test]
    fn preserves_external_additions_and_applies_only_explicit_deletions() {
        assert_eq!(
            merge(
                json!({"map":{"remove":1,"keep":2}}),
                json!({"map":{"keep":2,"added":3}}),
                json!({"map":{"remove":1,"keep":9,"external":4}}),
            )
            .unwrap(),
            json!({"map":{"keep":9,"added":3,"external":4}})
        );
        assert!(
            merge(
                json!({"map":{"key":1}}),
                json!({"map":{}}),
                json!({"map":{"key":2}})
            )
            .is_err()
        );
    }

    #[test]
    fn real_settings_merge_retains_concurrent_native_edit_and_rejects_conflict() {
        use super::super::Settings;
        let mut expected = Settings {
            polling_interval: 2,
            ..Settings::default()
        };
        expected.sanitize().unwrap();
        let mut desired = expected.clone();
        desired.polling_interval = 3;
        let mut current = expected.clone();
        current.hardware_acceleration = !current.hardware_acceleration;
        let actual = current
            .merge_user_edit(&expected, &desired)
            .unwrap()
            .unwrap();
        assert_eq!(actual.polling_interval, 3);
        assert_eq!(actual.hardware_acceleration, current.hardware_acceleration);
        assert!(
            current
                .merge_user_edit(&expected, &expected)
                .unwrap()
                .is_none()
        );
        current.polling_interval = 4;
        assert!(current.merge_user_edit(&expected, &desired).is_err());
        assert_eq!(current.polling_interval, 4);
    }
}
