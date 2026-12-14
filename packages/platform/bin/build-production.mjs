#!/usr/bin/env node
import { buildProduction } from "../src/deployment/production.mjs";
import { parseConfigArg } from "../src/internal/config.mjs";
await buildProduction(parseConfigArg());
