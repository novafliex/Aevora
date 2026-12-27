// Win32 HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND / ERROR_PATH_NOT_FOUND).
// Only a genuinely absent task/folder is an idempotent uninstall success.
pub(super) fn task_missing(code: i32) -> bool {
    matches!(code as u32, 0x80070002 | 0x80070003)
}

// ITaskFolder::CreateFolder returns ERROR_ALREADY_EXISTS if another creator won.
pub(super) fn folder_already_exists(code: i32) -> bool {
    code as u32 == 0x800700b7
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_not_found_is_a_successful_absence() {
        for code in [0x80070002u32, 0x80070003] {
            assert!(task_missing(code as i32));
        }
        for code in [0x80070005u32, 0x800706ba, 0x800700b7, 0x80004005] {
            assert!(!task_missing(code as i32));
        }
    }

    #[test]
    fn only_already_exists_allows_retrying_folder_lookup() {
        assert!(folder_already_exists(0x800700b7u32 as i32));
        assert!(!folder_already_exists(0x80070005u32 as i32));
        assert!(!folder_already_exists(0x80070003u32 as i32));
    }
}
