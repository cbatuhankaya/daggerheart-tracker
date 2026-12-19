import { Die } from "../types/Die";

/** Get the density multiplier for a die */
export function getDieDensity(die: Die): number {
  if (die.style === "IRON") {
    return 2;
  }
  return 1;
}
