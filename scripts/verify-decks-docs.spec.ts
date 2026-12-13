import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The verify-decks skill: its scripts, the journeys of control.mjs and the feature files must stay in step.
const skillDir = resolve(import.meta.dirname, '../.claude/skills/verify-decks');
const featuresDir = resolve(skillDir, 'features');
const read = (path: string) => readFileSync(path, 'utf8');
const readme = read(resolve(featuresDir, 'README.md'));
const featureFiles = readdirSync(featuresDir).filter((name) => name !== 'README.md');
const imported = new Set(['admin-fixtures.mjs', 'help.mjs']);
const scripts = readdirSync(skillDir).filter(
  (name) => name.endsWith('.mjs') && !imported.has(name),
);

function journeyIds(): string[] {
  const control = read(resolve(skillDir, 'control.mjs'));
  const block = control.slice(
    control.indexOf('const journeys = {'),
    control.indexOf('\n};\n', control.indexOf('const journeys = {')),
  );
  return [...block.matchAll(/^ {2}async (\w+)\(/gm)].map((match) => match[1]);
}

describe('verify-decks skill', () => {
  it('lists every HTTP journey in the feature map, and no other', () => {
    const mapped = [...readme.matchAll(/`C http --feature (\w+)`/g)].map((match) => match[1]);
    expect(new Set(mapped)).toEqual(new Set(journeyIds()));
  });

  it('links every feature file from the feature map, and only existing ones', () => {
    const linked = [...readme.matchAll(/\]\(([\w-]+\.md)\)/g)].map((match) => match[1]);
    expect(new Set(linked)).toEqual(new Set(featureFiles));
  });

  it.each(featureFiles)('opens %s with a title and the behaviour a visitor sees', (name) => {
    const text = read(resolve(featuresDir, name));
    expect(text).toMatch(/^# .+\n\n\S/);
    expect(text.indexOf('\n## ')).toBeGreaterThan(text.indexOf('\n\n') + 2);
  });

  it.each(featureFiles)('gives %s the four sections of the feature map', (name) => {
    const headings = [...read(resolve(featuresDir, name)).matchAll(/^## (.+)$/gm)].map(
      (match) => match[1],
    );
    expect(headings).toHaveLength(4);
    expect(headings[0]).toBe('Sub-features');
    expect(headings[1]).toBe('How to get to it (user POV)');
    expect(headings[2]).toMatch(/^Driving it with .+/);
    expect(headings[3]).toBe('Gotchas');
  });

  it.each(scripts)('makes %s executable with --help from its leading comment', (name) => {
    const path = resolve(skillDir, name);
    const lines = read(path).split('\n');
    expect(statSync(path).mode & 0o111).not.toBe(0);
    expect(lines[0]).toBe('#!/usr/bin/env node');
    expect(lines.find((line) => line.startsWith('import'))).toBe("import './help.mjs';");
    expect(lines.slice(1).findIndex((line) => !line.startsWith('//'))).toBeGreaterThan(0);
    expect(lines.some((line) => line.startsWith('// Usage:'))).toBe(true);
  });
});
