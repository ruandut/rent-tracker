/// <reference types="vite-plus/client" />
import { expect, test } from "vite-plus/test";

// The rules in CLAUDE.md's "Frontend" that a test can hold. If one fails, move the code; don't
// loosen the test.

const sources = Object.entries(
  import.meta.glob<string>(["./**/*.{ts,tsx}", "!./routeTree.gen.ts", "!./**/*.test.ts"], {
    query: "?raw",
    import: "default",
    eager: true,
  }),
).map(([path, code]) => ({ path: path.slice(2), code }));

const importsOf = (code: string) =>
  [...code.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)].map((match) => match[1]);
const featureOf = (path: string) => /^features\/([^/]+)\//.exec(path)?.[1];
const isApi = (path: string) => /^(features\/[^/]+\/api\.ts|lib\/|stores\/)/.test(path);

/** Every import in files that match, as "file → import", when it breaks the rule. */
const breaking = (
  files: (path: string) => boolean,
  isWrong: (module: string, path: string) => boolean,
) =>
  sources
    .filter(({ path }) => files(path))
    .flatMap(({ path, code }) =>
      importsOf(code)
        .filter((module) => isWrong(module, path))
        .map((module) => `${path} → ${module}`),
    );

test("the guards see the code", () => {
  expect(sources.length).toBeGreaterThan(100);
  expect(importsOf('import { a } from "b";\nimport "c";')).toEqual(["b", "c"]);
});

test("shared code never imports a feature", () => {
  const shared = (path: string) => /^(components|hooks|lib|stores)\//.test(path);
  expect(breaking(shared, (module) => /^@\/(features|routes)\//.test(module))).toEqual([]);
});

test("a feature takes another's api, types and index, nothing inside it", () => {
  const isInside = (module: string, path: string) => {
    const other = /^@\/features\/([^/]+)(?:\/(.+))?$/.exec(module);
    if (!other || other[1] === featureOf(path)) return false;
    return other[2] !== undefined && !["api", "types"].includes(other[2]);
  };
  const inFeatures = (path: string) => !!featureOf(path);
  expect(breaking(inFeatures, isInside)).toEqual([]);
  expect(breaking(inFeatures, (module) => module.startsWith("@/routes/"))).toEqual([]);
});

test("a feature reaches its own files directly", () => {
  const throughAlias = (module: string, path: string) =>
    module.startsWith(`@/features/${featureOf(path)}/`) || module.startsWith("../");
  expect(breaking((path) => !!featureOf(path), throughAlias)).toEqual([]);
});

test("a route names its screen, and holds no screen itself", () => {
  const isRoute = (path: string) => path.startsWith("routes/") && path !== "routes/__root.tsx";
  expect(
    breaking(isRoute, (module) => !/^@(tanstack\/|\/features\/|\/stores\/)/.test(module)),
  ).toEqual([]);
  const long = sources.filter(({ path, code }) => isRoute(path) && code.split("\n").length > 40);
  expect(long.map(({ path }) => path)).toEqual([]);
});

test("only api files know the API's addresses", () => {
  const knowing = sources.filter(({ path, code }) => !isApi(path) && /["'`]\/api\//.test(code));
  // The captcha widget fetches its own challenge.
  expect(knowing.map(({ path }) => path)).toEqual(["features/auth/altcha.tsx"]);
});
