import { DomainError } from "../domain/errors.js";

/** Tells "the chain did not answer" apart from "the chain said no". */
export async function chainAnswer<T>(answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (cause) {
    throw new DomainError("chain_unavailable", "the chain cannot be read right now, try again later", { cause });
  }
}
