import React, { useRef, useState } from "react";
import { ActivityIndicator, Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import { BackButton } from "@/components/ui/Layout";
import { apiRequest } from "@/lib/query-client";
import { setScannedProduct, type ScannedProduct } from "@/lib/scanResult";

// Lê o código de barras de um produto embalado e busca o rótulo na Open Food Facts
export default function BarcodeScanScreen() {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [looking, setLooking] = useState(false);
  const busy = useRef(false);

  const lookUp = async (code: string) => {
    if (busy.current) return;
    busy.current = true;
    setLooking(true);
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const res = await apiRequest("GET", `/api/nutrition/barcode/${code}`);
      const product: ScannedProduct = await res.json();
      setScannedProduct(product);
      router.back();
    } catch (e: any) {
      const msg = String(e?.message || "");
      Alert.alert(
        msg.startsWith("404") ? "Produto não encontrado" : "Não foi possível consultar",
        msg.startsWith("404")
          ? "Este código não está na base da Open Food Facts. Fotografe a tabela nutricional da embalagem para o app ler os valores."
          : "Verifique sua conexão e tente de novo.",
        [{ text: "OK", onPress: () => { busy.current = false; setLooking(false); } }],
      );
    }
  };

  const denied = permission && !permission.granted;

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} shape="square" />
        <Text style={styles.headerTitle}>Código de barras</Text>
      </View>
      <Text style={styles.lead}>Aponte para o código de barras da embalagem. A tabela vem do rótulo cadastrado na Open Food Facts.</Text>

      <View style={styles.preview}>
        {permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e"] }}
            onBarcodeScanned={looking ? undefined : ({ data }) => lookUp(String(data).replace(/\D/g, ""))}
          />
        ) : (
          <View style={styles.permission}>
            <Icon name="scan" size={40} color="#FFFFFF" />
            <Text style={styles.permissionText}>Permita o acesso à câmera para ler o código de barras.</Text>
            <Pressable
              onPress={() => (denied && !permission?.canAskAgain ? Linking.openSettings() : requestPermission())}
              style={styles.permissionBtn}
              accessibilityRole="button"
            >
              <Text style={styles.permissionBtnText}>{denied && !permission?.canAskAgain ? "Abrir configurações" : "Permitir câmera"}</Text>
            </Pressable>
          </View>
        )}
        <View style={styles.frame} pointerEvents="none" />
        {looking && (
          <View style={styles.looking}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.lookingText}>Buscando o rótulo...</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background, paddingHorizontal: 20, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 16 },
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  lead: { fontFamily: "Rubik_400Regular", fontSize: 15, lineHeight: 22, color: Colors.textSecondary },
  preview: { flex: 1, borderRadius: 24, overflow: "hidden", backgroundColor: Colors.heroDark },
  frame: {
    position: "absolute",
    left: "12%",
    right: "12%",
    top: "38%",
    height: "22%",
    borderRadius: 16,
    borderWidth: 4,
    borderColor: Colors.primary,
  },
  permission: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 24 },
  permissionText: { fontFamily: "Rubik_400Regular", fontSize: 15, color: "#FFFFFF", textAlign: "center" },
  permissionBtn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: Colors.primary, justifyContent: "center" },
  permissionBtnText: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: Colors.onPrimary },
  looking: { ...StyleSheet.absoluteFillObject, backgroundColor: Colors.overlay, alignItems: "center", justifyContent: "center", gap: 12 },
  lookingText: { fontFamily: "Rubik_600SemiBold", fontSize: 16, color: "#FFFFFF" },
});
