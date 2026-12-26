//! Deterministic layout coordinates. Engine choice is a flag only.

pub const LAYOUTS: [&str; 15] = [
    "hierarchy",
    "mindmap",
    "free",
    "radial",
    "timeline",
    "fishbone",
    "org",
    "force",
    "circular",
    "catalog",
    "swimlane",
    "sequence",
    "gantt",
    "bipartite",
    "concentric",
];

pub fn layout_editable(id: &str) -> bool {
    id == "free"
}

/// Switch flag only. Does not link Cytoscape.
pub fn pick_engine(count: usize) -> &'static str {
    if count < 1000 { "reactflow" } else { "cytoscape" }
}

pub fn place(layout: &str, ids: &[String]) -> Result<Vec<(String, i32, i32)>, &'static str> {
    let layout_index = LAYOUTS.iter().position(|name| *name == layout).ok_or("布局不存在")?;
    Ok(ids
        .iter()
        .enumerate()
        .map(|(index, id)| {
            let index_i = index as i32;
            let (x, y) = match layout {
                "free" => (index_i * 160, 0),
                "hierarchy" => (index_i * 160, 80),
                "mindmap" => {
                    let magnitude = (index_i / 2 + 1) * 160;
                    let x = if index % 2 == 0 { magnitude } else { -magnitude };
                    (x, index_i * 40)
                }
                _ => (index_i * 120, layout_index as i32 * 24),
            };
            (id.clone(), x, y)
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(names: &[&str]) -> Vec<String> {
        names.iter().map(|name| (*name).to_string()).collect()
    }

    #[test]
    fn fifteen_names_and_only_free_is_editable() {
        assert_eq!(
            LAYOUTS,
            [
                "hierarchy", "mindmap", "free", "radial", "timeline", "fishbone", "org", "force", "circular", "catalog",
                "swimlane", "sequence", "gantt", "bipartite", "concentric",
            ]
        );
        assert_eq!(LAYOUTS.len(), 15);
        assert!(layout_editable("free"));
        for name in LAYOUTS {
            assert_eq!(layout_editable(name), name == "free");
        }
    }

    #[test]
    fn engine_switches_at_one_thousand() {
        assert_eq!(pick_engine(999), "reactflow");
        assert_eq!(pick_engine(1000), "cytoscape");
    }

    #[test]
    fn unknown_layout_errors_and_empty_ids_are_empty() {
        assert_eq!(place("missing", &ids(&["a"])).unwrap_err(), "布局不存在");
        assert_eq!(place("free", &[]).unwrap(), Vec::<(String, i32, i32)>::new());
    }

    #[test]
    fn free_hierarchy_and_repeat_are_deterministic() {
        let pair = ids(&["a", "b"]);
        assert_eq!(place("free", &pair).unwrap(), vec![("a".into(), 0, 0), ("b".into(), 160, 0)]);
        let hierarchy = place("hierarchy", &pair).unwrap();
        assert_eq!(hierarchy, vec![("a".into(), 0, 80), ("b".into(), 160, 80)]);
        assert!(hierarchy.iter().all(|(_, _, y)| *y == 80));

        let sample = ids(&["a", "b", "c"]);
        for layout in LAYOUTS {
            assert_eq!(place(layout, &sample).unwrap(), place(layout, &sample).unwrap());
        }

        let mut seen = std::collections::HashSet::new();
        for layout in LAYOUTS {
            seen.insert(place(layout, &pair).unwrap());
        }
        assert!(seen.len() > 1);
    }
}
