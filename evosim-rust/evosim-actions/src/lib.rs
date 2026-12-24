//! Durable workflow runs. No host framework.

pub fn layer() -> &'static str {
    "evosim-actions"
}

#[cfg(test)]
mod tests {
    use super::layer;

    #[test]
    fn names_itself() {
        assert_eq!(layer(), "evosim-actions");
    }
}
