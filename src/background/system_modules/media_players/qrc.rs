//! QQ Music QRC lyric decoding, derived from the MIT-licensed
//! `github.com/jkbhuan/qrc2lrc` v1.0.0 implementation.
//!
//! Copyright (c) 2026 jkbhuan — see `src/static/fliex/qrc2lrc-LICENSE`.
//!
//! QRC files are either plain XML, a hex-encoded payload, or an encrypted
//! custom-3DES + zlib payload. Client cache files (`.qm.qrc`) also carry a
//! static QMC1 XOR layer and an `[offset:N]` text prefix. Everything here is
//! pure computation with bounded allocations; no filesystem access.

use std::collections::HashMap;

use flate2::bufread::{DeflateDecoder, ZlibDecoder};
use std::io::Read;

const TRIPLE_DES_KEY: &[u8; 24] = b"!@#)(*$%123ZXC!@!@#)(NHL";
const MAX_ZLIB_OUTPUT: usize = 16 << 20;
const MAX_DECRYPTED_LYRIC_BYTES: usize = 1024 * 1024;

const QMC_STATIC_BOX: [u8; 256] = [
    0x77, 0x48, 0x32, 0x73, 0xDE, 0xF2, 0xC0, 0xC8, 0x95, 0xEC, 0x30, 0xB2, 0x51, 0xC3, 0xE1, 0xA0,
    0x9E, 0xE6, 0x9D, 0xCF, 0xFA, 0x7F, 0x14, 0xD1, 0xCE, 0xB8, 0xDC, 0xC3, 0x4A, 0x67, 0x93, 0xD6,
    0x28, 0xC2, 0x91, 0x70, 0xCA, 0x8D, 0xA2, 0xA4, 0xF0, 0x08, 0x61, 0x90, 0x7E, 0x6F, 0xA2, 0xE0,
    0xEB, 0xAE, 0x3E, 0xB6, 0x67, 0xC7, 0x92, 0xF4, 0x91, 0xB5, 0xF6, 0x6C, 0x5E, 0x84, 0x40, 0xF7,
    0xF3, 0x1B, 0x02, 0x7F, 0xD5, 0xAB, 0x41, 0x89, 0x28, 0xF4, 0x25, 0xCC, 0x52, 0x11, 0xAD, 0x43,
    0x68, 0xA6, 0x41, 0x8B, 0x84, 0xB5, 0xFF, 0x2C, 0x92, 0x4A, 0x26, 0xD8, 0x47, 0x6A, 0x7C, 0x95,
    0x61, 0xCC, 0xE6, 0xCB, 0xBB, 0x3F, 0x47, 0x58, 0x89, 0x75, 0xC3, 0x75, 0xA1, 0xD9, 0xAF, 0xCC,
    0x08, 0x73, 0x17, 0xDC, 0xAA, 0x9A, 0xA2, 0x16, 0x41, 0xD8, 0xA2, 0x06, 0xC6, 0x8B, 0xFC, 0x66,
    0x34, 0x9F, 0xCF, 0x18, 0x23, 0xA0, 0x0A, 0x74, 0xE7, 0x2B, 0x27, 0x70, 0x92, 0xE9, 0xAF, 0x37,
    0xE6, 0x8C, 0xA7, 0xBC, 0x62, 0x65, 0x9C, 0xC2, 0x08, 0xC9, 0x88, 0xB3, 0xF3, 0x43, 0xAC, 0x74,
    0x2C, 0x0F, 0xD4, 0xAF, 0xA1, 0xC3, 0x01, 0x64, 0x95, 0x4E, 0x48, 0x9F, 0xF4, 0x35, 0x78, 0x95,
    0x7A, 0x39, 0xD6, 0x6A, 0xA0, 0x6D, 0x40, 0xE8, 0x4F, 0xA8, 0xEF, 0x11, 0x1D, 0xF3, 0x1B, 0x3F,
    0x3F, 0x07, 0xDD, 0x6F, 0x5B, 0x19, 0x30, 0x19, 0xFB, 0xEF, 0x0E, 0x37, 0xF0, 0x0E, 0xCD, 0x16,
    0x49, 0xFE, 0x53, 0x47, 0x13, 0x1A, 0xBD, 0xA4, 0xF1, 0x40, 0x19, 0x60, 0x0E, 0xED, 0x68, 0x09,
    0x06, 0x5F, 0x4D, 0xCF, 0x3D, 0x1A, 0xFE, 0x20, 0x77, 0xE4, 0xD9, 0xDA, 0xF9, 0xA4, 0x2B, 0x76,
    0x1C, 0x71, 0xDB, 0x00, 0xBC, 0xFD, 0x0C, 0x6C, 0xA5, 0x47, 0xF7, 0xF6, 0x00, 0x79, 0x4A, 0x11,
];

fn qmc1_xor(data: &[u8]) -> Vec<u8> {
    data.iter()
        .enumerate()
        .map(|(i, &byte)| {
            let o = if i > 0x7FFF { i % 0x7FFF } else { i };
            byte ^ QMC_STATIC_BOX[(o * o + 27) & 0xFF]
        })
        .collect()
}

const QRC_MARKERS: &[&[u8]] = &[b"<Lyric_1", b"LyricContent", b"<QrcInfos", b"<QrcHeadInfo"];

fn looks_like_qrc(data: &[u8]) -> bool {
    QRC_MARKERS
        .iter()
        .any(|marker| data.windows(marker.len()).any(|window| window == *marker))
}

fn strip_bom(data: &[u8]) -> &[u8] {
    data.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(data)
}

fn is_utf16_bom(data: &[u8]) -> bool {
    matches!(data, [0xFF, 0xFE, ..] | [0xFE, 0xFF, ..])
}

// =============================================================================
// QQ Music custom DES / 3DES (bit-order differs from standard DES)

