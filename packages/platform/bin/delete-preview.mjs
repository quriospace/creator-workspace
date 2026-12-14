#!/usr/bin/env node
import { deletePreview } from "../src/deployment/preview.mjs";
import { parseConfigArg } from "../src/internal/config.mjs";
deletePreview(parseConfigArg());
