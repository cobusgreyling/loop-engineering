#!/usr/bin/env node
/**
 * @cobusgreyling/loop — unified front door for Loop Engineering CLIs.
 * Additive: loop-init, loop-audit, and siblings stay fully supported.
 */
import { runTool } from './pass-through.js';
import { runDoctor, formatDoctorHuman } from './doctor.js';
import { runStatus, formatStatusHuman } from './status.js';
import { TOOLS, defaultPlan, executePlan, printNonInteractiveHelp, resolvePattern, runInteractiveWizard, } from './wizard.js';
const VERSION = '0.2.0';
const PASS_THROUGH = new Set([
    'init',
    'audit',
    'cost',
    'sync',
    'context',
    'worktree',
    'gate',
    'mcp',
    'sandbox',
]);
function printHelp() {
    console.log(`loop — Loop Engineering unified CLI v${VERSION}

Usage:
  loop                          Week-one help (or wizard if TTY + --interactive)
  loop init [args…]             → loop-init (scaffold)
  loop audit [args…]            → loop-audit (Loop Ready score)
  loop cost [args…]             → loop-cost
  loop sync [args…]             → loop-sync
  loop doctor [path] [--json]   Audit + sync + files → top 3 actions
  loop status [path] [--json]   Day-2 dashboard from STATE / run-log
  loop badge [path]             README badge (→ loop-audit --badge)
  loop wizard [--yes]           Guided scaffold + doctor
  loop context|worktree|gate|mcp|sandbox [args…]

Week-one (recommended):
  npx @cobusgreyling/loop init . --pattern daily-triage --tool claude
  npx @cobusgreyling/loop doctor .

Doctor exit codes:
  0  healthy
  1  warnings (score/sync/budget gaps)
  2  blocked (failed/incomplete checks, score < 40, critical drift, or unscaffolded)

Compatibility (old doors stay open):
  npx @cobusgreyling/loop-init .
  npx @cobusgreyling/loop-audit . --suggest

Docs: https://github.com/cobusgreyling/loop-engineering/blob/main/docs/QUICKSTART.md
Showcase: https://cobusgreyling.github.io/loop-engineering/
`);
}
async function cmdDoctor(args) {
    const json = args.includes('--json');
    const target = args.find((a) => !a.startsWith('-')) || '.';
    if (args.includes('--help') || args.includes('-h')) {
        console.log(`loop doctor [path] [--json]

Combines loop-audit + loop-sync + structural file checks.
Prints severity and the top 3 next actions.

Exit: 0 healthy · 1 warning · 2 blocked (including failed/incomplete checks)
`);
        return 0;
    }
    const report = await runDoctor(target);
    if (json)
        console.log(JSON.stringify(report, null, 2));
    else
        console.log(formatDoctorHuman(report));
    return report.exitCode;
}
async function cmdStatus(args) {
    const json = args.includes('--json');
    const target = args.find((a) => !a.startsWith('-')) || '.';
    if (args.includes('--help') || args.includes('-h')) {
        console.log(`loop status [path] [--json]

Shows pattern, Loop Ready score, last runs from loop-run-log.md, ledger, budget.
`);
        return 0;
    }
    const report = await runStatus(target);
    if (json)
        console.log(JSON.stringify(report, null, 2));
    else
        console.log(formatStatusHuman(report));
    return 0;
}
async function cmdBadge(args) {
    const target = args.find((a) => !a.startsWith('-')) || '.';
    return runTool('audit', [target, '--badge']);
}
function printWizardHelp() {
    console.log(`loop wizard [target] [options]

Guided scaffold (loop-init) followed by loop doctor.

Options:
  -p, --pattern <id>   Pattern id (e.g. daily-triage, thin-loop)
  -t, --tool <tool>    Coding agent: ${TOOLS.join(' | ')}
  --with-foundry       Pass --with-foundry to loop-init
  -y, --yes            Scaffold without asking
  -i, --interactive    Ask for pattern / tool / target (TTY only)
`);
}
function parseWizardArgs(args) {
    let plan = defaultPlan();
    let yes = false;
    let interactive = false;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '--pattern' || a === '-p') {
            const value = args[++i];
            if (value === undefined || value.startsWith('-')) {
                throw new Error(`Option ${a} requires a value`);
            }
            const pattern = value.trim().toLowerCase();
            if (!/^[a-z0-9-]+$/.test(pattern)) {
                throw new Error(`Invalid pattern: ${value} (expected a kebab-case pattern id like daily-triage)`);
            }
            plan.pattern = resolvePattern(pattern);
        }
        else if (a === '--tool' || a === '-t') {
            const value = args[++i];
            if (value === undefined || value.startsWith('-')) {
                throw new Error(`Option ${a} requires a value`);
            }
            const tool = value.trim().toLowerCase();
            if (!TOOLS.includes(tool)) {
                throw new Error(`Invalid tool: ${value} (expected one of ${TOOLS.join(', ')})`);
            }
            plan.tool = tool;
        }
        else if (a === '--with-foundry')
            plan.withFoundry = true;
        else if (a === '--yes' || a === '-y')
            yes = true;
        else if (a === '--interactive' || a === '-i')
            interactive = true;
        else if (a === '--help' || a === '-h')
            return { plan, yes, interactive, help: true };
        else if (a.startsWith('-'))
            throw new Error(`Unknown option: ${a}`);
        else
            plan.target = a;
    }
    return { plan, yes, interactive, help: false };
}
async function cmdWizard(args) {
    let parsed;
    try {
        parsed = parseWizardArgs(args);
    }
    catch (err) {
        console.error(`loop wizard: ${err instanceof Error ? err.message : err}`);
        return 1;
    }
    if (parsed.help) {
        printWizardHelp();
        return 0;
    }
    let plan = parsed.plan;
    if (parsed.interactive && process.stdin.isTTY) {
        plan = await runInteractiveWizard();
        return executePlan(plan);
    }
    if (parsed.yes || args.some((a) => a === '--pattern' || a === '-p')) {
        return executePlan(plan);
    }
    printNonInteractiveHelp();
    return 0;
}
async function main() {
    const argv = process.argv.slice(2);
    if (argv.length === 0) {
        if (process.stdin.isTTY && argv.includes('--interactive')) {
            // unreachable when length 0 — handled below
        }
        printNonInteractiveHelp();
        return;
    }
    const [cmd, ...rest] = argv;
    if (cmd === '--help' || cmd === '-h' || cmd === 'help') {
        printHelp();
        return;
    }
    if (cmd === '--version' || cmd === '-V' || cmd === 'version') {
        console.log(VERSION);
        return;
    }
    if (cmd === '--interactive' || cmd === '-i') {
        // Mirrors cmdWizard()'s TTY gate below: runInteractiveWizard() drives
        // readline.question(), which resolves immediately with '' when stdin
        // isn't a TTY (a CI step, piped input, `< /dev/null`) instead of
        // waiting for a human. Without this guard, loop --interactive in a
        // non-interactive context silently ran the wizard with every prompt
        // answered blank and scaffolded files nobody asked for.
        if (!process.stdin.isTTY) {
            printNonInteractiveHelp();
            process.exitCode = 0;
            return;
        }
        const plan = await runInteractiveWizard();
        process.exitCode = await executePlan(plan);
        return;
    }
    if (PASS_THROUGH.has(cmd)) {
        const code = await runTool(cmd, rest);
        process.exitCode = code;
        return;
    }
    if (cmd === 'doctor') {
        process.exitCode = await cmdDoctor(rest);
        return;
    }
    if (cmd === 'status') {
        process.exitCode = await cmdStatus(rest);
        return;
    }
    if (cmd === 'badge') {
        process.exitCode = await cmdBadge(rest);
        return;
    }
    if (cmd === 'wizard') {
        process.exitCode = await cmdWizard(rest);
        return;
    }
    // Unknown: if it looks like a path or init flags, hint; else help
    console.error(`Unknown command: ${cmd}\n`);
    printHelp();
    process.exitCode = 1;
}
main().catch((err) => {
    console.error('loop failed:', err instanceof Error ? err.message : err);
    process.exit(1);
});