const DES_SBOX: [[u32; 64]; 8] = [
    [
        14, 4, 13, 1, 2, 15, 11, 8, 3, 10, 6, 12, 5, 9, 0, 7, 0, 15, 7, 4, 14, 2, 13, 1, 10, 6, 12,
        11, 9, 5, 3, 8, 4, 1, 14, 8, 13, 6, 2, 11, 15, 12, 9, 7, 3, 10, 5, 0, 15, 12, 8, 2, 4, 9,
        1, 7, 5, 11, 3, 14, 10, 0, 6, 13,
    ],
    [
        15, 1, 8, 14, 6, 11, 3, 4, 9, 7, 2, 13, 12, 0, 5, 10, 3, 13, 4, 7, 15, 2, 8, 15, 12, 0, 1,
        10, 6, 9, 11, 5, 0, 14, 7, 11, 10, 4, 13, 1, 5, 8, 12, 6, 9, 3, 2, 15, 13, 8, 10, 1, 3, 15,
        4, 2, 11, 6, 7, 12, 0, 5, 14, 9,
    ],
    [
        10, 0, 9, 14, 6, 3, 15, 5, 1, 13, 12, 7, 11, 4, 2, 8, 13, 7, 0, 9, 3, 4, 6, 10, 2, 8, 5,
        14, 12, 11, 15, 1, 13, 6, 4, 9, 8, 15, 3, 0, 11, 1, 2, 12, 5, 10, 14, 7, 1, 10, 13, 0, 6,
        9, 8, 7, 4, 15, 14, 3, 11, 5, 2, 12,
    ],
    [
        7, 13, 14, 3, 0, 6, 9, 10, 1, 2, 8, 5, 11, 12, 4, 15, 13, 8, 11, 5, 6, 15, 0, 3, 4, 7, 2,
        12, 1, 10, 14, 9, 10, 6, 9, 0, 12, 11, 7, 13, 15, 1, 3, 14, 5, 2, 8, 4, 3, 15, 0, 6, 10,
        10, 13, 8, 9, 4, 5, 11, 12, 7, 2, 14,
    ],
    [
        2, 12, 4, 1, 7, 10, 11, 6, 8, 5, 3, 15, 13, 0, 14, 9, 14, 11, 2, 12, 4, 7, 13, 1, 5, 0, 15,
        10, 3, 9, 8, 6, 4, 2, 1, 11, 10, 13, 7, 8, 15, 9, 12, 5, 6, 3, 0, 14, 11, 8, 12, 7, 1, 14,
        2, 13, 6, 15, 0, 9, 10, 4, 5, 3,
    ],
    [
        12, 1, 10, 15, 9, 2, 6, 8, 0, 13, 3, 4, 14, 7, 5, 11, 10, 15, 4, 2, 7, 12, 9, 5, 6, 1, 13,
        14, 0, 11, 3, 8, 9, 14, 15, 5, 2, 8, 12, 3, 7, 0, 4, 10, 1, 13, 11, 6, 4, 3, 2, 12, 9, 5,
        15, 10, 11, 14, 1, 7, 6, 0, 8, 13,
    ],
    [
        4, 11, 2, 14, 15, 0, 8, 13, 3, 12, 9, 7, 5, 10, 6, 1, 13, 0, 11, 7, 4, 9, 1, 10, 14, 3, 5,
        12, 2, 15, 8, 6, 1, 4, 11, 13, 12, 3, 7, 14, 10, 15, 6, 8, 0, 5, 9, 2, 6, 11, 13, 8, 1, 4,
        10, 7, 9, 5, 0, 15, 14, 2, 3, 12,
    ],
    [
        13, 2, 8, 4, 6, 15, 11, 1, 10, 9, 3, 14, 5, 0, 12, 7, 1, 15, 13, 8, 10, 3, 7, 4, 12, 5, 6,
        11, 0, 14, 9, 2, 7, 11, 4, 1, 9, 12, 14, 2, 0, 6, 10, 13, 15, 3, 5, 8, 2, 1, 14, 7, 4, 10,
        8, 13, 15, 12, 9, 0, 3, 5, 6, 11,
    ],
];

const DES_KEY_RND_SHIFT: [u32; 16] = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];
const DES_KEY_PERM_C: [u32; 28] = [
    56, 48, 40, 32, 24, 16, 8, 0, 57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18, 10, 2, 59,
    51, 43, 35,
];
const DES_KEY_PERM_D: [u32; 28] = [
    62, 54, 46, 38, 30, 22, 14, 6, 61, 53, 45, 37, 29, 21, 13, 5, 60, 52, 44, 36, 28, 20, 12, 4,
    27, 19, 11, 3,
];
const DES_KEY_COMPRESS: [u32; 48] = [
    13, 16, 10, 23, 0, 4, 2, 27, 14, 5, 20, 9, 22, 18, 11, 3, 25, 7, 15, 6, 26, 19, 12, 1, 40, 51,
    30, 36, 46, 54, 29, 39, 50, 44, 32, 47, 43, 48, 38, 55, 33, 52, 45, 41, 49, 35, 28, 31,
];

fn des_bitnum(data: &[u8; 8], b: u32, c: u32) -> u32 {
    (((data[((b / 32) * 4 + 3 - (b % 32) / 8) as usize] as u32) >> (7 - (b % 8))) & 1) << c
}

fn des_bitnum_intr(a: u32, b: u32, c: u32) -> u32 {
    ((a >> (31 - b)) & 1) << c
}

fn des_bitnum_intl(a: u32, b: u32, c: u32) -> u32 {
    ((a << b) & 0x8000_0000) >> c
}

fn des_sbox_bit(a: u32) -> usize {
    ((a & 32) | ((a & 31) >> 1) | ((a & 1) << 4)) as usize
}

