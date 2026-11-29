import { useSecretScreenController } from "@/features/screenshot-prevention";
import FontAwesome6 from "@react-native-vector-icons/fontawesome6";
import { useState } from "react";
import { TextInput, type TextInputProps } from "react-native-paper";
import FormTextField from "./FormTextField";

type StrippedTextFieldProps = Omit<
  TextInputProps,
  "secureTextEntry" | "endAccessory"
>;
type SecureTextFieldProps = StrippedTextFieldProps & {
  /* generally, you can set to name of screen route, we need it for screen shot prevention */
  screenCaptureKey: string;
};

export default function SecureTextField({
  screenCaptureKey,
  ...props
}: SecureTextFieldProps) {
  const { preventScreenShots, allowScreenShots } =
    useSecretScreenController(screenCaptureKey);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  return (
    <FormTextField
      autoCapitalize="none"
      autoCorrect={false}
      secureTextEntry={!isPasswordVisible}
      endAccessory={(accessoryProps) => (
        <TextInput.Icon
          {...accessoryProps}
          aria-label={isPasswordVisible ? "Hide password" : "Show password"}
          onPress={() => {
            setIsPasswordVisible((prev) => {
              // Note: this checks are hard to understand,
              // because we using previous state, read it twice!!
              if (!prev) {
                preventScreenShots();
              } else {
                allowScreenShots();
              }

              return !prev;
            });
          }}
          icon={({ size, color }) => (
            <FontAwesome6
              name={isPasswordVisible ? "eye-slash" : "eye"}
              size={size - 6}
              color={color}
              iconStyle="solid"
            />
          )}
          forceTextInputFocus={false}
        />
      )}
      {...props}
    />
  );
}
