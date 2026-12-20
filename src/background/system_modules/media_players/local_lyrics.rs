use std::path::{Path, PathBuf};
use std::fs;
use crate::error::Result;
use crate::utils::constants::SEELEN_COMMON;

fn normalize(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}
fn cache_directory() -> Option<PathBuf> {
    let ini = PathBuf::from(std::env::var_os("APPDATA")?)
        .join("Tencent").join("QQMusic").join("WebkitCachePath.ini");
    let raw = fs::read_to_string(ini).ok()?;
    let path = raw.lines().find_map(|line| line.trim().strip_prefix("Path="))?;
    let parent = Path::new(path.trim()).parent()?;
    let dir = parent.join("QQMusicLyricNew");
    dir.is_dir().then_some(dir)
}

pub fn read_qq_cache(id: &str, title: &str, artist: &str, duration: u64) -> Result<Option<String>> {
    let app = id.rsplit(['\\','/']).next().unwrap_or(id);
    if !app.eq_ignore_ascii_case("QQMusic.exe") || title.is_empty() || artist.is_empty() || duration == 0 {
        return Ok(None);
    }
    let Some(dir) = cache_directory() else { return Ok(None); };
    let wanted_title = normalize(title);
    let wanted_artist = normalize(artist);
    let mut matches = Vec::new();
    for entry in fs::read_dir(dir)?.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some(stem) = name.strip_suffix("_qm.qrc").or_else(|| name.strip_suffix("_qm.lrc")) else { continue; };
        let parts: Vec<_> = stem.splitn(4, " - ").collect();
        if parts.len() != 4 || normalize(parts[0]) != wanted_artist || normalize(parts[1]) != wanted_title { continue; }
        let Ok(seconds) = parts[2].parse::<u64>() else { continue; };
        if seconds.abs_diff(duration) > 4 { continue; }
        let path = entry.path();
        if !path.is_file() || entry.metadata()?.len() > 1024*1024 { continue; }
        matches.push((seconds.abs_diff(duration), path));
    }
    matches.sort_by_key(|(difference,path)| (*difference, path.extension().is_some_and(|ext| ext != "lrc")));
    let Some((distance, source)) = matches.first() else { return Ok(None); };
    if matches.iter().skip(1).any(|(other, p)| other == distance && p.file_stem() != source.file_stem()) {
        return Ok(None);
    }
    if source.extension().is_some_and(|ext| ext == "lrc") { return Ok(fs::read_to_string(source).ok()); }
    let decoder = SEELEN_COMMON.app_resource_dir().join("static").join("fliex").join("qrc2lrc.exe");
    if !decoder.is_file() { return Ok(None); }
    let temporary = SEELEN_COMMON.app_temp_dir().join(format!("fliex-{}.lrc", uuid::Uuid::new_v4()));
    fs::create_dir_all(temporary.parent().unwrap())?;
    let mut command = std::process::Command::new(decoder);
    command.arg(source).arg("-o").arg(&temporary).arg("--no-bom");
    #[cfg(windows)] {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let success = command.output().is_ok_and(|output| output.status.success());
    let result = if success { fs::read_to_string(&temporary).ok() } else { None };
    let _ = fs::remove_file(temporary);
    Ok(result)
}
