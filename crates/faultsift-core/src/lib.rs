//! Local incident analysis over generation-bound log evidence.

pub mod patterns;

#[cfg(test)]
mod tests {
    #[test]
    fn core_test_harness_is_available() {
        assert_eq!(env!("CARGO_PKG_NAME"), "faultsift-core");
    }
}
