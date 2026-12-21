/**
 * node --test로 src의 TypeScript를 바로 실행하기 위한 경로 해석 훅.
 * Node 내장 타입 제거(type stripping)를 쓰고, tsconfig의 "@/*" 별칭과 확장자 없는 상대 경로를 .ts로 찾는다.
 * "server-only"는 Next.js 밖에서는 빈 모듈로 바꾼다.
 * JSON(예: 부산 샘플 docs/examples/busan-trip.json)은 번들러처럼 import 속성 없이 불러온다.
 */
import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CANDIDATES = ["", ".ts", ".tsx", "/index.ts"];

function findFile(base) {
  for (const suffix of CANDIDATES) {
    const file = base + suffix;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

export async function resolve(specifier, context, next) {
  if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  let base = null;
  if (specifier.startsWith("@/")) base = path.join(root, "src", specifier.slice(2));
  else if (specifier.startsWith("@docs/")) base = path.join(root, "docs", specifier.slice(6));
  else if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
  }
  if (base) {
    const file = findFile(base);
    if (file) return next(pathToFileURL(file).href, context);
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (url.endsWith(".json")) {
    return next(url, { ...context, importAttributes: { ...context.importAttributes, type: "json" } });
  }
  return next(url, context);
}
