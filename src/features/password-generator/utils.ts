import type {
  PasswordGeneratorOptions,
  RandomSource,
} from "@passcodes/passalgo/passwords";
import { randomInt, randomReady } from "@/features/crypto";
import { useEffect, useState } from "react";

/** Backed by libsodium (`randombytes_uniform`); see `features/crypto/random.ts`. */
export const secureRandom: RandomSource = { randomInt };

/**
 * `true` once `secureRandom` can be used. libsodium starts loading as soon
 * as the crypto module is imported, so this is normally already `true` by
 * the time the generator screen mounts.
 */
export function useSecureRandomReady(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    randomReady()
      .then(() => {
        if (active) {
          setReady(true);
        }
      })
      .catch(() => {
        // Left `false`: the screen keeps generation disabled rather than
        // falling back to a weaker source of randomness.
      });

    return () => {
      active = false;
    };
  }, []);

  return ready;
}

export const DEFAULT_PASSWORD_OPTIONS: PasswordGeneratorOptions = {
  length: 16,
  uppercase: true,
  lowercase: true,
  numbers: false,
  symbols: false,
};

export const MIN_PASSWORD_LENGTH = 4;
export const MAX_PASSWORD_LENGTH = 64;
