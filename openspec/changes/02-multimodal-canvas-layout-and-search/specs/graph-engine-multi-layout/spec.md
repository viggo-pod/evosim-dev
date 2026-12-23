# Spec Delta

## Purpose

定义 EvoSim 知识图谱引擎、15 种多布局语义渲染（含 Free Workflow Canvas 可编辑边界与千级节点引擎切换）、JSON Canvas 1.0 标准双向交换、LayoutStrategy 策略扩展预留，以及开源 Grid/List 资产视图与多格式缩略图管线。

## ADDED Requirements

### Requirement: Graph Persistence and Three-Domain Node Type Registry
The system SHALL parse imported projects into a graph persisted as `node-index.json`, `edges.json`, and `node-contents/{nodeId}.json`, driving node rendering styles from a three-domain YAML registry (`design`, `code`, `document`) rather than hardcoded visual rules.

#### Scenario: Import project into structured graph files
- **WHEN** a user imports a valid project workspace containing design and implementation documents
- **THEN** the system SHALL generate `node-index.json` (including `layoutState`), `edges.json`, and per-node content files, and render them using styles resolved from the YAML node-type registry

#### Scenario: Reject malformed project schema on import
- **WHEN** an imported project payload violates required graph schema fields
- **THEN** the system MUST reject the import and return the list of schema discrepancies without corrupting existing workspace files

### Requirement: Fifteen-Layout Rendering and Read-Only Boundary
The system SHALL provide a `LayoutManager` supporting 15 semantic layouts (12 ReactFlow-native layouts plus 3 bridged views: Sequence, Swimlane, and Gantt), automatic layout recommendation with manual toolbar switching, a reserved `LayoutStrategy` extension interface, and MUST restrict visual topology editing strictly to the 15th layout (`Free Workflow Canvas`).

#### Scenario: Switch and auto-recommend layouts across 15 types
- **WHEN** a user switches between supported layouts (including Mindmap, Timeline, VerticalTimeline, Fishbone, Flowchart, and Free Workflow Canvas) or accepts an automatic recommendation
- **THEN** the system SHALL compute deterministic node coordinates preserving unified `data-node-*` / `data-edge-*` interaction contracts and persist `layoutState`

#### Scenario: Enforce read-only topology on non-workflow layouts
- **WHEN** a user views any of the 14 non-workflow layouts and attempts to mutate graph topology edges directly on canvas
- **THEN** the system MUST keep topology read-only and guide the user to switch to `Free Workflow Canvas` or use the node edit workflow

### Requirement: Automatic Large-Graph Engine Switching
The system SHALL monitor active graph node counts and MUST automatically switch rendering from ReactFlow to Cytoscape.js when the node count reaches or exceeds 1,000 nodes to preserve interactive frame rates.

#### Scenario: Switch to Cytoscape engine at 1000-node threshold
- **WHEN** a loaded project graph contains 1,000 or more nodes
- **THEN** the system SHALL transition canvas rendering to the Cytoscape.js engine while retaining node selection, search focus, and zoom controls

### Requirement: JSON Canvas 1.0 Bidirectional Exchange
The system SHALL support importing and exporting standard `.canvas` (JSON Canvas 1.0) documents with strict protocol validation, lossless preservation of custom `extensions` metadata, bounded 32 MiB import size with idempotent revision checks, and atomic file-rename export with rollback on failure.

#### Scenario: Validate and atomically export JSON Canvas
- **WHEN** a user exports a graph snapshot to `.canvas` format with referenced asset files
- **THEN** the system SHALL validate all node/edge IDs, safe integer frames, and `assets/<filename>` paths, write to a temporary file synced to disk, and atomically rename into place while cleaning up temporary files on any error

#### Scenario: Reject oversized or invalid JSON Canvas import
- **WHEN** a `.canvas` import exceeds 32 MiB, contains duplicate IDs, references a missing edge endpoint, or has ambiguous multi-group node membership
- **THEN** the system MUST reject the import, clean up any staged assets, and report the exact validation error

### Requirement: Open-Source Grid and List Asset Perspectives with Thumbnail Pipeline
The system SHALL provide open-source `grid` and `list` auxiliary asset views backed by a bounded concurrent thumbnail pipeline (max 6 concurrent jobs with `AbortSignal` cancellation and 30 MiB per-file safety limit) covering images/SVG, PDF, Office/ZIP containers, code/text, audio, and video, and MUST exclude all TagSpaces Pro perspectives.

#### Scenario: Cancel stale thumbnail generation on directory switch
- **WHEN** a user switches workspace directories while thumbnails are still generating in the pool
- **THEN** the system SHALL abort in-flight thumbnail jobs via `AbortSignal` and MUST NOT write stale thumbnails into the new directory view

#### Scenario: Exclude all TagSpaces Pro perspectives and CSV Pro exporter
- **WHEN** the perspective registry initializes available auxiliary asset views
- **THEN** only open-source `grid` and `list` perspectives (plus user-registered open plugins) SHALL be exposed, and no `tagspacespro/` modules, 6 Pro perspectives (Gallery/Stream/Mapique/KanBan/FolderViz/Calendar), or `Pro.exportAsCsv` SHALL exist in code or bundles
