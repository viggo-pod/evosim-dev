#!/usr/bin/env node
/**
 * Structural check for the five EvoSim Wave 0 OpenSpec changes.
 * Exits 1 when any listed structural rule is violated.
 *
 * Each change must keep proposal.md, design.md, tasks.md, and
 * specs/<capability>/spec.md.
 *
 * Each spec.md must contain:
 * - a heading whose text is exactly "ADDED Requirements",
 *   "MODIFIED Requirements", or "REMOVED Requirements",
 *   including at least one "ADDED Requirements"
 * - at least one "### Requirement:" heading
 * - at least one "#### Scenario:" heading
 * - the word SHALL or MUST
 * - WHEN and THEN in each scenario
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const changesRoot = join(repoRoot, 'openspec', 'changes');

const CHANGE_IDS = [
  '01-foundation-ontology-vdfs-and-tags',
  '02-multimodal-canvas-layout-and-search',
  '03-security-mcp-agent-write-and-checkpoints',
  '04-orchestration-simulation-and-llm-judge',
  '05-evolution-roles-bridge-plugins-and-memory',
];

const REQUIRED_FILES = ['proposal.md', 'design.md', 'tasks.md'];
const DELTA_HEADINGS = new Set([
  'ADDED Requirements',
  'MODIFIED Requirements',
  'REMOVED Requirements',
]);

const errors = [];

function fail(message) {
  errors.push(message);
}

function stripFences(markdown) {
  const lines = markdown.split(/\r?\n/);
  const out = [];
  let inFence = false;
  for (const line of lines) {
    if (/^(?:`{3,}|~{3,})/.test(line)) {
      inFence = !inFence;
      out.push('');
      continue;
    }
    out.push(inFence ? '' : line);
  }
  return out;
}

function headingText(line) {
  const match = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
  if (!match) return null;
  return { level: match[1].length, text: match[2].trim() };
}

function checkSpec(specPath) {
  const rel = relative(repoRoot, specPath);
  const lines = stripFences(readFileSync(specPath, 'utf8'));
  const headings = [];
  for (const line of lines) {
    const heading = headingText(line);
    if (heading) headings.push(heading);
  }

  const deltas = headings.filter((heading) => DELTA_HEADINGS.has(heading.text));
  if (!deltas.some((heading) => heading.text === 'ADDED Requirements')) {
    fail(`${rel}: missing heading exactly "ADDED Requirements"`);
  }

  const requirements = headings.filter(
    (heading) => heading.level === 3 && heading.text.startsWith('Requirement:'),
  );
  if (requirements.length === 0) {
    fail(`${rel}: missing "### Requirement:" heading`);
  }

  const scenarios = [];
  let current = null;
  for (const line of lines) {
    const heading = headingText(line);
    if (heading && heading.level === 4 && heading.text.startsWith('Scenario:')) {
      if (current) scenarios.push(current);
      current = { title: heading.text, body: [] };
      continue;
    }
    if (current && heading && heading.level <= 4) {
      scenarios.push(current);
      current = null;
    }
    if (current) current.body.push(line);
  }
  if (current) scenarios.push(current);

  if (scenarios.length === 0) {
    fail(`${rel}: missing "#### Scenario:" heading`);
  }

  const text = lines.join('\n');
  if (!/\b(?:SHALL|MUST)\b/.test(text)) {
    fail(`${rel}: missing SHALL or MUST`);
  }

  for (const scenario of scenarios) {
    const body = scenario.body.join('\n');
    const hasWhen = /\bWHEN\b/.test(body);
    const hasThen = /\bTHEN\b/.test(body);
    if (!hasWhen || !hasThen) {
      const missing = [hasWhen ? null : 'WHEN', hasThen ? null : 'THEN']
        .filter(Boolean)
        .join(' and ');
      fail(`${rel}: scenario "${scenario.title}" missing ${missing}`);
    }
  }
}

function listSpecFiles(changeDir) {
  const specsDir = join(changeDir, 'specs');
  if (!existsSync(specsDir) || !statSync(specsDir).isDirectory()) return [];
  const specs = [];
  for (const name of readdirSync(specsDir)) {
    const capabilityDir = join(specsDir, name);
    if (!statSync(capabilityDir).isDirectory()) continue;
    const specPath = join(capabilityDir, 'spec.md');
    if (existsSync(specPath) && statSync(specPath).isFile()) specs.push(specPath);
  }
  return specs.sort();
}

for (const changeId of CHANGE_IDS) {
  const changeDir = join(changesRoot, changeId);
  if (!existsSync(changeDir) || !statSync(changeDir).isDirectory()) {
    fail(`${changeId}: change directory missing`);
    continue;
  }
  for (const fileName of REQUIRED_FILES) {
    const filePath = join(changeDir, fileName);
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      fail(`${changeId}: missing ${fileName}`);
    }
  }
  const specs = listSpecFiles(changeDir);
  if (specs.length === 0) {
    fail(`${changeId}: missing specs/<capability>/spec.md`);
    continue;
  }
  for (const specPath of specs) checkSpec(specPath);
}

if (errors.length > 0) {
  console.error(`openspec-strict-check: ${errors.length} violation(s)`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`openspec-strict-check: ok (${CHANGE_IDS.length} changes)`);
process.exit(0);
