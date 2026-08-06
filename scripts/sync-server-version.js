#!/usr/bin/env node
// Keeps server.json's version in step with package.json.
//
// Run by the `version` npm hook, so `npm version <patch|minor|major>` updates
// both files and stages server.json into the same commit. server.json carries
// the version twice — once for the registry entry, once for the npm package it
// points at — and the release workflow fails the build if either drifts from
// package.json.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const { version } = require(path.join(root, 'package.json'));
const serverPath = path.join(root, 'server.json');

const server = JSON.parse(fs.readFileSync(serverPath, 'utf8'));
server.version = version;
for (const pkg of server.packages ?? []) {
  pkg.version = version;
}

fs.writeFileSync(serverPath, `${JSON.stringify(server, null, 2)}\n`);
console.log(`server.json synced to ${version}`);
