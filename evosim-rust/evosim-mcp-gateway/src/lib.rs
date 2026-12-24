//! MCP gateway boundary. No host framework.

pub fn layer() -> &'static str {
    "evosim-mcp-gateway"
}

#[cfg(test)]
mod tests {
    use super::layer;

    #[test]
    fn names_itself() {
        assert_eq!(layer(), "evosim-mcp-gateway");
    }
}
