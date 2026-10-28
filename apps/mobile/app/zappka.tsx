import { useTheme } from "@bottlemap/ui-native";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useRef } from "react";
import { Alert, View } from "react-native";
import { useLinkZappka } from "../src/api/queries";
import { Loading } from "../src/components/States";

/** OAuth return route (bottlemap://zappka?code=…): links the Żappka account via POST /v1/me/zappka. */
export default function ZappkaCallback() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { colors } = useTheme();
  const link = useLinkZappka();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const done = () => (router.canGoBack() ? router.back() : router.replace("/account"));
    if (!code) {
      done();
      return;
    }
    link.mutate(code, {
      onSuccess: () => {
        Alert.alert("Żappka połączona", "Nagrody będą trafiać bezpośrednio do aplikacji Żappka.");
        done();
      },
      onError: () => {
        Alert.alert("Nie udało się połączyć", "Spróbuj ponownie później.");
        done();
      },
    });
  }, [code, link]);

  return (
    <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.bg }}>
      <Loading />
    </View>
  );
}
