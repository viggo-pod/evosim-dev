# Spec Delta

## Purpose

定义 EvoSim 的浏览器式多任务窗口与会话自动恢复能力（F10），以及统一 `⌘K`/`Ctrl+P` 全局命令面板与输入框/终端焦点快捷键隔离机制（B12），提升图谱、搜索、终端与追溯多面板并发操作体验。

## ADDED Requirements

### Requirement: Browser-Style Multi-Tab Workspace and Detached Windows
The system SHALL provide browser-style workspace tabs supporting drag reordering, pinning, middle-click closing, detaching any tab into an independent child window, and automatic session state restoration across application restarts.

#### Scenario: Reorder, pin, and detach a workspace tab
- **WHEN** a user drags a tab to reorder, pins a primary graph tab, or drags a terminal/traceability tab out of the tab bar
- **THEN** the system SHALL preserve pinned tab order, spawn an independent detached window bound to the same workspace session, and synchronize live state updates across windows

#### Scenario: Restore workspace windows and tabs after restart
- **WHEN** the application restarts after normal exit or unexpected crash
- **THEN** the system SHALL automatically restore previously open tabs, pinned states, active layout view, and detached window geometries from the persisted session store

### Requirement: Unified Global Command Palette with Deep-Link Navigation
The system SHALL unify the search entry and high-frequency commands behind a global `⌘K` / `Ctrl+P` command palette supporting layout switching (`layout <name>`), hybrid/ontology search (`search <query>`), node deep-link jump (`goto <nodeId>`), export triggers (`export project`), and command help (`help`).

#### Scenario: Execute layout switch and goto deep-link from command palette
- **WHEN** a user invokes `⌘K` and runs `layout flowchart` or `goto sys-battle`
- **THEN** the system SHALL immediately switch the active graph layout or pan/focus the `sys-battle` node while updating the shareable URL hash deep-link state

### Requirement: Scoped Keyboard Shortcut Isolation
The system SHALL isolate canvas and command-palette keyboard shortcuts using an active-focus allowlist and a save/restore temporary shortcut stack so text inputs, code editors, and embedded terminals are never hijacked.

#### Scenario: Prevent canvas shortcut hijacking inside focused input or terminal
- **WHEN** focus is inside an embedded terminal, node property form, or IME composition session and the user presses `Delete` or `Ctrl+Z`
- **THEN** the system MUST route the keystroke to the active input control and SHALL NOT trigger canvas node deletion or global graph undo

#### Scenario: Temporarily capture shortcuts while command palette is open
- **WHEN** the user opens the `⌘K` command palette modal and later closes it with `Escape`
- **THEN** the shortcut manager SHALL push a temporary palette keymap on open and cleanly restore the previous canvas keymap stack upon close
