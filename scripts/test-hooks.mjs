/**
 * `npm test`용 모듈 해석 훅. 새 패키지 없이 Node 내장 테스트 러너(node --test)로 TypeScript 모듈을 시험한다.
 * - "@/..." → src/... (tsconfig paths와 같음)
 * - 확장자 없는 상대 경로 → .ts / .tsx / index.ts
 * - JSON은 import 속성 없이 불러온다
 * 타입 표기는 Node의 type stripping이 지운다. JSX가 있는 화면 컴포넌트는 대상이 아니다.
 */
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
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

registerHooks({
  resolve(specifier, context, nextResolve) {
    let base = null;
    if (specifier.startsWith("@/")) base = path.join(root, "src", specifier.slice(2));
    else if (specifier.startsWith("@docs/")) base = path.join(root, "docs", specifier.slice(6));
    else if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
      base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    }
    const file = base && findFile(base);
    if (file) return nextResolve(pathToFileURL(file).href, context);
    return nextResolve(specifier, context);
  },
  // 번들러처럼 JSON을 import 속성 없이 불러온다 (예: 부산 샘플 docs/examples/busan-trip.json).
  load(url, context, nextLoad) {
    if (url.endsWith(".json")) return nextLoad(url, { ...context, importAttributes: { ...context.importAttributes, type: "json" } });
    return nextLoad(url, context);
  },
});
