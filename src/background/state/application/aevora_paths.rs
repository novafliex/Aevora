use std::path::PathBuf;
use std::sync::{Arc, atomic::{AtomicU8, Ordering}};
/// FLIEX/Aevora local runtime dirs (2026-12-21). Fall back to the upstream names so an
/// installation without these optional directories behaves exactly as upstream.
pub fn local_data_dir(base:&std::path::Path, legacy:&str, aevora:&str)->PathBuf {
  let next=base.join(aevora); let old=base.join(legacy);
  if next.exists() { next } else { old }
}
/// Only consulted for folders this process creates; never moves/removes a user's files.
pub fn preferred_data_dir(base:&std::path::Path, legacy:&str, aevora:&str)->PathBuf {
  let next=base.join(aevora); let old=base.join(legacy);
  if next.exists() || !old.exists() { next } else { old }
}
