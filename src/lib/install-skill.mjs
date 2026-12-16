// install-skill: copy the skill folder into detected agent skill directories.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const SKILL_SRC = join(HERE, "..", "..", "skills", "company-in-a-bottle");

export function skillTargets() {
  const home = homedir();
  return [
    { name: "claude", dir: join(home, ".claude", "skills") },
    { name: "agents", dir: join(home, ".agents", "skills") },
    { name: "pi", dir: join(home, ".pi", "agent", "skills") },
    { name: "opencode", dir: join(home, ".config", "opencode", "skills") },
    { name: "cursor", dir: join(home, ".cursor", "skills") },
    { name: "openclaw", dir: join(home, ".openclaw", "skills") },
  ];
}

export function installSkill({ all = false, targets = [], extraDirs = [], cwd = process.cwd(), log = () => {} } = {}) {
  if (!existsSync(join(SKILL_SRC, "SKILL.md"))) {
    throw new Error(`Skill source not found at ${SKILL_SRC}`);
  }
  const candidates = skillTargets();
  const installed = [];
  const found = candidates.filter((t) => existsSync(dirname(t.dir)));
  const chosen = targets.length
    ? candidates.filter((t) => targets.includes(t.name))
    : all
      ? found
      : extraDirs.length
        ? []
        : found.slice(0, 1);

  // Always offer project-local install when run inside a repo with agent dirs.
  const projectLocal = [
    join(cwd, ".claude", "skills"),
    join(cwd, ".agents", "skills"),
  ].filter((d) => existsSync(dirname(d)));

  for (const dir of [...chosen.map((t) => t.dir), ...extraDirs.map((d) => resolve(d)), ...projectLocal]) {
    const dest = join(dir, "company-in-a-bottle");
    mkdirSync(dest, { recursive: true });
    copyFileSync(join(SKILL_SRC, "SKILL.md"), join(dest, "SKILL.md"));
    installed.push(dest);
    log(`installed skill → ${dest}`);
  }
  if (!installed.length) {
    log("No agent skill directories detected. Create one of ~/.claude/skills or ./.agents/skills, or pass --target <dir>.");
  }
  return installed;
}
