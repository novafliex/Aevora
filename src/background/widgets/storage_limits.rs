use std::io::{self, Read};

// Widget storage stores text, configuration and small application state. This
// generous per-file cap covers current bundled widgets but prevents an
// unexpectedly huge file from being copied into a WebView IPC response.
pub(super) const MAX_WIDGET_DATA_BYTES: usize = 32 * 1024 * 1024;

pub(super) fn check_write_size(content: &str) -> io::Result<()> {
    if content.len() > MAX_WIDGET_DATA_BYTES {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "Widget data exceeds 32 MiB",
        ));
    }
    Ok(())
}

fn read_bounded(reader: impl Read, limit: usize) -> io::Result<String> {
    let mut bytes = Vec::new();
    reader.take((limit + 1) as u64).read_to_end(&mut bytes)?;
    if bytes.len() > limit {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "Widget data exceeds 32 MiB",
        ));
    }
    String::from_utf8(bytes).map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))
}

pub(super) fn read_widget_data(reader: impl Read) -> io::Result<String> {
    read_bounded(reader, MAX_WIDGET_DATA_BYTES)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn outbound_limit_applies_to_utf8_bytes_and_normal_reads_work() {
        assert!(check_write_size("便签").is_ok());
        assert!(check_write_size(&"x".repeat(MAX_WIDGET_DATA_BYTES + 1)).is_err());
        assert_eq!(read_widget_data("便签".as_bytes()).unwrap(), "便签");
    }

    #[test]
    fn exact_limit_and_empty_text_are_valid() {
        assert_eq!(read_bounded(b"abc".as_slice(), 3).unwrap(), "abc");
        assert_eq!(read_bounded(b"".as_slice(), 3).unwrap(), "");
    }

    #[test]
    fn oversized_file_stops_after_limit_plus_one_and_never_returns_partial_data() {
        let mut input = Cursor::new(b"1234567890");
        assert_eq!(
            read_bounded(&mut input, 3).unwrap_err().kind(),
            io::ErrorKind::InvalidData
        );
        assert_eq!(input.position(), 4);
    }

    #[test]
    fn invalid_text_is_an_error_rather_than_empty_data() {
        assert_eq!(
            read_bounded([0xff].as_slice(), 3).unwrap_err().kind(),
            io::ErrorKind::InvalidData
        );
    }
}
