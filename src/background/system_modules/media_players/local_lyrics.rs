use crate::error::Result;
use std::path::{Path, PathBuf};
use std::{fs, io::Read};

const MAX_LYRIC_BYTES: u64 = 1024 * 1024;

fn normalize(text: &str) -> String {
    text.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}
fn app_data_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        use crate::windows_api::WindowsApi;
        use windows::Win32::UI::Shell::FOLDERID_RoamingAppData;

        // The service can launch the app with an environment block that does not
        // contain APPDATA. Prefer the user's known folder over the process env.
        if let Ok(path) = WindowsApi::known_folder(FOLDERID_RoamingAppData) {
            return Some(path);
        }
    }
    std::env::var_os("APPDATA").map(PathBuf::from)
}

fn cache_directory() -> Option<PathBuf> {
    let ini = app_data_dir()?
        .join("Tencent")
        .join("QQMusic")
        .join("WebkitCachePath.ini");
    let raw = fs::read_to_string(ini).ok()?;
    let path = raw
        .lines()
        .find_map(|line| line.trim().strip_prefix("Path="))?;
    let parent = Path::new(path.trim()).parent()?;
    let dir = parent.join("QQMusicLyricNew");
    dir.is_dir().then_some(dir)
}

pub fn read_qq_cache(id: &str, title: &str, artist: &str, duration: u64) -> Result<Option<String>> {
    let mut app = id.rsplit(['\\', '/']).next().unwrap_or(id);
    app = app.trim();
    if !(app.eq_ignore_ascii_case("QQMusic.exe")
        || app.eq_ignore_ascii_case("QQMusic")
        || app.eq_ignore_ascii_case("Tencent.QQMusic"))
        || title.is_empty()
        || artist.is_empty()
        || duration == 0
    {
        return Ok(None);
    }
    let Some(dir) = cache_directory() else {
        return Ok(None);
    };
    read_qq_cache_in_dir(&dir, title, artist, duration)
}

fn read_qq_cache_in_dir(
    dir: &Path,
    title: &str,
    artist: &str,
    duration: u64,
) -> Result<Option<String>> {
    let wanted_title = normalize(title);
    let wanted_artist = normalize(artist);
    if wanted_title.is_empty() || wanted_artist.is_empty() {
        return Ok(None);
    }
    let canonical_dir = dir.canonicalize()?;
    let mut matches = Vec::new();
    for entry in fs::read_dir(&canonical_dir)?.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some(distance) = match_lrc(&name, &wanted_title, &wanted_artist, duration) else {
            continue;
        };
        // A cache entry is not an authorization to follow an arbitrary link.
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if !file_type.is_file() || file_type.is_symlink() {
            continue;
        }
        let Ok(path) = entry.path().canonicalize() else {
            continue;
        };
        if path.parent() != Some(canonical_dir.as_path()) {
            continue;
        }
        let Ok(metadata) = fs::metadata(&path) else {
            continue;
        };
        if !metadata.is_file() || metadata.len() > MAX_LYRIC_BYTES {
            continue;
        }
        let is_qrc = path
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| extension.eq_ignore_ascii_case("qrc"));
        matches.push((distance, is_qrc, path));
    }
    matches.sort_by_key(|(distance, is_qrc, _)| (*distance, *is_qrc));
    let Some((distance, _, source)) = matches.first() else {
        return Ok(None);
    };
    if matches
        .iter()
        .skip(1)
        .any(|(other, _, path)| other == distance && path.file_stem() != source.file_stem())
    {
        return Ok(None);
    }
    Ok(read_bounded_lyric(source))
}

// Prefer QQ's duration-qualified cache over a manually exported Artist - Title.lrc.
// Plain LRC is preferred over QRC when both share the same cache stem. Keep exact
// normalized artist/title matching and reject tied candidates below.
fn match_lrc(name: &str, title: &str, artist: &str, duration: u64) -> Option<u64> {
    let (stem, extension) = name.rsplit_once('.')?;
    if !extension.eq_ignore_ascii_case("lrc") && !extension.eq_ignore_ascii_case("qrc") {
        return None;
    }
    let (performer, rest) = stem.split_once(" - ")?;
    if normalize(performer) != artist {
        return None;
    }
    if normalize(rest) == title {
        return Some(5);
    }
    let (song, suffix) = rest.strip_suffix("_qm")?.rsplit_once(" - ")?;
    let (song, seconds) = song.rsplit_once(" - ")?;
    if suffix.is_empty() || normalize(song) != title {
        return None;
    }
    let distance = seconds.parse::<u64>().ok()?.abs_diff(duration);
    (distance <= 4).then_some(distance)
}

fn read_bounded_lyric(source: &Path) -> Option<String> {
    let is_qrc = source
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("qrc"));
    if is_qrc {
        let bytes = read_bounded_bytes(source)?;
        return super::qrc::decode_to_lrc(&bytes);
    }
    read_bounded_text(source)
}

