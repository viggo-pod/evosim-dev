//! JSON Canvas exchange boundary. No host framework.

pub fn layer() -> &'static str {
    "evosim-canvas-exchange"
}

#[cfg(test)]
mod tests {
    use super::layer;

    #[test]
    fn names_itself() {
        assert_eq!(layer(), "evosim-canvas-exchange");
    }
}
