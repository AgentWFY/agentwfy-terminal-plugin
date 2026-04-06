#!/usr/bin/env node

/**
 * Builds the terminal plugin package -> dist/terminal.plugins.awfy
 *
 * Steps:
 *   1. Download @replit/ruspty prebuilt binaries for all platforms
 *   2. Package plugin code, views, docs, and native assets into .plugins.awfy
 *
 * Usage:
 *   node build.mjs
 */

import { DatabaseSync } from 'node:sqlite'
import fs from 'fs'
import path from 'path'
import { execSync } from 'child_process'

const root = import.meta.dirname
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'))
const pluginName = pkg.name.replace('agentwfy-plugin-', '')
const rusptyVersion = pkg.ruspty.version
const platforms = pkg.ruspty.platforms

// --- Download native binaries ---

const binDir = path.join(root, '.binaries')
fs.mkdirSync(binDir, { recursive: true })

for (const { key, pkg: npmPkg, file } of platforms) {
  const nodePath = path.join(binDir, file)
  if (fs.existsSync(nodePath)) {
    console.log(`  ✓ ${file} (cached)`)
    continue
  }

  console.log(`  ↓ Downloading ${npmPkg}@${rusptyVersion}...`)
  const tgzUrl = `https://registry.npmjs.org/${npmPkg}/-/${npmPkg.split('/')[1]}-${rusptyVersion}.tgz`
  const tgzPath = path.join(binDir, `${key}.tgz`)

  execSync(`curl -sL "${tgzUrl}" -o "${tgzPath}"`)
  execSync(`tar xzf "${tgzPath}" -C "${binDir}"`)

  // Find the .node file in the extracted package
  const extracted = path.join(binDir, 'package', file)
  if (fs.existsSync(extracted)) {
    fs.renameSync(extracted, nodePath)
  } else {
    // Search for it
    const found = execSync(`find "${path.join(binDir, 'package')}" -name "*.node" -type f`)
      .toString().trim().split('\n')[0]
    if (found) {
      fs.renameSync(found, nodePath)
    } else {
      throw new Error(`Could not find .node file in ${npmPkg}`)
    }
  }

  // Cleanup
  fs.rmSync(path.join(binDir, 'package'), { recursive: true, force: true })
  fs.unlinkSync(tgzPath)
  console.log(`  ✓ ${file} (${(fs.statSync(nodePath).size / 1024).toFixed(0)}KB)`)
}

// --- Build .plugins.awfy package ---

const dist = path.join(root, 'dist')
fs.mkdirSync(dist, { recursive: true })

const outPath = path.join(dist, `${pluginName}.plugins.awfy`)
try { fs.unlinkSync(outPath) } catch {}

const db = new DatabaseSync(outPath)

db.exec(`
  CREATE TABLE plugins (name TEXT NOT NULL, title TEXT, description TEXT NOT NULL, version TEXT NOT NULL, code TEXT NOT NULL, author TEXT, repository TEXT, license TEXT);
  CREATE TABLE docs    (name TEXT NOT NULL, content TEXT NOT NULL);
  CREATE TABLE views   (name TEXT NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL);
  CREATE TABLE config  (name TEXT NOT NULL, value TEXT, description TEXT NOT NULL DEFAULT '');
  CREATE TABLE assets  (name TEXT NOT NULL, data BLOB NOT NULL);
`)

// Plugin code
const code = fs.readFileSync(path.join(root, 'src', 'index.js'), 'utf-8')
db.prepare('INSERT INTO plugins VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
  pluginName, 'Terminal', pkg.description, pkg.version, code,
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

// Native binary assets
const insertAsset = db.prepare('INSERT INTO assets VALUES (?, ?)')
for (const { file } of platforms) {
  const nodePath = path.join(binDir, file)
  const data = fs.readFileSync(nodePath)
  insertAsset.run(`${pluginName}/${file}`, data)
  console.log(`  + asset ${pluginName}/${file} (${(data.length / 1024).toFixed(0)}KB)`)
}

db.close()

const stat = fs.statSync(outPath)
console.log(`\nBuilt: ${outPath} (${(stat.size / 1024 / 1024).toFixed(1)}MB)`)
