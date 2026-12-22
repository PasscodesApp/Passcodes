/**
 * The only file in this module that imports a native/Expo module -- same
 * "pure logic / runtime glue" split the rest of the app uses (see
 * `features/biometrics/runtime.ts`). Everything else here can be unit
 * tested without it.
 */
import AsyncStorage from "expo-sqlite/kv-store";

import type { Storage } from "./kv";

export const storage: Storage = AsyncStorage;
