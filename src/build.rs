use std::{fs::create_dir, path::PathBuf};

use slu_utils::checksums::CheckSums;

fn main() {
    let _ = create_dir("gen");

    println!("cargo:rerun-if-changed=static");
    println!("cargo:rerun-if-changed=../dist");
    let mut checksums = CheckSums::new();
    read_folder_recursive(PathBuf::from("static"), &mut |path| {
        checksums.add(&path).unwrap();
    });

    let target_dir = target_dir();
    let sums_path = target_dir.join("SHA256SUMS");
    checksums.write(&sums_path).unwrap();

    // Stage distribution notices next to the binaries so the NSIS hook can install them.
    for notice in ["LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md"] {
        println!("cargo:rerun-if-changed=../{notice}");
        let source = PathBuf::from("..").join(notice);
        if source.is_file() {
            std::fs::copy(&source, target_dir.join(notice)).unwrap();
        }
    }

    std::fs::copy(
        &sums_path,
        PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("manifest"),
    )
    .unwrap();

    tauri_build::build();
}

fn target_dir() -> PathBuf {
    let out_dir = PathBuf::from(std::env::var("OUT_DIR").unwrap());
    // see <https://github.com/rust-lang/cargo/issues/5457>
    out_dir
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .to_path_buf()
}

fn read_folder_recursive<F>(path: PathBuf, cb: &mut F)
where
    F: FnMut(PathBuf),
{
    for entry in std::fs::read_dir(path).unwrap() {
        let entry = entry.unwrap();
        let path = entry.path();
        if path.is_dir() {
            read_folder_recursive(path, cb);
        } else {
            cb(path);
        }
    }
}