fn read_bounded_bytes(source: &Path) -> Option<Vec<u8>> {
    let file = fs::File::open(source).ok()?;
    let metadata = file.metadata().ok()?;
    if !metadata.is_file() || metadata.len() > MAX_LYRIC_BYTES {
        return None;
    }
    let mut bytes = Vec::new();
    file.take(MAX_LYRIC_BYTES + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (bytes.len() as u64 <= MAX_LYRIC_BYTES).then_some(bytes)
}

fn read_bounded_text(source: &Path) -> Option<String> {
    let file = fs::File::open(source).ok()?;
    let metadata = file.metadata().ok()?;
    if !metadata.is_file() || metadata.len() > MAX_LYRIC_BYTES {
        return None;
    }
    // Recheck the opened file, and limit the actual read even if another process
    // grows it after metadata was collected.
    let mut text = String::new();
    file.take(MAX_LYRIC_BYTES + 1)
        .read_to_string(&mut text)
        .ok()?;
    (text.len() <= MAX_LYRIC_BYTES as usize).then_some(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TempDir(PathBuf);
    impl TempDir {
        fn new() -> Self {
            use std::sync::atomic::{AtomicUsize, Ordering};
            static NEXT: AtomicUsize = AtomicUsize::new(0);
            let path = std::env::temp_dir().join(format!(
                "aevora-lyric-test-{}-{}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn lrc_and_qrc_cache_entries_are_matched_and_other_formats_are_rejected() {
        assert_eq!(
            match_lrc("Artist - Song - Live.LRC", "songlive", "artist", 180),
            Some(5)
        );
        assert_eq!(
            match_lrc(
                "Artist - Song - Live - 181 - Album_qm.lrc",
                "songlive",
                "artist",
                180
            ),
            Some(1)
        );
        assert_eq!(
            match_lrc("Artist - Song - 180 - Album_qm.qrc", "song", "artist", 180),
            Some(0)
        );
        assert_eq!(
            match_lrc("Artist - Song - 181 - Album_qm.qrc", "song", "artist", 180),
            Some(1)
        );
        assert_eq!(
            match_lrc("Artist - Song - 180 - Album.txt", "song", "artist", 180),
            None
        );
        assert_eq!(match_lrc("Other - Song.lrc", "song", "artist", 180), None);
    }

    #[test]
    fn cache_prefers_plain_lrc_over_qrc_for_the_same_entry() {
        let root = TempDir::new();
        let fixture = "[00:01.00]synthetic test line";
        fs::write(
            root.0.join("Artist - Title - 180 - fixture_qm.lrc"),
            fixture,
        )
        .unwrap();
        fs::write(
            root.0.join("Artist - Title - 180 - fixture_qm.qrc"),
            b"not a real qrc",
        )
        .unwrap();
        assert_eq!(
            read_qq_cache_in_dir(&root.0, "Title", "Artist", 180)
                .unwrap()
                .as_deref(),
            Some(fixture)
        );
    }

    #[test]
    fn cache_reads_encrypted_qrc_entries() {
        let root = TempDir::new();
        let xml = concat!(
            "<QrcInfos><QrcHeadInfo Version=\"100\"/>",
            "<LyricInfo><Lyric_1 LyricType=\"1\" LyricContent=\"[ti:Title]\n[ar:Artist]\n",
            "[0,2000]first line\n[2000,2000]second line\"/></LyricInfo></QrcInfos>"
        );
        fs::write(
            root.0.join("Artist - Title - 180 - fixture_qm.qrc"),
            super::super::qrc::encode_for_test(xml.as_bytes()),
        )
        .unwrap();
        let decoded = read_qq_cache_in_dir(&root.0, "Title", "Artist", 180)
            .unwrap()
            .expect("qrc cache entry should decode");
        assert!(decoded.contains("[ti:Title]\n"));
        assert!(decoded.contains("[ar:Artist]\n"));
        assert!(decoded.contains("[00:00.00]first line\n"));
        assert!(decoded.contains("[00:02.00]second line\n"));
    }

    #[test]
    fn bounded_cache_lookup_skips_oversized_and_ambiguous_entries() {
        let root = TempDir::new();
        let valid = root.0.join("Artist - Title - 180 - fixture_qm.lrc");
        let fixture = "[00:01.00]synthetic test line";
        fs::write(&valid, fixture).unwrap();
        let oversized = root.0.join("Artist - Title - 180 - oversized_qm.lrc");
        fs::write(&oversized, vec![b'x'; MAX_LYRIC_BYTES as usize + 1]).unwrap();
        assert_eq!(
            read_qq_cache_in_dir(&root.0, "Title", "Artist", 180)
                .unwrap()
                .as_deref(),
            Some(fixture)
        );
        assert!(read_bounded_lyric(&oversized).is_none());
        fs::write(root.0.join("Artist - Title - 180 - other_qm.lrc"), fixture).unwrap();
        assert!(
            read_qq_cache_in_dir(&root.0, "Title", "Artist", 180)
                .unwrap()
                .is_none()
        );
        assert!(
            read_qq_cache_in_dir(&root.0, "!!!", "Artist", 180)
                .unwrap()
                .is_none()
        );
    }

    #[cfg(unix)]
    #[test]
    fn cache_entry_symlink_cannot_read_an_outside_file() {
        let root = TempDir::new();
        let cache = root.0.join("cache");
        fs::create_dir(&cache).unwrap();
        let outside = root.0.join("unrelated.txt");
        fs::write(&outside, "synthetic outside fixture").unwrap();
        std::os::unix::fs::symlink(&outside, cache.join("Artist - Title - 180 - linked_qm.lrc"))
            .unwrap();
        assert!(
            read_qq_cache_in_dir(&cache, "Title", "Artist", 180)
                .unwrap()
                .is_none()
        );
    }
}
