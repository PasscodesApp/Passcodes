import { defineConfig } from "jest";

export default defineConfig({
  transformIgnorePatterns: ["node_modules/(?!(...|@noble/hashes)/)"],
});
