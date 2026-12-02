import { defineConfig } from "jest-config";

export default defineConfig({
  transformIgnorePatterns: ["node_modules/(?!(@noble/hashes)/)"],
});
