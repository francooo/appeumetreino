import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { queryClient } from "@/lib/query-client";
import { AppProvider } from "@/contexts/AppContext";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { syncNotificationsOnStart } from "@/lib/notifications";
import {
  useFonts,
  Rubik_400Regular,
  Rubik_500Medium,
  Rubik_600SemiBold,
  Rubik_700Bold,
  Rubik_800ExtraBold,
} from "@expo-google-fonts/rubik";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";

SplashScreen.preventAutoHideAsync();

// Tocar numa notificação abre o tópico (ou a lista de avisos)
function openFromNotification(response: Notifications.NotificationResponse | null) {
  const data = response?.notification.request.content.data as { postId?: string; url?: string } | undefined;
  if (data?.postId) router.push({ pathname: "/community-post", params: { id: data.postId } });
  else if (data?.url) router.push(data.url as any);
}

function useNotificationNavigation() {
  useEffect(() => {
    syncNotificationsOnStart();
    // app aberto pela notificação estando fechado
    Notifications.getLastNotificationResponseAsync().then((r) => {
      if (r) setTimeout(() => openFromNotification(r), 600);
    });
    const sub = Notifications.addNotificationResponseReceivedListener(openFromNotification);
    return () => sub.remove();
  }, []);
}

function RootLayoutNav() {
  useNotificationNavigation();
  return (
    <Stack screenOptions={{ headerShown: false, headerBackTitle: "Voltar" }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="onboarding/index" />
      <Stack.Screen name="(auth)" options={{ presentation: "modal" }} />
      <Stack.Screen name="level-select" />
      <Stack.Screen name="equipment-capture" />
      <Stack.Screen name="processing" />
      <Stack.Screen name="workout-result" />
      <Stack.Screen name="active-workout" />
      <Stack.Screen name="exercise-detail" />
      <Stack.Screen name="identify-equipment" />
      <Stack.Screen name="vision-result" />
      <Stack.Screen name="add-equipment" />
      <Stack.Screen name="edit-profile" />
      <Stack.Screen name="meal-entry" />
      <Stack.Screen name="barcode-scan" />
      <Stack.Screen name="checkin-entry" />
      <Stack.Screen name="medals" />
      <Stack.Screen name="ranking" />
      <Stack.Screen name="community-post" />
      <Stack.Screen name="community-new" />
      <Stack.Screen name="community-admin" />
      <Stack.Screen name="blocked-users" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="nutrition-setup" />
      <Stack.Screen name="nutrition-plan" />
      <Stack.Screen name="nutrition-chat" />
      <Stack.Screen name="progress-photos" />
      <Stack.Screen name="progress-camera" />
      <Stack.Screen name="progress-compare" />
      <Stack.Screen name="form-record" />
      <Stack.Screen name="form-result" />
      <Stack.Screen name="exercise-progress" />
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Rubik_400Regular,
    Rubik_500Medium,
    Rubik_600SemiBold,
    Rubik_700Bold,
    Rubik_800ExtraBold,
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: "#F7F5EF" }} />;
  }

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <KeyboardProvider>
            <AppProvider>
              <StatusBar style="dark" />
              <RootLayoutNav />
            </AppProvider>
          </KeyboardProvider>
        </GestureHandlerRootView>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
