#!/usr/bin/env node
import { buildPreview } from "../src/deployment/preview.mjs";
import { parseConfigArg } from "../src/internal/config.mjs";
await buildPreview(parseConfigArg());
