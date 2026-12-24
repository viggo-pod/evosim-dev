//! Hybrid search boundary. No host framework.

pub fn layer() -> &'static str {
    "evosim-search"
}

#[cfg(test)]
mod tests {
    use super::layer;

    #[test]
    fn names_itself() {
        assert_eq!(layer(), "evosim-search");
    }
}
