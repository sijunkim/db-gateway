#!/usr/bin/env node
// This package is an alias. All behaviour lives in db-gateway, which is
// declared as a dependency with a caret range, so this wrapper picks up
// every 1.x release without needing to be republished.
require('db-gateway');