fn des_initial_permutation(input: &[u8; 8]) -> (u32, u32) {
    let a = des_bitnum(input, 57, 31)
        | des_bitnum(input, 49, 30)
        | des_bitnum(input, 41, 29)
        | des_bitnum(input, 33, 28)
        | des_bitnum(input, 25, 27)
        | des_bitnum(input, 17, 26)
        | des_bitnum(input, 9, 25)
        | des_bitnum(input, 1, 24)
        | des_bitnum(input, 59, 23)
        | des_bitnum(input, 51, 22)
        | des_bitnum(input, 43, 21)
        | des_bitnum(input, 35, 20)
        | des_bitnum(input, 27, 19)
        | des_bitnum(input, 19, 18)
        | des_bitnum(input, 11, 17)
        | des_bitnum(input, 3, 16)
        | des_bitnum(input, 61, 15)
        | des_bitnum(input, 53, 14)
        | des_bitnum(input, 45, 13)
        | des_bitnum(input, 37, 12)
        | des_bitnum(input, 29, 11)
        | des_bitnum(input, 21, 10)
        | des_bitnum(input, 13, 9)
        | des_bitnum(input, 5, 8)
        | des_bitnum(input, 63, 7)
        | des_bitnum(input, 55, 6)
        | des_bitnum(input, 47, 5)
        | des_bitnum(input, 39, 4)
        | des_bitnum(input, 31, 3)
        | des_bitnum(input, 23, 2)
        | des_bitnum(input, 15, 1)
        | des_bitnum(input, 7, 0);
    let b = des_bitnum(input, 56, 31)
        | des_bitnum(input, 48, 30)
        | des_bitnum(input, 40, 29)
        | des_bitnum(input, 32, 28)
        | des_bitnum(input, 24, 27)
        | des_bitnum(input, 16, 26)
        | des_bitnum(input, 8, 25)
        | des_bitnum(input, 0, 24)
        | des_bitnum(input, 58, 23)
        | des_bitnum(input, 50, 22)
        | des_bitnum(input, 42, 21)
        | des_bitnum(input, 34, 20)
        | des_bitnum(input, 26, 19)
        | des_bitnum(input, 18, 18)
        | des_bitnum(input, 10, 17)
        | des_bitnum(input, 2, 16)
        | des_bitnum(input, 60, 15)
        | des_bitnum(input, 52, 14)
        | des_bitnum(input, 44, 13)
        | des_bitnum(input, 36, 12)
        | des_bitnum(input, 28, 11)
        | des_bitnum(input, 20, 10)
        | des_bitnum(input, 12, 9)
        | des_bitnum(input, 4, 8)
        | des_bitnum(input, 62, 7)
        | des_bitnum(input, 54, 6)
        | des_bitnum(input, 46, 5)
        | des_bitnum(input, 38, 4)
        | des_bitnum(input, 30, 3)
        | des_bitnum(input, 22, 2)
        | des_bitnum(input, 14, 1)
        | des_bitnum(input, 6, 0);
    (a, b)
}

fn des_inverse_permutation(s0: u32, s1: u32) -> [u8; 8] {
    let mut data = [0u8; 8];
    data[3] = (des_bitnum_intr(s1, 7, 7)
        | des_bitnum_intr(s0, 7, 6)
        | des_bitnum_intr(s1, 15, 5)
        | des_bitnum_intr(s0, 15, 4)
        | des_bitnum_intr(s1, 23, 3)
        | des_bitnum_intr(s0, 23, 2)
        | des_bitnum_intr(s1, 31, 1)
        | des_bitnum_intr(s0, 31, 0)) as u8;
    data[2] = (des_bitnum_intr(s1, 6, 7)
        | des_bitnum_intr(s0, 6, 6)
        | des_bitnum_intr(s1, 14, 5)
        | des_bitnum_intr(s0, 14, 4)
        | des_bitnum_intr(s1, 22, 3)
        | des_bitnum_intr(s0, 22, 2)
        | des_bitnum_intr(s1, 30, 1)
        | des_bitnum_intr(s0, 30, 0)) as u8;
    data[1] = (des_bitnum_intr(s1, 5, 7)
        | des_bitnum_intr(s0, 5, 6)
        | des_bitnum_intr(s1, 13, 5)
        | des_bitnum_intr(s0, 13, 4)
        | des_bitnum_intr(s1, 21, 3)
        | des_bitnum_intr(s0, 21, 2)
        | des_bitnum_intr(s1, 29, 1)
        | des_bitnum_intr(s0, 29, 0)) as u8;
    data[0] = (des_bitnum_intr(s1, 4, 7)
        | des_bitnum_intr(s0, 4, 6)
        | des_bitnum_intr(s1, 12, 5)
        | des_bitnum_intr(s0, 12, 4)
        | des_bitnum_intr(s1, 20, 3)
        | des_bitnum_intr(s0, 20, 2)
        | des_bitnum_intr(s1, 28, 1)
        | des_bitnum_intr(s0, 28, 0)) as u8;
    data[7] = (des_bitnum_intr(s1, 3, 7)
        | des_bitnum_intr(s0, 3, 6)
        | des_bitnum_intr(s1, 11, 5)
        | des_bitnum_intr(s0, 11, 4)
        | des_bitnum_intr(s1, 19, 3)
        | des_bitnum_intr(s0, 19, 2)
        | des_bitnum_intr(s1, 27, 1)
        | des_bitnum_intr(s0, 27, 0)) as u8;
    data[6] = (des_bitnum_intr(s1, 2, 7)
        | des_bitnum_intr(s0, 2, 6)
        | des_bitnum_intr(s1, 10, 5)
        | des_bitnum_intr(s0, 10, 4)
        | des_bitnum_intr(s1, 18, 3)
        | des_bitnum_intr(s0, 18, 2)
        | des_bitnum_intr(s1, 26, 1)
        | des_bitnum_intr(s0, 26, 0)) as u8;
    data[5] = (des_bitnum_intr(s1, 1, 7)
        | des_bitnum_intr(s0, 1, 6)
        | des_bitnum_intr(s1, 9, 5)
        | des_bitnum_intr(s0, 9, 4)
        | des_bitnum_intr(s1, 17, 3)
        | des_bitnum_intr(s0, 17, 2)
        | des_bitnum_intr(s1, 25, 1)
        | des_bitnum_intr(s0, 25, 0)) as u8;
    data[4] = (des_bitnum_intr(s1, 0, 7)
        | des_bitnum_intr(s0, 0, 6)
        | des_bitnum_intr(s1, 8, 5)
        | des_bitnum_intr(s0, 8, 4)
        | des_bitnum_intr(s1, 16, 3)
        | des_bitnum_intr(s0, 16, 2)
        | des_bitnum_intr(s1, 24, 1)
        | des_bitnum_intr(s0, 24, 0)) as u8;
    data
}

