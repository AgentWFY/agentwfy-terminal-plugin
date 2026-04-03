#!/usr/bin/env node

/**
 * Builds the plugin package -> dist/<name>.plugins.awfy
 */

import { DatabaseSync } from 'node:sqlite'
import fs from 'fs'
import path from 'path'

const root = import.meta.dirname
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'))
const pluginName = pkg.name.replace('agentwfy-plugin-', '')

const dist = path.join(root, 'dist')
fs.mkdirSync(dist, { recursive: true })

const outPath = path.join(dist, `${pluginName}.plugins.awfy`)
try { fs.unlinkSync(outPath) } catch {}

const db = new DatabaseSync(outPath)

db.exec(`
  CREATE TABLE plugins (name TEXT NOT NULL, description TEXT NOT NULL, version TEXT NOT NULL, code TEXT NOT NULL, author TEXT, repository TEXT, license TEXT);
  CREATE TABLE docs (name TEXT NOT NULL, content TEXT NOT NULL);
  CREATE TABLE views (name TEXT NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL);
  CREATE TABLE config (name TEXT NOT NULL, value TEXT, description TEXT NOT NULL DEFAULT '');
`)

// Plugin code
const code = fs.readFileSync(path.join(root, 'src', 'index.js'), 'utf-8')
db.prepare('INSERT INTO plugins VALUES (?, ?, ?, ?, ?, ?, ?)').run(
  pluginName, pkg.description, pkg.version, code,
  pkg.author || null, pkg.repository || null, pkg.license || null
)

// Views
const viewsDir = path.join(root, 'views')
if (fs.existsSync(viewsDir)) {
  for (const file of fs.readdirSync(viewsDir).filter(f => f.endsWith('.html'))) {
    const name = `plugin.${pluginName}.${file.replace(/\.html$/, '')}`
    const title = file.replace(/\.html$/, '').charAt(0).toUpperCase() + file.replace(/\.html$/, '').slice(1)
    const content = fs.readFileSync(path.join(viewsDir, file), 'utf-8')
    db.prepare('INSERT INTO views VALUES (?, ?, ?)').run(name, title, content)
  }
}

// Docs
const docsDir = path.join(root, 'docs')
if (fs.existsSync(docsDir)) {
  for (const file of fs.readdirSync(docsDir).filter(f => f.endsWith('.md'))) {
    const name = `plugin.${pluginName}.${file.replace(/\.md$/, '')}`
    const content = fs.readFileSync(path.join(docsDir, file), 'utf-8')
    db.prepare('INSERT INTO docs VALUES (?, ?)').run(name, content)
  }
}

db.close()
console.log(`Built: ${outPath}`)
