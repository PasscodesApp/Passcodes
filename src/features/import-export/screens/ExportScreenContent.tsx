import Text from "@/components/Text";
import {
  useCategoryRepository,
  usePasswordRepository,
} from "@/contexts/RepositoryContext";
import {
  confirmIdentity,
  describeAuthFailure,
  isAuthenticated,
} from "@/features/biometrics";
import { FontAwesome6 } from "@react-native-vector-icons/fontawesome6/static";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, ScrollView } from "react-native";
import { Button, Card, useTheme } from "react-native-paper";

import FormatSelector from "../components/FormatSelector";
import { saveTextFile } from "../files";
import { backupCipher } from "../runtime";
import { exportPasswords } from "../services/exportService";
import { isEncryptedFormat, type ExportOutcome, type TransferFormat } from "../types";
import usePasswordPrompt from "../usePasswordPrompt";

interface ExportCounts {
  active: number;
  deleted: number;
}

export default function ExportScreenContent() {
  const theme = useTheme();
  const passwordRepository = usePasswordRepository();
  const categoryRepository = useCategoryRepository();
  const { ask, dialog } = usePasswordPrompt();

  const [format, setFormat] = useState<TransferFormat>("google-csv");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<ExportOutcome | null>(null);

  // undefined = loading, null = the counts could not be read.
  const [counts, setCounts] = useState<ExportCounts | null | undefined>(
    undefined,
  );

  const runningRef = useRef(false);

  // Re-read from the repository whenever the screen is shown, so the numbers
  // are never a stale copy.
  const refreshCount = useCallback(() => {
    Promise.all([passwordRepository.count(), passwordRepository.countDeleted()])
      .then(([active, deleted]) => setCounts({ active, deleted }))
      .catch(() => setCounts(null));
  }, [passwordRepository]);

  useFocusEffect(refreshCount);

  const isBackup = format !== "google-csv";

  // The CSV holds active passwords only; the Passcodes formats hold all.
  const exportable =
    counts == null
      ? counts
      : isBackup
        ? counts.active + counts.deleted
        : counts.active;

  async function handleExport() {
    if (runningRef.current) {
      return;
    }

    runningRef.current = true;
    setBusy(true);
    setOutcome(null);

    try {
      const identity = await confirmIdentity(
        "Authenticate to export your passwords",
      );

      if (!isAuthenticated(identity)) {
        // `null` = the user simply cancelled: nothing to tell them.
        const reason = describeAuthFailure(identity);

        if (reason) {
          Alert.alert("Authentication Failed", reason);
        }

        return;
      }

      let encryption: Parameters<typeof exportPasswords>[4];

      if (isEncryptedFormat(format)) {
        const password = await ask({ mode: "create" });

        if (password === null) {
          setOutcome({ status: "cancelled" });
          return;
        }

        encryption = { cipher: backupCipher, password };
      }

      setOutcome(
        await exportPasswords(
          format,
          { passwords: passwordRepository, categories: categoryRepository },
          saveTextFile,
          new Date(),
          encryption,
        ),
      );
    } finally {
      runningRef.current = false;
      setBusy(false);
      refreshCount();
    }
  }

  const noun = exportable === 1 ? "password" : "passwords";
  const countLabel =
    exportable === undefined
      ? "Counting passwords…"
      : exportable === null || counts == null
        ? "The number of passwords couldn't be read."
        : exportable === 0
          ? "You have no passwords to export yet."
          : isBackup && counts.deleted > 0
            ? `${exportable} ${noun} will be exported, including ${counts.deleted} in Recently deleted.`
            : `${exportable} ${noun} will be exported.`;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
      <Text
        variant="bodyMedium"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        Choose a format. All of your stored passwords are exported
        {isBackup
          ? ", together with your categories and everything in Recently deleted"
          : ""}
        .
      </Text>

      <FormatSelector value={format} onChange={setFormat} disabled={busy} />

      <Card>
        <Card.Content style={{ gap: 8 }}>
          <Text variant="titleMedium" accessibilityLiveRegion="polite">
            {countLabel}
          </Text>
          <Text
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {isEncryptedFormat(format)
              ? "The file is locked with a password you choose next. Keep that password safe: Passcodes can't recover it, and without it the file can't be opened."
              : "The exported file is not encrypted. Anyone who gets the file can read your passwords, so keep it somewhere safe."}
          </Text>
        </Card.Content>
      </Card>

      <Button
        mode="contained"
        icon={({ size, color }) => (
          <FontAwesome6
            name="file-export"
            iconStyle="solid"
            size={size}
            color={color}
          />
        )}
        onPress={handleExport}
        loading={busy}
        disabled={busy || !exportable}
        aria-label="Export passwords"
      >
        {busy ? "Exporting…" : "Export"}
      </Button>

      {outcome ? <ExportStatus outcome={outcome} /> : null}

      {dialog}
    </ScrollView>
  );
}

function ExportStatus({ outcome }: { outcome: ExportOutcome }) {
  const theme = useTheme();

  return (
    <Card>
      <Card.Content style={{ gap: 8 }}>
        {outcome.status === "failed" ? (
          <>
            <Text variant="titleMedium" style={{ color: theme.colors.error }}>
              Export failed
            </Text>
            <Text accessibilityLiveRegion="polite">{outcome.message}</Text>
          </>
        ) : outcome.status === "empty" ? (
          <>
            <Text variant="titleMedium">Nothing to export</Text>
            <Text accessibilityLiveRegion="polite">
              You have no passwords to export yet.
            </Text>
          </>
        ) : outcome.status === "cancelled" ? (
          <>
            <Text variant="titleMedium">Export cancelled</Text>
            <Text accessibilityLiveRegion="polite">Nothing was saved.</Text>
          </>
        ) : (
          <>
            <Text variant="titleMedium">Export saved</Text>
            <Text accessibilityLiveRegion="polite">
              {`${outcome.count} ${outcome.count === 1 ? "password was" : "passwords were"} saved to the location you chose.`}
            </Text>
          </>
        )}
      </Card.Content>
    </Card>
  );
}
