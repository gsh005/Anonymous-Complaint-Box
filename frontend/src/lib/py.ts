// Tiny RPC wrapper around the Pyodide worker.
import PyWorker from "./py.worker.ts?worker"

let worker: Worker | null = null
let seq = 0
const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()

function w() {
  if (!worker) {
    worker = new PyWorker()
    worker.onmessage = (ev) => {
      const { id, result, error } = ev.data
      const p = waiting.get(id)
      if (!p) return
      waiting.delete(id)
      error ? p.reject(new Error(error)) : p.resolve(result)
    }
  }
  return worker
}

export function py<T = any>(op: string, args?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = ++seq
    waiting.set(id, { resolve, reject })
    w().postMessage({ id, op, args })
  })
}

export const warmUp = () => py<{ ok: boolean; version: string }>("init")
