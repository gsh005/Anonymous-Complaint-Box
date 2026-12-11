import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const short = (h: string | null | undefined, n = 10) =>
  !h ? "" : h.length <= 2 * n + 1 ? h : `${h.slice(0, n)}…${h.slice(-n)}`
