import PasswordListItem, { rowPosition } from "@/components/PasswordListItem";
import type { Password } from "@/libs/category_groups";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

/** The gap between the rows of a segmented list (MD3 Expressive). */
const SEGMENT_GAP = 2;
const GRID_GAP = 8;

/**
 * Passwords laid out as a segmented list (1 column) or a grid (2 columns)
 * inside a section. Plain views, not a nested list, so it can live inside
 * the collapsible area of a section.
 */
function PasswordCardGrid({
  passwords,
  numColumns,
}: {
  passwords: Password[];
  numColumns: number;
}) {
  if (numColumns !== 2) {
    return (
      <View style={styles.list}>
        {passwords.map((password, index) => (
          <PasswordListItem
            key={password.id}
            item={password}
            position={rowPosition(index, passwords.length)}
          />
        ))}
      </View>
    );
  }

  const rows: Password[][] = [];
  for (let i = 0; i < passwords.length; i += 2) {
    rows.push(passwords.slice(i, i + 2));
  }

  return (
    <View style={styles.grid}>
      {rows.map((row) => (
        <View key={row[0]?.id} style={styles.gridRow}>
          {row.map((password) => (
            <PasswordListItem key={password.id} item={password} compact />
          ))}

          {row.length === 1 ? <View style={styles.spacer} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: SEGMENT_GAP,
  },
  grid: {
    gap: GRID_GAP,
  },
  gridRow: {
    flexDirection: "row",
    gap: GRID_GAP,
  },
  spacer: {
    flex: 1,
  },
});

export default memo(PasswordCardGrid);
