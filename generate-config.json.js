import fs from "node:fs";
import { format } from "oxfmt";

const pobDependencies = JSON.parse(
  fs.readFileSync("node_modules/pob-dependencies/package.json"),
);

const path = "./default.json";
const config = JSON.parse(fs.readFileSync(path));

const findRule = (description) => {
  const rule = config.packageRules.find(
    (packageRule) => packageRule.description === description,
  );
  if (!rule) throw new Error(`Missing package rule "${description}"`);
  return rule;
};

/** replaces the rule with this description, or appends it */
const setRule = (rule) => {
  const index = config.packageRules.findIndex(
    (packageRule) => packageRule.description === rule.description,
  );
  if (index === -1) config.packageRules.push(rule);
  else config.packageRules[index] = rule;
};

const pobDevDependencies = Object.entries(pobDependencies.devDependencies);

// patch updates of runtime dependencies are released as fixes

const excludePkgNames = [
  "@pob/root",
  "@pob/commitlint-config",
  "@pob/pretty-pkg",
  "@pob/lerna-light",
  "typescript",
  "semver",
  "repository-check-dirty",
  "jest",
  "jest-junit-reporter",
  "typedoc",
];

const isEslintDep = (dep) =>
  dep.startsWith("eslint") ||
  dep.startsWith("@pob/eslint") ||
  dep.startsWith("@typescript-eslint/");

findRule(
  "Patch updates of dependencies pob knows are released as fixes",
).matchPackageNames = pobDevDependencies
  .map(([pkgName]) => pkgName)
  .filter(
    (pkgName) =>
      !pkgName.startsWith("@babel/") &&
      !pkgName.startsWith("babel-") &&
      !pkgName.startsWith("@types/") &&
      !excludePkgNames.includes(pkgName) &&
      !isEslintDep(pkgName),
  );

// Every repository uses pob: the @pob/root update runs `pob update`, which
// writes the devDependencies below at their pob-dependencies version.

// pob-dependencies entries that pob does not write in devDependencies, or
// whose updates another rule handles
const notWrittenByPob = [
  "@pob/pretty-pkg", // never added by pob
  "@types/node", // follows engines.node, Renovate disabled above
  "rollup", // only removed by pob: a repository adds it itself
  "semver", // a dependency of pob itself
  "tslib", // written in dependencies, with a "^" range
];

const writtenByPob = pobDevDependencies.filter(
  ([pkgName]) => !notWrittenByPob.includes(pkgName),
);

// matchDepNames: the name in package.json, which differs from the package
// name for npm aliases
const aliases = writtenByPob
  .filter(([, version]) => version.startsWith("npm:"))
  .map(([pkgName]) => pkgName);
const notAliases = writtenByPob
  .filter(([, version]) => !version.startsWith("npm:"))
  .map(([pkgName]) => pkgName);

setRule({
  description:
    "npm aliases written by pob: pob update overwrites them with the pob-dependencies version without comparing, so it would revert any Renovate update",
  matchDepTypes: ["devDependencies"],
  matchDepNames: aliases,
  enabled: false,
});

setRule({
  description:
    "devDependencies written by pob: minor and major updates land with the @pob/root update, which runs pob update",
  matchDepTypes: ["devDependencies"],
  matchDepNames: notAliases,
  matchUpdateTypes: ["minor", "major"],
  enabled: false,
});

setRule({
  description:
    "devDependencies written by pob: patch updates do not wait for a pob release and are merged automatically",
  matchDepTypes: ["devDependencies"],
  matchDepNames: notAliases,
  matchUpdateTypes: ["patch"],
  addLabels: [":white_check_mark: bot approval"],
  schedule: ["at any time"],
});

const { code: formattedConfig } = await format(
  "default.json",
  JSON.stringify(config, null, 2),
  { printWidth: 80 },
);

fs.writeFileSync("./default.json", formattedConfig);
