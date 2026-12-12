//! Bounded, byte-oriented Java header interpretation over Line Access.
//!
//! Construct one [`JavaHeaderClassifier`] per physical line, pass its borrowed
//! content chunks to `push`, then supply the completed descriptor to `finish`.
//! Or construct [`JavaLogParser`] with an explicit profile and a fresh physical
//! line cursor to pull finalized logical events. No input text is retained.

mod exception;
mod exception_line;
mod header;
mod model;
mod parser;
mod timestamp;

pub use header::{HeaderClassification, HeaderError, JavaHeaderClassifier};
pub use model::*;
pub use parser::{JavaLogParser, JavaParserError, ParserControl, ParserState};
