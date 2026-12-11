//! Bounded, byte-oriented Java header interpretation over Line Access.
//!
//! Construct one [`JavaHeaderClassifier`] per physical line, pass its borrowed
//! content chunks to `push`, then supply the completed descriptor to `finish`.
//! No input text is retained. Logical event assembly is a later task.

mod header;
mod model;
mod timestamp;

pub use header::{HeaderClassification, HeaderError, JavaHeaderClassifier};
pub use model::*;