fn des_f(mut state: u32, key: [u8; 6]) -> u32 {
    let t1 = des_bitnum_intl(state, 31, 0)
        | ((state & 0xF000_0000) >> 1)
        | des_bitnum_intl(state, 4, 5)
        | des_bitnum_intl(state, 3, 6)
        | ((state & 0x0F00_0000) >> 3)
        | des_bitnum_intl(state, 8, 11)
        | des_bitnum_intl(state, 7, 12)
        | ((state & 0x00F0_0000) >> 5)
        | des_bitnum_intl(state, 12, 17)
        | des_bitnum_intl(state, 11, 18)
        | ((state & 0x000F_0000) >> 7)
        | des_bitnum_intl(state, 16, 23);
    let t2 = des_bitnum_intl(state, 15, 0)
        | ((state & 0x0000_F000) << 15)
        | des_bitnum_intl(state, 20, 5)
        | des_bitnum_intl(state, 19, 6)
        | ((state & 0x0000_0F00) << 13)
        | des_bitnum_intl(state, 24, 11)
        | des_bitnum_intl(state, 23, 12)
        | ((state & 0x0000_00F0) << 11)
        | des_bitnum_intl(state, 28, 17)
        | des_bitnum_intl(state, 27, 18)
        | ((state & 0x0000_000F) << 9)
        | des_bitnum_intl(state, 0, 23);

    let lrg = [
        (((t1 >> 24) & 0xFF) as u8) ^ key[0],
        (((t1 >> 16) & 0xFF) as u8) ^ key[1],
        (((t1 >> 8) & 0xFF) as u8) ^ key[2],
        (((t2 >> 24) & 0xFF) as u8) ^ key[3],
        (((t2 >> 16) & 0xFF) as u8) ^ key[4],
        (((t2 >> 8) & 0xFF) as u8) ^ key[5],
    ];

    let s = |index: usize, value: u32| DES_SBOX[index][des_sbox_bit(value)];
    state = (s(0, (lrg[0] >> 2) as u32) << 28)
        | (s(1, (((lrg[0] & 0x03) as u32) << 4) | ((lrg[1] >> 4) as u32)) << 24)
        | (s(2, (((lrg[1] & 0x0F) as u32) << 2) | ((lrg[2] >> 6) as u32)) << 20)
        | (s(3, (lrg[2] & 0x3F) as u32) << 16)
        | (s(4, (lrg[3] >> 2) as u32) << 12)
        | (s(5, (((lrg[3] & 0x03) as u32) << 4) | ((lrg[4] >> 4) as u32)) << 8)
        | (s(6, (((lrg[4] & 0x0F) as u32) << 2) | ((lrg[5] >> 6) as u32)) << 4)
        | s(7, (lrg[5] & 0x3F) as u32);

    des_bitnum_intl(state, 15, 0)
        | des_bitnum_intl(state, 6, 1)
        | des_bitnum_intl(state, 19, 2)
        | des_bitnum_intl(state, 20, 3)
        | des_bitnum_intl(state, 28, 4)
        | des_bitnum_intl(state, 11, 5)
        | des_bitnum_intl(state, 27, 6)
        | des_bitnum_intl(state, 16, 7)
        | des_bitnum_intl(state, 0, 8)
        | des_bitnum_intl(state, 14, 9)
        | des_bitnum_intl(state, 22, 10)
        | des_bitnum_intl(state, 25, 11)
        | des_bitnum_intl(state, 4, 12)
        | des_bitnum_intl(state, 17, 13)
        | des_bitnum_intl(state, 30, 14)
        | des_bitnum_intl(state, 9, 15)
        | des_bitnum_intl(state, 1, 16)
        | des_bitnum_intl(state, 7, 17)
        | des_bitnum_intl(state, 23, 18)
        | des_bitnum_intl(state, 13, 19)
        | des_bitnum_intl(state, 31, 20)
        | des_bitnum_intl(state, 26, 21)
        | des_bitnum_intl(state, 2, 22)
        | des_bitnum_intl(state, 8, 23)
        | des_bitnum_intl(state, 18, 24)
        | des_bitnum_intl(state, 12, 25)
        | des_bitnum_intl(state, 29, 26)
        | des_bitnum_intl(state, 5, 27)
        | des_bitnum_intl(state, 21, 28)
        | des_bitnum_intl(state, 10, 29)
        | des_bitnum_intl(state, 3, 30)
        | des_bitnum_intl(state, 24, 31)
}

fn des_crypt(input: &[u8; 8], key: &[[u8; 6]; 16]) -> [u8; 8] {
    let (mut s0, mut s1) = des_initial_permutation(input);
    for round_key in key.iter().take(15) {
        let prev_s1 = s1;
        s1 = des_f(s1, *round_key) ^ s0;
        s0 = prev_s1;
    }
    s0 = des_f(s1, key[15]) ^ s0;
    des_inverse_permutation(s0, s1)
}

fn des_key_schedule(key: &[u8; 8], decrypt: bool) -> [[u8; 6]; 16] {
    let mut schedule = [[0u8; 6]; 16];
    let mut c = 0u32;
    for i in 0..28 {
        c |= des_bitnum(key, DES_KEY_PERM_C[i], 31 - i as u32);
    }
    let mut d = 0u32;
    for i in 0..28 {
        d |= des_bitnum(key, DES_KEY_PERM_D[i], 31 - i as u32);
    }
    for i in 0..16 {
        let shift = DES_KEY_RND_SHIFT[i];
        c = ((c << shift) | (c >> (28 - shift))) & 0xFFFF_FFF0;
        d = ((d << shift) | (d >> (28 - shift))) & 0xFFFF_FFF0;
        let togen = if decrypt { 15 - i } else { i };
        schedule[togen] = [0; 6];
        for j in 0..24 {
            schedule[togen][j / 8] |=
                des_bitnum_intr(c, DES_KEY_COMPRESS[j], 7 - (j % 8) as u32) as u8;
        }
        for j in 24..48 {
            schedule[togen][j / 8] |=
                des_bitnum_intr(d, DES_KEY_COMPRESS[j] - 27, 7 - (j % 8) as u32) as u8;
        }
    }
    schedule
}

fn triple_des_key_setup(key: &[u8; 24], decrypt: bool) -> [[[u8; 6]; 16]; 3] {
    let k0: [u8; 8] = key[0..8].try_into().unwrap();
    let k1: [u8; 8] = key[8..16].try_into().unwrap();
    let k2: [u8; 8] = key[16..24].try_into().unwrap();
    if decrypt {
        [
            des_key_schedule(&k2, true),
            des_key_schedule(&k1, false),
            des_key_schedule(&k0, true),
        ]
    } else {
        [
            des_key_schedule(&k0, false),
            des_key_schedule(&k1, true),
            des_key_schedule(&k2, false),
        ]
    }
}

