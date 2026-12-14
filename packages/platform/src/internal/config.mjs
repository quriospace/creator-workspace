import { readFileSync } from "node:fs";
import path from "node:path";
const fields=["artifactDir","workingDirectory","wranglerConfigPath","projectArtifactDir","projectSourceDir","runtimeRegistryPath","workerEntryPoint","outputDir"];
export function readConfig(file){if(!file)throw new Error("Pass --config <path>.");const absolute=path.resolve(file),base=path.dirname(absolute),value=JSON.parse(readFileSync(absolute,"utf8"));for(const field of fields)if(value[field]!==undefined){if(typeof value[field]!=="string"||!value[field].trim())throw new Error("Invalid config path: "+field);value[field]=path.isAbsolute(value[field])?value[field]:path.resolve(base,value[field]);}return{...value,configPath:absolute};}
export function requireProjectConfig(config,modes){if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(config.projectId??""))throw new Error("Config projectId is invalid.");if(!modes.includes(config.buildType))throw new Error("Config buildType is invalid.");return config;}
export function requireAbsolutePaths(config,keys){for(const key of keys)if(typeof config[key]!=="string"||!path.isAbsolute(config[key]))throw new Error("Config field must be an absolute path: "+key);return config;}
export function parseConfigArg(argv=process.argv.slice(2)){const i=argv.indexOf("--config");if(i<0||!argv[i+1]||argv.length!==2)throw new Error("Usage: <command> --config <path>.");return readConfig(argv[i+1]);}
