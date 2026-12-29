#!/usr/bin/env node
/**
 * Local build CLI: runs the exact build engine without Supabase so the worker
 * can be tested on a workstation.
 *
 * node src/cli.mjs --zip project.zip --config config.json --out ./out
 */
import { copyFile, readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnvFile } from './env.mjs';
import { buildProject, createWorkspace, removeWorkspace } from './build.mjs';
import { validateBuildConfig } from './config-validation.mjs';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
    args[key] = value;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!args.zip || !args.config || !args.out) {
  console.error('Usage: node src/cli.mjs --zip project.zip --config config.json --out ./out [--icon icon.png] [--splash splash.png] [--entry index.html]');
  process.exit(2);
}

loadEnvFile();

const rawConfig = JSON.parse(await readFile(args.config, 'utf8'));
const validation = validateBuildConfig(rawConfig);
if (!validation.ok) {
  console.error('Invalid configuration:\n - ' + validation.errors.join('\n - '));
  process.exit(1);
}

const workspace = await createWorkspace();
const started = Date.now();
let lastStage = '';
try {
  const result = await buildProject({
    workspace,
    zipPath: path.resolve(args.zip),
    iconPath: args.icon ? path.resolve(args.icon) : null,
    splashPath: args.splash ? path.resolve(args.splash) : null,
    config: { ...validation.config, showSplash: Boolean(args.splash) },
    entryPath: args.entry || '',
    onStage: (stage, progress, message) => {
      if (stage !== lastStage) {
        lastStage = stage;
        console.log(`[${String(progress).padStart(3, ' ')}%] ${stage}: ${message ?? ''}`);
      }
    },
    logger: (level, message) => console.log(`  ${level.padEnd(7)} ${message}`),
  });

  await mkdir(path.resolve(args.out), { recursive: true });
  const apkName = `${result.metadata.packageName}-${result.metadata.versionName}.apk`;
  const outputApk = path.join(path.resolve(args.out), apkName);
  await copyFile(result.apkPath, outputApk);
  const manifestPath = path.join(path.resolve(args.out), `${apkName}.json`);
  await writeFile(
    manifestPath,
    JSON.stringify(
      {
        apk: outputApk,
        durationMs: Date.now() - started,
        ...result.metadata,
        analysis: result.analysis,
      },
      null,
      2,
    ),
    'utf8',
  );
  console.log(`\nAPK ready: ${outputApk}`);
  console.log(`Metadata: ${manifestPath}`);
  console.log(`Duration: ${((Date.now() - started) / 1000).toFixed(1)}s`);
} catch (error) {
  console.error(`\nBuild failed: ${error?.message ?? error}`);
  process.exitCode = 1;
} finally {
  await removeWorkspace(workspace);
}