fn triple_des_crypt(data: &[u8; 8], key: &[[[u8; 6]; 16]; 3]) -> [u8; 8] {
    let mut block = *data;
    for round in key {
        block = des_crypt(&block, round);
    }
    block
}

fn triple_des_ecb_decrypt(data: &[u8], key: &[u8; 24]) -> Vec<u8> {
    let schedule = triple_des_key_setup(key, true);
    let n = data.len() / 8 * 8;
    let mut out = Vec::with_capacity(data.len());
    for chunk in data[..n].chunks_exact(8) {
        let block: [u8; 8] = chunk.try_into().unwrap();
        out.extend_from_slice(&triple_des_crypt(&block, &schedule));
    }
    out.extend_from_slice(&data[n..]);
    out
}

// =============================================================================
// Decrypt pipeline

fn try_hex_decode(data: &[u8]) -> Option<Vec<u8>> {
    let trimmed = data.trim_ascii();
    if trimmed.len() < 16 || trimmed.len() % 2 != 0 {
        return None;
    }
    let limited = if trimmed.len() > (1 << 20) {
        &trimmed[..1 << 20]
    } else {
        trimmed
    };
    if limited.len() % 2 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity(limited.len() / 2);
    for pair in limited.chunks_exact(2) {
        let hi = hex_digit(pair[0])?;
        let lo = hex_digit(pair[1])?;
        out.push((hi << 4) | lo);
    }
    (!out.is_empty()).then_some(out)
}

fn hex_digit(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn adler32(data: &[u8]) -> u32 {
    let mut a = 1u32;
    let mut b = 0u32;
    for &byte in data {
        a = (a + byte as u32) % 65521;
        b = (b + a) % 65521;
    }
    (b << 16) | a
}

fn read_limited<R: Read>(mut reader: R, limit: usize) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let mut buffer = [0u8; 8192];
    loop {
        let read = reader.read(&mut buffer).ok()?;
        if read == 0 {
            return Some(out);
        }
        if out.len().saturating_add(read) > limit {
            return None;
        }
        out.extend_from_slice(&buffer[..read]);
    }
}

fn try_zlib(data: &[u8]) -> Option<Vec<u8>> {
    let mut decoder = ZlibDecoder::new(data);
    let out = read_limited(&mut decoder, MAX_ZLIB_OUTPUT)?;
    let consumed = decoder.total_in() as usize;
    if consumed < 6 || consumed > data.len() {
        return None;
    }
    // flate2/miniz_oxide can return the decompressed prefix without rejecting a
    // missing or corrupt Adler-32 trailer, so verify it explicitly.
    let expected = u32::from_be_bytes(data[consumed - 4..consumed].try_into().ok()?);
    if adler32(&out) != expected {
        return None;
    }
    looks_like_qrc(&out).then_some(out)
}

fn try_deflate(data: &[u8]) -> Option<Vec<u8>> {
    let mut decoder = DeflateDecoder::new(data);
    let out = read_limited(&mut decoder, MAX_ZLIB_OUTPUT)?;
    let consumed = decoder.total_in() as usize;
    if consumed == 0 {
        return None;
    }
    looks_like_qrc(&out).then_some(out)
}

fn try_inflate(data: &[u8]) -> Option<Vec<u8>> {
    const MAX_SKIP: usize = 8;
    for skip in 0..=MAX_SKIP {
        if skip + 2 > data.len() {
            break;
        }
        let candidate = &data[skip..];
        if let Some(out) = try_zlib(candidate) {
            return Some(out);
        }
        if let Some(out) = try_deflate(candidate) {
            return Some(out);
        }
    }
    None
}

fn payload_candidates(data: &[u8]) -> Vec<&[u8]> {
    let mut out = vec![data];
    let head = &data[..data.len().min(64)];
    if let Some(newline) = head.iter().position(|&b| b == b'\n') {
        out.push(&data[newline + 1..]);
    }
    if data.starts_with(b"[offset:") {
        if let Some(newline) = data[..data.len().min(64)].iter().position(|&b| b == b'\n') {
            out.push(&data[newline + 1..]);
        }
    }
    out
}

fn decode_inner(data: &[u8]) -> Option<Vec<u8>> {
    for candidate in payload_candidates(data) {
        if looks_like_qrc(candidate) {
            return Some(candidate.to_vec());
        }
        if let Some(out) = try_inflate(candidate) {
            return Some(out);
        }
        if let Some(hex) = try_hex_decode(candidate) {
            if looks_like_qrc(&hex) {
                return Some(hex);
            }
            if let Some(out) = try_inflate(&hex) {
                return Some(out);
            }
            let decrypted = triple_des_ecb_decrypt(&hex, TRIPLE_DES_KEY);
            if let Some(out) = try_inflate(&decrypted) {
                return Some(out);
            }
        }
        let decrypted = triple_des_ecb_decrypt(candidate, TRIPLE_DES_KEY);
        if let Some(out) = try_inflate(&decrypted) {
            return Some(out);
        }
        if looks_like_qrc(&decrypted) {
            return Some(decrypted);
        }
    }
    None
}

pub fn decrypt(raw: &[u8]) -> Option<Vec<u8>> {
    if raw.is_empty() || is_utf16_bom(raw) {
        return None;
    }
    let raw = strip_bom(raw);
    if looks_like_qrc(raw) {
        return Some(raw.to_vec());
    }
    let unwrapped = qmc1_xor(raw);
    if looks_like_qrc(&unwrapped) {
        return Some(unwrapped);
    }
    decode_inner(&unwrapped).or_else(|| decode_inner(raw))
}

// =============================================================================
// QRC XML parser (keeps raw newlines inside LyricContent attributes)

