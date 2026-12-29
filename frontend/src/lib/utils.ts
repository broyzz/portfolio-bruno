import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

/** Junta classes do Tailwind e resolve as que se contradizem. */
export function cn(...classes: ClassValue[]) {
  return twMerge(clsx(classes))
}
