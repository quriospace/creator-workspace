#!/usr/bin/env node
import { deployPreview } from "../src/deployment/preview.mjs";
import { parseConfigArg } from "../src/internal/config.mjs";
deployPreview(parseConfigArg());
