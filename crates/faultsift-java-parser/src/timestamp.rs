use crate::{
    AbsoluteInstant, JavaLogProfile, LocalDateTimeParts, ParsedTimestamp, TimestampTimezone,
};

/// Punctuation belongs to the shell. Digits and calendar/offset values are
/// validated independently after the complete header shell has been located.
pub(crate) fn punctuation(profile: JavaLogProfile, index: usize) -> Option<u8> {
    match index {
        4 | 7 => Some(b'-'),
        10 => Some(if profile == JavaLogProfile::SpringBootModern {
            b'T'
        } else {
            b' '
        }),
        13 | 16 => Some(b':'),
        19 => Some(if profile == JavaLogProfile::LogbackDateThreadLevelLogger {
            b','
        } else {
            b'.'
        }),
        26 => Some(b':'),
        _ => None,
    }
}

pub(crate) fn parse(bytes: &[u8], profile: JavaLogProfile) -> Option<ParsedTimestamp> {
    let year = digits(&bytes[0..4])? as u16;
    let month = digits(&bytes[5..7])? as u8;
    let day = digits(&bytes[8..10])? as u8;
    let hour = digits(&bytes[11..13])? as u8;
    let minute = digits(&bytes[14..16])? as u8;
    let second = digits(&bytes[17..19])? as u8;
    let fractional_value = digits(&bytes[20..23])?;
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    let days = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if leap {
                29
            } else {
                28
            }
        }
        _ => return None,
    };
    if day == 0 || day > days || hour > 23 || minute > 59 || second > 59 {
        return None;
    }
    let timezone = if profile == JavaLogProfile::SpringBootModern {
        let seconds = if bytes.len() == 24 {
            0
        } else {
            let hours = digits(&bytes[24..26])?;
            let minutes = digits(&bytes[27..29])?;
            if hours > 23 || minutes > 59 {
                return None;
            }
            let magnitude = (hours * 3600 + minutes * 60) as i32;
            if bytes[23] == b'-' {
                -magnitude
            } else {
                magnitude
            }
        };
        TimestampTimezone::ExplicitOffset { seconds }
    } else {
        TimestampTimezone::UnspecifiedTimezone
    };
    Some(ParsedTimestamp {
        local: LocalDateTimeParts {
            year,
            month,
            day,
            hour,
            minute,
            second,
        },
        fractional_value,
        fractional_precision: 3,
        timezone,
    })
}

fn digits(bytes: &[u8]) -> Option<u32> {
    bytes.iter().try_fold(0_u32, |value, byte| {
        byte.is_ascii_digit()
            .then(|| value * 10 + u32::from(byte - b'0'))
    })
}

impl ParsedTimestamp {
    /// Converts only an explicitly offset timestamp. Four-digit proleptic
    /// Gregorian years (including ISO year 0000) and offsets below 24 hours are
    /// bounded; arithmetic is checked here as well. No OS timezone is queried.
    pub fn absolute_instant(self) -> Option<AbsoluteInstant> {
        let TimestampTimezone::ExplicitOffset { seconds } = self.timezone else {
            return None;
        };
        Some(AbsoluteInstant {
            unix_seconds: self.civil_seconds()?.checked_sub(i64::from(seconds))?,
            nanosecond: self.fractional_value.checked_mul(1_000_000)?,
        })
    }

    /// Whole Gregorian wall-clock seconds relative to local 1970-01-01 midnight.
    /// This coordinate has no timezone and does not identify an absolute instant.
    pub fn civil_seconds(self) -> Option<i64> {
        // March-based Gregorian eras, with floor division for year 0000's Jan/Feb.
        let local = self.local;
        let year = i64::from(local.year) - i64::from(local.month <= 2);
        let era = year.div_euclid(400);
        let year_of_era = year - era * 400;
        let month = i64::from(local.month) + if local.month > 2 { -3 } else { 9 };
        let day_of_year = (153 * month + 2) / 5 + i64::from(local.day) - 1;
        let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
        let days = era
            .checked_mul(146_097)?
            .checked_add(day_of_era)?
            .checked_sub(719_468)?;
        days.checked_mul(86_400)?.checked_add(
            i64::from(local.hour) * 3600 + i64::from(local.minute) * 60 + i64::from(local.second),
        )
    }
}
