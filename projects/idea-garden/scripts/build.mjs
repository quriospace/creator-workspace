#!/usr/bin/env node
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";

rmSync("dist", { recursive: true, force: true });
execFileSync("vite", ["build", "--outDir", "dist"], { stdio: "inherit" });
mkdirSync("dist", { recursive: true });
cpSync("project.json", "dist/project.json");
