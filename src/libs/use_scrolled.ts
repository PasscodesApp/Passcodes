import { useCallback, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

/**
 * True while the content is scrolled under the app bar, for the MD3
 * on-scroll colour of `AppBar` (`elevated`). It only changes state when the
 * answer flips, so a scroll doesn't re-render the screen on every frame.
 */
export function useScrolled() {
  const [scrolled, setScrolled] = useState(false);

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      setScrolled(event.nativeEvent.contentOffset.y > 0);
    },
    [],
  );

  return { scrolled, onScroll };
}
