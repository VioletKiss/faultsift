use faultsift_core::{
    patterns::{BudgetResource, PatternError},
    timeline::{CapacityResource, TimelineError},
};
use faultsift_file_access::{FileAccessError, StaleReason};
use faultsift_java_parser::JavaParserError;
use faultsift_line_access::LineAccessError;
use std::io::ErrorKind;

pub(crate) type Reply<T> = Result<T, CommandError>;

// Only fixed text and configured limits cross IPC. Core errors can contain paths and OS details.
#[derive(Debug, serde::Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub(crate) enum CommandError {
    FileChanged(ChangeNotice),
    SessionExpired(&'static str),
    Retryable(&'static str),
    Other(&'static str),
    #[serde(rename = "other")]
    Capacity(CapacityNotice),
}

#[derive(Debug)]
pub(crate) enum ChangeNotice {
    Current(StaleReason),
    Opening(StaleReason),
}

impl serde::Serialize for ChangeNotice {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(match self {
            Self::Opening(StaleReason::Missing) => "本次选择的日志已移走或删除，请重新选择文件。",
            Self::Opening(StaleReason::Unverifiable) => {
                "无法确认本次选择的日志是否有变化，请检查访问权限并重新打开。"
            }
            Self::Opening(_) => "本次选择的日志已变化，请重新打开。",
            Self::Current(StaleReason::Missing) => "原日志已移走或删除，请重新选择文件。",
            Self::Current(StaleReason::Unverifiable) => {
                "无法确认日志是否有变化，请检查访问权限并重新打开。"
            }
            Self::Current(_) => "日志文件已变化，请重新打开。",
        })
    }
}

#[derive(Debug)]
pub(crate) enum CapacityNotice {
    Timeline(CapacityResource, usize),
    Patterns(BudgetResource, usize),
}

impl serde::Serialize for CapacityNotice {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            Self::Timeline(CapacityResource::Buckets, limit) => serializer.collect_str(&format_args!(
                "时间线活跃分钟数达到容量上限（{limit} 分钟），请选择时间范围更短的日志分片。"
            )),
            Self::Timeline(CapacityResource::PatternBuckets, limit) => serializer.collect_str(&format_args!(
                "分钟与故障模式的不同组合达到容量上限（{limit} 组），请选择时间范围更短的日志分片。"
            )),
            Self::Patterns(BudgetResource::Patterns, limit) => serializer.collect_str(&format_args!(
                "故障模式种数达到容量上限（{limit} 种），请选择包含较少故障模式的日志分片。"
            )),
            Self::Patterns(BudgetResource::TableBytes, limit) => serializer.collect_str(&format_args!(
                "模式表容量上限为 {limit} 字节，无法容纳更多模式。请选择包含较少故障模式的日志分片。"
            )),
        }
    }
}

impl CommandError {
    pub const EXPIRED: Self = Self::SessionExpired("文件会话已关闭或已替换，请重新打开日志。");
    const MEMORY: Self = Self::Other("可用内存不足，请释放内存后重试。");

    pub fn during_open(self) -> Self {
        match self {
            Self::FileChanged(ChangeNotice::Current(reason)) => {
                Self::FileChanged(ChangeNotice::Opening(reason))
            }
            other => other,
        }
    }
}

impl From<&'static str> for CommandError {
    fn from(message: &'static str) -> Self {
        Self::Other(message)
    }
}

impl From<StaleReason> for CommandError {
    fn from(reason: StaleReason) -> Self {
        Self::FileChanged(ChangeNotice::Current(reason))
    }
}

impl From<FileAccessError> for CommandError {
    fn from(error: FileAccessError) -> Self {
        use FileAccessError::*;
        match error {
            StaleSnapshot { reason } => reason.into(),
            // Both failures permanently invalidate the snapshot, even on the first failed read.
            ValidationFailed { .. } => StaleReason::Unverifiable.into(),
            UnexpectedEof { .. } => StaleReason::UnexpectedEof.into(),
            ReadFailed { .. } => Self::Retryable("读取日志失败，请检查文件是否可访问后重试。"),
            OpenFailed { source, .. }
            | MetadataFailed { source, .. }
            | IdentityFailed { source, .. } => match source.kind() {
                ErrorKind::NotFound => Self::Other("找不到日志文件，请确认文件位置并重新选择。"),
                ErrorKind::PermissionDenied => {
                    Self::Other("无法访问日志文件，请检查读取权限或选择其他文件。")
                }
                _ => Self::Retryable("无法打开日志，请检查文件是否可访问后重试。"),
            },
            UnsupportedFileType { .. } => Self::Other("请选择本地的普通日志文件。"),
            AllocationFailed { .. } => Self::MEMORY,
            _ => Self::Other("无法读取指定的日志内容，请重新选择文件。"),
        }
    }
}

impl From<LineAccessError> for CommandError {
    fn from(error: LineAccessError) -> Self {
        match error {
            LineAccessError::FileAccess(source) => source.into(),
            LineAccessError::UnexpectedScannerEof { .. } => StaleReason::UnexpectedEof.into(),
            LineAccessError::ScanBufferAllocationFailed { .. } => Self::MEMORY,
            _ => Self::Other("无法扫描日志，请重新选择文件。"),
        }
    }
}

impl From<TimelineError> for CommandError {
    fn from(error: TimelineError) -> Self {
        use TimelineError::*;
        match error {
            Patterns(PatternError::Source(source)) => source.into(),
            Patterns(PatternError::Parser(JavaParserError::LineAccess(source))) => source.into(),
            Capacity {
                resource, limit, ..
            } => Self::Capacity(CapacityNotice::Timeline(resource, limit)),
            Patterns(PatternError::BudgetExceeded(failure)) => {
                Self::Capacity(CapacityNotice::Patterns(failure.resource, failure.limit))
            }
            Allocation | Patterns(PatternError::Allocation) => Self::MEMORY,
            _ => Self::Other("无法完成日志分析，请重新选择文件。"),
        }
    }
}