#[derive(Debug, Clone, PartialEq, Eq)]
struct Word {
    start: i64,
    duration: i64,
    text: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Line {
    start: i64,
    duration: i64,
    text: String,
    words: Vec<Word>,
}

#[derive(Debug, Default)]
struct Lyric {
    version: i64,
    title: String,
    artist: String,
    album: String,
    by: String,
    offset: i64,
    header: Vec<String>,
    lines: Vec<Line>,
    translation: Vec<Line>,
}

#[derive(Debug)]
struct Element {
    name: String,
    attrs: HashMap<String, String>,
}

fn ensure_utf8_text(data: &[u8]) -> String {
    String::from_utf8_lossy(strip_bom(data)).into_owned()
}

fn scan_elements(text: &str) -> Vec<Element> {
    let bytes = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        let Some(lt) = bytes[i..].iter().position(|&b| b == b'<') else {
            break;
        };
        i += lt;
        if text[i..].starts_with("<!--") {
            if let Some(end) = text[i..].find("-->") {
                i += end + 3;
                continue;
            }
            break;
        }
        if text[i..].starts_with("<?") || text[i..].starts_with("<!") || text[i..].starts_with("</")
        {
            if let Some(gt) = bytes[i..].iter().position(|&b| b == b'>') {
                i += gt + 1;
                continue;
            }
            break;
        }
        let Some(gt) = find_element_end(text, i) else {
            break;
        };
        let body = &text[i + 1..gt];
        let (name, attrs) = parse_element(body);
        if !name.is_empty() {
            out.push(Element { name, attrs });
        }
        i = gt + 1;
    }
    out
}

fn find_element_end(text: &str, start: usize) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut quote = 0u8;
    let mut i = start + 1;
    while i < bytes.len() {
        let c = bytes[i];
        if quote != 0 {
            if c == quote {
                quote = 0;
            }
        } else if c == b'"' || c == b'\'' {
            quote = c;
        } else if c == b'>' {
            return Some(i);
        }
        i += 1;
    }
    None
}

fn parse_element(raw: &str) -> (String, HashMap<String, String>) {
    let mut body = raw.trim();
    if let Some(stripped) = body.strip_suffix('/') {
        body = stripped.trim_end();
    }
    let bytes = body.as_bytes();
    let mut attrs = HashMap::new();
    let mut i = 0;
    while i < bytes.len() && !is_xml_space(bytes[i]) {
        i += 1;
    }
    let name = body[..i].to_string();
    while i < bytes.len() {
        while i < bytes.len() && is_xml_space(bytes[i]) {
            i += 1;
        }
        let key_start = i;
        while i < bytes.len() && bytes[i] != b'=' && !is_xml_space(bytes[i]) {
            i += 1;
        }
        if key_start == i {
            break;
        }
        let key = body[key_start..i].to_string();
        while i < bytes.len() && is_xml_space(bytes[i]) {
            i += 1;
        }
        if i >= bytes.len() || bytes[i] != b'=' {
            attrs.insert(key, String::new());
            continue;
        }
        i += 1;
        while i < bytes.len() && is_xml_space(bytes[i]) {
            i += 1;
        }
        if i >= bytes.len() {
            attrs.insert(key, String::new());
            break;
        }
        let value = if bytes[i] == b'"' || bytes[i] == b'\'' {
            let quote = bytes[i];
            i += 1;
            let start = i;
            while i < bytes.len() && bytes[i] != quote {
                i += 1;
            }
            let value = &body[start..i];
            if i < bytes.len() {
                i += 1;
            }
            value.to_string()
        } else {
            let start = i;
            while i < bytes.len() && !is_xml_space(bytes[i]) {
                i += 1;
            }
            body[start..i].to_string()
        };
        attrs.insert(key, unescape_xml(&value));
    }
    (name, attrs)
}

fn is_xml_space(byte: u8) -> bool {
    matches!(byte, b' ' | b'\t' | b'\n' | b'\r')
}

fn unescape_xml(value: &str) -> String {
    if !value.contains('&') {
        return value.to_string();
    }
    let mut out = String::with_capacity(value.len());
    let bytes = value.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] != b'&' {
            let ch = value[i..].chars().next().unwrap();
            out.push(ch);
            i += ch.len_utf8();
            continue;
        }
        let Some(semi) = value[i..].find(';') else {
            out.push('&');
            i += 1;
            continue;
        };
        if semi > 12 {
            out.push('&');
            i += 1;
            continue;
        }
        let entity = &value[i + 1..i + semi];
        match entity {
            "amp" => out.push('&'),
            "lt" => out.push('<'),
            "gt" => out.push('>'),
            "quot" => out.push('"'),
            "apos" => out.push('\''),
            _ => {
                if let Some(ch) = numeric_entity(entity) {
                    out.push(ch);
                } else {
                    out.push_str(&value[i..=i + semi]);
                }
            }
        }
        i += semi + 1;
    }
    out
}

fn numeric_entity(entity: &str) -> Option<char> {
    let rest = entity.strip_prefix('#')?;
    let (radix, digits) =
        if let Some(hex) = rest.strip_prefix('x').or_else(|| rest.strip_prefix('X')) {
            (16, hex)
        } else {
            (10, rest)
        };
    if digits.is_empty() {
        return None;
    }
    let value = u32::from_str_radix(digits, radix).ok()?;
    char::from_u32(value)
}

fn parse(data: &[u8]) -> Option<Lyric> {
    let text = ensure_utf8_text(data);
    let elements = scan_elements(&text);
    let mut head: Option<&Element> = None;
    let mut contents: Vec<&Element> = Vec::new();
    for element in &elements {
        if element.name == "QrcHeadInfo" {
            head = Some(element);
        } else if element.name.starts_with("Lyric_") && element.attrs.contains_key("LyricContent") {
            contents.push(element);
        }
    }
    let first = contents.first()?;
    let mut lyric = Lyric::default();
    if let Some(head) = head {
        if let Some(version) = head.attrs.get("Version") {
            let trimmed = version.trim();
            if !trimmed.is_empty() {
                lyric.version = trimmed.parse().ok()?;
            }
        }
    }
    let main = parse_content(first.attrs.get("LyricContent")?);
    for extra in contents.iter().skip(1) {
        let Some(content) = extra.attrs.get("LyricContent") else {
            continue;
        };
        if content.is_empty() {
            continue;
        }
        let parsed = parse_content(content);
        lyric.translation.extend(parsed.lines);
    }
    lyric.header = main.header;
    lyric.lines = main.lines;
    lyric.title = main.tags.get("ti").cloned().unwrap_or_default();
    lyric.artist = main.tags.get("ar").cloned().unwrap_or_default();
    lyric.album = main.tags.get("al").cloned().unwrap_or_default();
    lyric.by = main.tags.get("by").cloned().unwrap_or_default();
    if let Some(offset) = main.tags.get("offset") {
        if let Ok(value) = offset.trim().parse::<i64>() {
            lyric.offset = value;
        }
    }
    Some(lyric)
}

