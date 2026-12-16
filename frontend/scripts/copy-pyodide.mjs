// Copies the self-hosted Pyodide runtime into public/pyodide (spec 4 and 8.3: no CDN).
import fs from "node:fs"
import path from "node:path"
const src = path.resolve("node_modules/pyodide")
const dst = path.resolve("public/pyodide")
fs.mkdirSync(dst, { recursive: true })
for (const f of ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]) {
  fs.copyFileSync(path.join(src, f), path.join(dst, f))
}
console.log("Pyodide copied to public/pyodide")
