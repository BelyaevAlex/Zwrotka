import { distanceM } from "@bottlemap/domain";
import {
  BrandMark,
  Button,
  Icon,
  IconButton,
  PointsPill,
  RadioCard,
  Text,
  toneColors,
  useTheme,
} from "@bottlemap/ui-native";
import type { ReportKind } from "@bottlemap/contracts";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError } from "../src/api/client";
import { uploadPhoto, useStore, useSubmitReport } from "../src/api/queries";
import { captureReportLocation, useDeviceLocation } from "../src/hooks/useLocation";
import { formatSignedPoints } from "../src/lib/format";
import { reportProblemMessage } from "../src/lib/problems";
import { REPORT_KINDS } from "../src/lib/status";
import { distanceLabel } from "../src/lib/time";

/** Points shown before submitting; the actual pending amount comes back in the response. */
const REPORT_POINTS = 10;

type Phase = "idle" | "locating" | "uploading" | "sending";

const PHASE_LABEL: Record<Phase, string> = {
  idle: "Wyślij zgłoszenie",
  locating: "Ustalam lokalizację…",
  uploading: "Wysyłam zdjęcie…",
  sending: "Wysyłam…",
};

interface PickedPhoto {
  uri: string;
  mimeType: string | null | undefined;
}

export default function ReportScreen() {
  const { storeId, machineId } = useLocalSearchParams<{ storeId: string; machineId: string }>();
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const store = useStore(storeId);
  const { location } = useDeviceLocation();
  const submit = useSubmitReport();

  const [kind, setKind] = useState<ReportKind>("WORKING");
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);

  const distance = store.data && location ? distanceM(location, store.data.location) : null;

  const pickPhoto = async (source: "camera" | "library") => {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7, exif: false };
    if (source === "camera") {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setError("Brak dostępu do aparatu. Możesz wybrać zdjęcie z galerii.");
        return;
      }
    }
    const res =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? undefined : res.assets[0];
    if (asset) setPhoto({ uri: asset.uri, mimeType: asset.mimeType });
  };

  const onSubmit = async () => {
    if (!machineId) return;
    setError(null);
    try {
      setPhase("locating");
      const fix = await captureReportLocation();
      if (!fix) {
        setError("Włącz dostęp do lokalizacji — zgłoszenie można wysłać tylko przy automacie.");
        return;
      }

      let photoKey: string | undefined;
      if (photo) {
        setPhase("uploading");
        try {
          photoKey = await uploadPhoto(photo.uri, photo.mimeType);
        } catch {
          setError("Nie udało się wysłać zdjęcia. Usuń je albo spróbuj ponownie.");
          return;
        }
      }

      setPhase("sending");
      const res = await submit.mutateAsync({
        machineId,
        kind,
        location: fix.location,
        accuracyM: fix.accuracyM,
        ...(photoKey ? { photoKey } : {}),
        ...(comment.trim() ? { comment: comment.trim().slice(0, 280) } : {}),
      });
      Alert.alert(
        "Dziękujemy za zgłoszenie!",
        `${formatSignedPoints(res.pendingPoints)} oczekuje na potwierdzenie. Punkty zatwierdzimy, gdy zgłoszenie potwierdzi się w ciągu 2 godzin.`,
      );
      router.back();
    } catch (e) {
      setError(reportProblemMessage(e instanceof ApiError ? e.problem : e));
    } finally {
      setPhase("idle");
    }
  };

  const errorTone = toneColors(colors, "danger");

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: (Platform.OS === "ios" ? spacing.lg : insets.top) + spacing.sm,
          paddingHorizontal: spacing.lg,
          paddingBottom: 120 + insets.bottom,
          gap: spacing.md,
        }}
      >
        <View style={styles.header}>
          <IconButton icon="close" accessibilityLabel="Zamknij" size={40} onPress={() => router.back()} />
          <PointsPill variant="soft" label={formatSignedPoints(REPORT_POINTS)} />
        </View>

        <View style={{ gap: 6, marginVertical: spacing.sm }}>
          <Text variant="title1" accessibilityRole="header">
            Jak działa butelkomat?
          </Text>
          <View style={styles.row}>
            <BrandMark variant="inline" />
            <Text variant="footnote" color="muted" numberOfLines={1} style={{ flex: 1 }}>
              {[store.data?.name, distance != null ? `${distanceLabel(distance)} od Ciebie` : null]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        </View>

        <View accessibilityRole="radiogroup" style={{ gap: spacing.md }}>
          {REPORT_KINDS.map((k) => (
            <RadioCard
              key={k.kind}
              title={k.title}
              description={k.description}
              icon={k.icon}
              tone={k.tone}
              selected={kind === k.kind}
              onPress={() => setKind(k.kind)}
            />
          ))}
        </View>

        {!extrasOpen ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setExtrasOpen(true)}
            style={[styles.extras, { backgroundColor: colors.surface2, borderRadius: radius.pill }]}
          >
            <Icon name="camera" size={18} color={colors.muted} />
            <Text variant="body" color="muted">
              Dodaj zdjęcie lub komentarz
            </Text>
          </Pressable>
        ) : (
          <View style={{ gap: spacing.sm }}>
            <TextInput
              value={comment}
              onChangeText={setComment}
              maxLength={280}
              multiline
              placeholder="Komentarz (opcjonalnie)"
              placeholderTextColor={colors.subtle}
              accessibilityLabel="Komentarz"
              style={[
                styles.input,
                {
                  backgroundColor: colors.surface2,
                  color: colors.text,
                  borderRadius: radius.md,
                  padding: spacing.md,
                },
              ]}
            />
            {photo ? (
              <View style={styles.row}>
                <Image
                  source={{ uri: photo.uri }}
                  style={{ width: 64, height: 64, borderRadius: radius.sm }}
                />
                <Button label="Usuń zdjęcie" variant="ghost" size="sm" onPress={() => setPhoto(null)} />
              </View>
            ) : (
              <View style={styles.row}>
                <Button
                  label="Zrób zdjęcie"
                  icon="camera"
                  variant="secondary"
                  size="sm"
                  onPress={() => void pickPhoto("camera")}
                />
                <Button
                  label="Z galerii"
                  variant="secondary"
                  size="sm"
                  onPress={() => void pickPhoto("library")}
                />
              </View>
            )}
            <Text variant="caption" color="subtle">
              Zdjęcia są moderowane i pozbawiane metadanych (EXIF) przed publikacją.
            </Text>
          </View>
        )}

        {error ? (
          <View
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[
              styles.error,
              { backgroundColor: errorTone.bg, borderRadius: radius.md, padding: spacing.md },
            ]}
          >
            <Icon name="alert" size={18} color={errorTone.fg} />
            <Text variant="footnote" tint={errorTone.fg} style={{ flex: 1 }}>
              {error}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            paddingBottom: insets.bottom + spacing.md,
            paddingHorizontal: spacing.lg,
            backgroundColor: colors.bg,
          },
        ]}
      >
        <Button
          label={PHASE_LABEL[phase]}
          loading={phase !== "idle"}
          disabled={!machineId}
          onPress={() => void onSubmit()}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  extras: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, height: 48 },
  input: { minHeight: 80, textAlignVertical: "top", fontSize: 15 },
  error: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 12 },
});
