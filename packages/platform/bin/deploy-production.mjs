#!/usr/bin/env node
import { deployProduction } from "../src/deployment/production.mjs";
import { parseConfigArg } from "../src/internal/config.mjs";
deployProduction(parseConfigArg());
