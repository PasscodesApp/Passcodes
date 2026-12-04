import { requireNativeModule } from "expo-modules-core";
import { PasscodesNativeCryptoModuleInterface } from "./PasscodesNativeCrypto.types";

// The string 'PasscodesNativeCrypto' MUST match the Name("...") string
// defined in PasscodesNativeCryptoModule.kt.
export default requireNativeModule<PasscodesNativeCryptoModuleInterface>(
  "PasscodesNativeCrypto",
);