struct ParsedContent {
    header: Vec<String>,
    tags: HashMap<String, String>,
    lines: Vec<Line>,
}

fn parse_content(content: &str) -> ParsedContent {
    let mut parsed = ParsedContent {
        header: Vec::new(),
        tags: HashMap::new(),
        lines: Vec::new(),
    };
    let normalized = content.replace("\r\n", "\n").replace('\r', "\n");
    for raw in normalized.split('\n') {
        let line = raw.trim_end_matches([' ', '\t']);
        if line.is_empty() {
            continue;
        }
        if let Some((start, duration, rest)) = split_line_prefix(line) {
            let words = parse_words(rest);
            let text = join_words(&words, rest);
            parsed.lines.push(Line {
                start,
                duration,
                text,
                words,
            });
            continue;
        }
        parsed.header.push(line.to_string());
        if let Some((key, value)) = split_tag(line) {
            parsed.tags.insert(key, value.to_string());
        }
    }
    parsed
}

fn split_line_prefix(line: &str) -> Option<(i64, i64, &str)> {
    let bytes = line.as_bytes();
    if bytes.len() < 5 || bytes[0] != b'[' {
        return None;
    }
    let end = bytes.iter().position(|&b| b == b']')?;
    let inner = &line[1..end];
    let comma = inner.find(',')?;
    let a: i64 = inner[..comma].trim().parse().ok()?;
    let b: i64 = inner[comma + 1..].trim().parse().ok()?;
    if a < 0 || b < 0 {
        return None;
    }
    Some((a, b, &line[end + 1..]))
}

fn parse_words(text: &str) -> Vec<Word> {
    let bytes = text.as_bytes();
    let mut words = Vec::new();
    let mut chunk_start = 0;
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'(' {
            if let Some((start, duration, end)) = parse_time_tag(text, i) {
                words.push(Word {
                    start,
                    duration,
                    text: text[chunk_start..i].to_string(),
                });
                i = end;
                chunk_start = end;
                continue;
            }
        }
        i += 1;
    }
    if chunk_start < text.len() {
        if let Some(last) = words.last_mut() {
            last.text.push_str(&text[chunk_start..]);
        } else {
            words.push(Word {
                start: 0,
                duration: 0,
                text: text[chunk_start..].to_string(),
            });
        }
    }
    words
}

fn parse_time_tag(text: &str, at: usize) -> Option<(i64, i64, usize)> {
    let bytes = text.as_bytes();
    let mut j = at + 1;
    let mut numbers = Vec::with_capacity(3);
    loop {
        let start = j;
        while j < bytes.len() && bytes[j].is_ascii_digit() {
            j += 1;
        }
        if start == j || j >= bytes.len() {
            return None;
        }
        let number: i64 = text[start..j].parse().ok()?;
        numbers.push(number);
        match bytes[j] {
            b',' => j += 1,
            b')' if numbers.len() >= 2 => return Some((numbers[0], numbers[1], j + 1)),
            _ => return None,
        }
    }
}

fn join_words(words: &[Word], raw: &str) -> String {
    if words.is_empty() {
        return raw.to_string();
    }
    words.iter().map(|word| word.text.as_str()).collect()
}

fn split_tag(line: &str) -> Option<(String, &str)> {
    if line.len() < 4 || !line.starts_with('[') || !line.ends_with(']') {
        return None;
    }
    let inner = &line[1..line.len() - 1];
    let colon = inner.find(':')?;
    if colon == 0 {
        return None;
    }
    let key = inner[..colon].trim().to_ascii_lowercase();
    Some((key, &inner[colon + 1..]))
}

fn has_header_tag(lyric: &Lyric, key: &str) -> bool {
    lyric
        .header
        .iter()
        .any(|line| split_tag(line).is_some_and(|(tag, _)| tag == key))
}

fn format_timestamp(milliseconds: i64) -> String {
    let ms = milliseconds.max(0);
    let cs = ms / 10;
    format!("{:02}:{:02}.{:02}", cs / 6000, (cs / 100) % 60, cs % 100)
}

fn write_lrc(lyric: &Lyric) -> String {
    let mut out = String::new();
    let mut add_tag = |key: &str, value: &str| {
        if !value.is_empty() && !has_header_tag(lyric, key) {
            out.push_str(&format!("[{key}:{value}]\n"));
        }
    };
    add_tag("ti", &lyric.title);
    add_tag("ar", &lyric.artist);
    add_tag("al", &lyric.album);
    add_tag("by", &lyric.by);
    if !has_header_tag(lyric, "offset") {
        out.push_str(&format!("[offset:{}]\n", lyric.offset));
    }
    for header in &lyric.header {
        out.push_str(header);
        out.push('\n');
    }
    out.push('\n');

    let mut translations: HashMap<i64, Vec<&str>> = HashMap::new();
    for line in &lyric.translation {
        if !line.text.is_empty() {
            translations.entry(line.start).or_default().push(&line.text);
        }
    }
    for line in &lyric.lines {
        out.push('[');
        out.push_str(&format_timestamp(line.start));
        out.push(']');
        out.push_str(&line.text);
        out.push('\n');
        if let Some(extras) = translations.get(&line.start) {
            for extra in extras {
                out.push('[');
                out.push_str(&format_timestamp(line.start));
                out.push(']');
                out.push_str(extra);
                out.push('\n');
            }
        }
    }
    out
}

/// Decode one QRC cache file into LRC text. `None` means the input was not a
/// valid/decodable QRC file, or the decoded lyrics exceed the size bound.
pub fn decode_to_lrc(raw: &[u8]) -> Option<String> {
    let xml = decrypt(raw)?;
    if xml.len() > MAX_DECRYPTED_LYRIC_BYTES * 4 {
        return None;
    }
    let lyric = parse(&xml)?;
    if lyric.lines.is_empty() {
        return None;
    }
    let lrc = write_lrc(&lyric);
    (lrc.len() <= MAX_DECRYPTED_LYRIC_BYTES).then_some(lrc)
}

