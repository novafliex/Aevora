// Local commands contain JSON metadata, paths, shortcuts and window rectangles,
// not unbounded file data. Bound both the blocking hook and async server paths.
use std::io::{self, BufRead};

pub(crate) const MAX_PAYLOAD_BYTES: usize = 8 * 1024 * 1024;

pub(crate) fn validate_payload_size(bytes: &[u8]) -> io::Result<()> {
    if bytes.len() > MAX_PAYLOAD_BYTES {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "IPC payload exceeds 8 MiB",
        ));
    }
    Ok(())
}

fn finish_frame(mut bytes: Vec<u8>, delimiter: u8, limit: usize) -> io::Result<Vec<u8>> {
    if bytes.last() != Some(&delimiter) {
        let kind = if bytes.len() > limit {
            io::ErrorKind::InvalidData
        } else {
            io::ErrorKind::UnexpectedEof
        };
        return Err(io::Error::new(
            kind,
            "IPC frame missing terminator or exceeds size limit",
        ));
    }
    bytes.pop();
    Ok(bytes)
}

fn read_bounded<R: BufRead>(reader: R, delimiter: u8, limit: usize) -> io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    reader
        .take((limit + 1) as u64)
        .read_until(delimiter, &mut bytes)?;
    finish_frame(bytes, delimiter, limit)
}

pub(crate) fn read_frame_blocking<R: BufRead>(reader: R, delimiter: u8) -> io::Result<Vec<u8>> {
    read_bounded(reader, delimiter, MAX_PAYLOAD_BYTES)
}

pub(crate) async fn read_frame_async<R: tokio::io::AsyncBufRead + Unpin>(
    reader: R,
    delimiter: u8,
) -> io::Result<Vec<u8>> {
    use tokio::io::{AsyncBufReadExt, AsyncReadExt};
    let mut bytes = Vec::new();
    reader
        .take((MAX_PAYLOAD_BYTES + 1) as u64)
        .read_until(delimiter, &mut bytes)
        .await?;
    finish_frame(bytes, delimiter, MAX_PAYLOAD_BYTES)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    const ETB: u8 = 0x17;

    #[test]
    fn empty_ping_and_exact_limit_are_valid_frames() {
        assert!(read_bounded(Cursor::new([ETB]), ETB, 4).unwrap().is_empty());
        assert_eq!(
            read_bounded(Cursor::new(b"1234\x17"), ETB, 4).unwrap(),
            b"1234"
        );
    }

    #[test]
    fn partial_eof_is_not_a_ping_or_truncated_json() {
        assert_eq!(
            read_bounded(Cursor::new(b""), ETB, 4).unwrap_err().kind(),
            io::ErrorKind::UnexpectedEof
        );
        assert_eq!(
            read_bounded(Cursor::new(b"abc"), ETB, 4)
                .unwrap_err()
                .kind(),
            io::ErrorKind::UnexpectedEof
        );
    }

    #[test]
    fn oversized_frame_stops_at_limit_without_scanning_the_rest() {
        let mut reader = Cursor::new(b"1234567890\x17");
        assert_eq!(
            read_bounded(&mut reader, ETB, 4).unwrap_err().kind(),
            io::ErrorKind::InvalidData
        );
        assert_eq!(reader.position(), 5);
    }

    #[test]
    fn outbound_size_limit_matches_reader() {
        assert!(validate_payload_size(&vec![0; MAX_PAYLOAD_BYTES]).is_ok());
        assert!(validate_payload_size(&vec![0; MAX_PAYLOAD_BYTES + 1]).is_err());
    }

    #[test]
    fn async_reader_requires_terminator_and_accepts_a_ping() {
        tokio::runtime::Builder::new_current_thread()
            .build()
            .unwrap()
            .block_on(async {
                assert!(
                    read_frame_async(tokio::io::BufReader::new(&b"\x17"[..]), ETB)
                        .await
                        .unwrap()
                        .is_empty()
                );
                let error = read_frame_async(tokio::io::BufReader::new(&b"abc"[..]), ETB)
                    .await
                    .unwrap_err();
                assert_eq!(error.kind(), io::ErrorKind::UnexpectedEof);
                let oversized = vec![b'x'; MAX_PAYLOAD_BYTES + 1];
                let error = read_frame_async(tokio::io::BufReader::new(oversized.as_slice()), ETB)
                    .await
                    .unwrap_err();
                assert_eq!(error.kind(), io::ErrorKind::InvalidData);
            });
    }
}
