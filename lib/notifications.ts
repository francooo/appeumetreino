// Avisos da comunidade sem Firebase: o app acorda em segundo plano (no mínimo a cada 15 min,
// quando o Android permitir), pergunta ao servidor se há avisos novos e mostra uma notificação
// local. O sininho dentro do app é a fonte completa; isto só chama a atenção.
import { Alert, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import * as BackgroundTask from "expo-background-task";
import { getUser } from "@/lib/storage";
import { getApiUrl } from "@/lib/query-client";

export const CHECK_TASK = "community-notifications-check";
const CHANNEL = "comunidade";
const KEYS = {
  since: "eu_me_treino_notif_since",
  enabled: "eu_me_treino_notif_enabled", // "1" ligado, "0" desligado pelo usuário
  asked: "eu_me_treino_notif_asked",
};

interface NewItem {
  id: string;
  postId: string;
  title: string;
  text: string;
  createdAt: string;
}

// Com o app aberto, mostra a notificação também (raro: a verificação roda em segundo plano)
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Marca "visto até agora": o que já apareceu no sininho não vira notificação depois. */
export async function markSeenNow() {
  await AsyncStorage.setItem(KEYS.since, new Date().toISOString());
}

/** Pergunta ao servidor e mostra as notificações locais. Usado pela tarefa em segundo plano. */
export async function checkForNew(): Promise<number> {
  if ((await AsyncStorage.getItem(KEYS.enabled)) !== "1") return 0;
  const user = await getUser();
  if (!user?.token) return 0;
  const since = (await AsyncStorage.getItem(KEYS.since)) || new Date(Date.now() - 86_400_000).toISOString();
  // fetch global (não o expo/fetch): roda também no modo sem tela da tarefa em segundo plano
  const res = await fetch(`${getApiUrl()}/api/community/notifications/new?since=${encodeURIComponent(since)}`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  if (!res.ok) return 0;
  const { items } = (await res.json()) as { items: NewItem[]; unread: number };
  if (!items.length) return 0;
  const newest = items.reduce((m, i) => (i.createdAt > m ? i.createdAt : m), since);
  await AsyncStorage.setItem(KEYS.since, new Date(new Date(newest).getTime() + 1).toISOString());

  if (items.length <= 2) {
    for (const i of items) {
      await Notifications.scheduleNotificationAsync({
        content: { title: i.title, body: i.text, data: { postId: i.postId, notificationId: i.id } },
        trigger: Platform.OS === "android" ? { channelId: CHANNEL } : null,
      });
    }
  } else {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Novidades na comunidade",
        body: `${items[0].title} e mais ${items.length - 1} ${items.length - 1 === 1 ? "aviso" : "avisos"}`,
        data: { url: "/notifications" },
      },
      trigger: Platform.OS === "android" ? { channelId: CHANNEL } : null,
    });
  }
  return items.length;
}

// A tarefa precisa ser definida no carregamento do app (este arquivo é importado em app/_layout.tsx)
TaskManager.defineTask(CHECK_TASK, async () => {
  try {
    await checkForNew();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

async function ensureChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: "Comunidade",
    description: "Comentários, respostas e curtidas nos seus tópicos",
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

async function registerTask() {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return false;
  if (!(await TaskManager.isTaskRegisteredAsync(CHECK_TASK))) {
    await BackgroundTask.registerTaskAsync(CHECK_TASK, { minimumInterval: 15 });
  }
  return true;
}

export type NotifState = "on" | "off" | "denied";

// granted vem do PermissionResponse do expo-modules-core
const isGranted = (p: unknown) => {
  const r = p as { granted?: boolean; status?: string };
  return r.granted ?? r.status === "granted";
};

export async function getNotificationState(): Promise<NotifState> {
  const enabled = (await AsyncStorage.getItem(KEYS.enabled)) === "1";
  if (!enabled) return "off";
  const perm = await Notifications.getPermissionsAsync();
  return isGranted(perm) ? "on" : "denied";
}

/** Liga os avisos: pede a permissão do Android, cria o canal e agenda a verificação. */
export async function enableNotifications(): Promise<NotifState> {
  await AsyncStorage.setItem(KEYS.asked, "1");
  const perm = await Notifications.requestPermissionsAsync();
  if (!isGranted(perm)) {
    await AsyncStorage.setItem(KEYS.enabled, "0");
    return "denied";
  }
  await ensureChannel();
  await AsyncStorage.setItem(KEYS.enabled, "1");
  await markSeenNow();
  await registerTask();
  return "on";
}

export async function disableNotifications() {
  await AsyncStorage.setItem(KEYS.enabled, "0");
  if (await TaskManager.isTaskRegisteredAsync(CHECK_TASK)) await BackgroundTask.unregisterTaskAsync(CHECK_TASK);
}

/** Ao abrir o app: se os avisos estão ligados, garante a tarefa agendada (ex.: depois de atualizar o app). */
export async function syncNotificationsOnStart() {
  try {
    if ((await getNotificationState()) === "on") {
      await ensureChannel();
      await registerTask();
    }
  } catch (e) {
    console.warn("Avisos:", e);
  }
}

/** Depois de publicar ou comentar pela primeira vez: oferece ligar os avisos (pergunta uma vez só). */
export async function maybeAskNotifications() {
  if (await alreadyAsked()) return;
  await AsyncStorage.setItem(KEYS.asked, "1");
  Alert.alert(
    "Quer ser avisado?",
    "Mostramos uma notificação quando comentarem, responderem ou curtirem seus tópicos. Dá para mudar depois no sininho.",
    [
      { text: "Agora não", style: "cancel" },
      { text: "Ativar avisos", onPress: () => enableNotifications().catch(() => {}) },
    ],
  );
}

/** Já perguntamos uma vez (depois de publicar ou comentar)? */
export async function alreadyAsked() {
  return (await AsyncStorage.getItem(KEYS.asked)) === "1";
}