#[cfg(test)]
pub(crate) fn encode_for_test(xml: &[u8]) -> Vec<u8> {
    use flate2::Compression;
    use flate2::write::ZlibEncoder;
    use std::io::Write;

    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
    encoder.write_all(xml).unwrap();
    let compressed = encoder.finish().unwrap();
    let key: [u8; 24] = *TRIPLE_DES_KEY;
    let schedule = triple_des_key_setup(&key, false);
    let mut cipher = Vec::with_capacity(compressed.len());
    for chunk in compressed.chunks(8) {
        let mut block = [0u8; 8];
        block[..chunk.len()].copy_from_slice(chunk);
        cipher.extend_from_slice(&triple_des_crypt(&block, &schedule));
    }
    let mut payload = b"[offset:0]\n".to_vec();
    payload.extend_from_slice(&cipher);
    qmc1_xor(&payload)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_xml() -> Vec<u8> {
        concat!(
            "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n",
            "<QrcInfos>\n",
            "<QrcHeadInfo SaveTime=\"180\" Version=\"100\"/>\n",
            "<LyricInfo LyricCount=\"1\">\n",
            "<Lyric_1 LyricType=\"1\" LyricContent=\"[ti:Test Song]\n",
            "[ar:Test Artist]\n",
            "[al:Test Album]\n",
            "[offset:0]\n",
            "[1000,2000]Hello (1000,500)world(1500,500)\n",
            "[3000,1000]Second line\n",
            "\"/>\n",
            "</LyricInfo>\n",
            "</QrcInfos>"
        )
        .as_bytes()
        .to_vec()
    }

    fn encrypt_qrc(xml: &[u8]) -> Vec<u8> {
        encode_for_test(xml)
    }

    #[test]
    fn qmc1_mask_is_reversible() {
        let plain = b"[offset:0]\nsynthetic qmc1 payload";
        let encoded = qmc1_xor(plain);
        assert_ne!(encoded, plain);
        assert_eq!(qmc1_xor(&encoded), plain);
    }

    #[test]
    fn decrypts_plain_and_qmc1_wrapped_payloads() {
        let xml = sample_xml();
        assert_eq!(decrypt(&xml).unwrap(), xml);

        let mut wrapped = b"[offset:0]\n".to_vec();
        wrapped.extend_from_slice(&xml);
        let encoded = qmc1_xor(&wrapped);
        let decoded = decrypt(&encoded).unwrap();
        assert!(looks_like_qrc(&decoded));
    }

    #[test]
    fn decrypts_custom_des_qmc1_payload_to_lrc() {
        let xml = sample_xml();
        let encrypted = encrypt_qrc(&xml);
        assert_eq!(decrypt(&encrypted).unwrap(), xml);
        let lrc = decode_to_lrc(&encrypted).unwrap();
        assert!(lrc.contains("[ti:Test Song]\n"));
        assert!(lrc.contains("[ar:Test Artist]\n"));
        assert!(lrc.contains("[offset:0]\n"));
        assert!(lrc.contains("[00:01.00]Hello world\n"));
        assert!(lrc.contains("[00:03.00]Second line\n"));
    }

    #[test]
    fn decrypts_hex_payload() {
        let encrypted = encrypt_qrc(&sample_xml());
        let unwrapped = qmc1_xor(&encrypted);
        let inner = &unwrapped[11..];
        let hexed: Vec<u8> = inner
            .iter()
            .flat_map(|b| format!("{b:02x}").into_bytes())
            .collect();
        assert_eq!(decrypt(&hexed).unwrap(), sample_xml());
    }

    #[test]
    fn rejects_invalid_and_truncated_payloads() {
        assert!(decrypt(&[]).is_none());
        assert!(decrypt(&[0xFF, 0xFE, b'a', 0]).is_none());
        assert!(decrypt(&[0x98, 0x25, 0xB0, 0xAC, 0xE3, 0x02, 0x83, 0x68, 0xE8, 0xFC]).is_none());
        let encrypted = encrypt_qrc(&sample_xml());
        for n in [1, 10, 11, 64, 200, encrypted.len() / 2] {
            assert!(decrypt(&encrypted[..n]).is_none(), "truncated to {n}");
        }
    }

    #[test]
    fn parses_words_newlines_translations_and_parentheses() {
        let xml = concat!(
            "<QrcInfos><QrcHeadInfo Version=\"100\"/>",
            "<LyricInfo><Lyric_1 LyricType=\"1\" LyricContent=\"[ti:T]\n[ar:A]\n",
            "[0,1000]情(0,349)剑(349,349)\n[1000,1000](1000,500)SevenSense(1500,499)\"/>",
            "<Lyric_2 LyricType=\"2\" LyricContent=\"[0,1000]translation\"/>",
            "</LyricInfo></QrcInfos>"
        )
        .as_bytes();
        let lyric = parse(xml).unwrap();
        assert_eq!(lyric.header, vec!["[ti:T]", "[ar:A]"]);
        assert_eq!(lyric.lines.len(), 2);
        assert_eq!(lyric.lines[0].text, "情剑");
        assert_eq!(lyric.lines[0].words.len(), 2);
        assert_eq!(lyric.lines[1].text, "SevenSense");
        let lrc = decode_to_lrc(xml).unwrap();
        assert!(lrc.contains("[00:00.00]情剑\n[00:00.00]translation\n"));
        assert!(lrc.contains("[00:01.00]SevenSense\n"));
    }

    #[test]
    fn formats_timestamps_and_merges_translations() {
        assert_eq!(format_timestamp(-5), "00:00.00");
        assert_eq!(format_timestamp(0), "00:00.00");
        assert_eq!(format_timestamp(12350), "00:12.35");
        assert_eq!(format_timestamp(4540), "00:04.54");
        assert_eq!(format_timestamp(203906), "03:23.90");
        let lyric = parse(
            b"<QrcInfos><QrcHeadInfo Version=\"100\"/><Lyric_1 LyricContent=\"[ti:Title]\n[0,1000]original\n\"/></QrcInfos>",
        )
        .unwrap();
        assert_eq!(lyric.title, "Title");
        assert_eq!(lyric.lines.len(), 1);
        let lrc = write_lrc(&lyric);
        assert!(lrc.starts_with("[offset:0]\n[ti:Title]\n\n[00:00.00]original\n"));
    }
}
