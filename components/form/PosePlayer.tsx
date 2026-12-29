import React, { forwardRef, useImperativeHandle, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useEvent, useEventListener } from "expo";
import { VideoView, useVideoPlayer } from "expo-video";
import Svg, { Circle, Line } from "react-native-svg";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import { BONES, MIN_VISIBILITY, P, frameAt, type PoseVideo } from "@/shared/form/pose";

export interface PosePlayerHandle {
  seek: (ms: number) => void;
}

const JOINTS = Object.values(P).filter((i) => i >= P.leftShoulder);

// Vídeo da série com o esqueleto desenhado por cima, no mesmo instante do vídeo
const PosePlayer = forwardRef<
  PosePlayerHandle,
  { uri: string; pose: PoseVideo; maxWidth: number; maxHeight: number; onTime?: (ms: number) => void }
>(function PosePlayer({ uri, pose, maxWidth, maxHeight, onTime }, ref) {
  const [time, setTime] = useState(0);
  const [slow, setSlow] = useState(false);
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.timeUpdateEventInterval = 0.04;
  });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  const { status } = useEvent(player, "statusChange", { status: player.status });
  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    setTime(currentTime * 1000);
    onTime?.(currentTime * 1000);
  });

  useImperativeHandle(ref, () => ({
    seek: (ms) => {
      player.currentTime = ms / 1000;
      setTime(ms);
      onTime?.(ms);
    },
  }));

  // mesmo formato do vídeo: o desenho cobre exatamente a imagem
  const scale = Math.min(maxWidth / pose.width, maxHeight / pose.height);
  const w = Math.round(pose.width * scale);
  const h = Math.round(pose.height * scale);
  const points = useMemo(() => (pose.frames.length ? pose.frames[frameAt(pose.frames, time)].points : null), [pose, time]);

  return (
    <View style={styles.wrap}>
      <View style={[styles.frame, { width: w, height: h }]}>
        {/* O VideoView repassa o toque ao JS por conta própria: fora do Pressable e sem receber toques,
            para um toque não valer por dois (tocar e pausar em seguida) */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="fill" nativeControls={false} surfaceType="textureView" />
        </View>
        <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
          {points
            ? BONES.filter(([a, b]) => points[a].v >= MIN_VISIBILITY && points[b].v >= MIN_VISIBILITY).map(([a, b]) => (
                <Line
                  key={`${a}-${b}`}
                  x1={points[a].x * w}
                  y1={points[a].y * h}
                  x2={points[b].x * w}
                  y2={points[b].y * h}
                  stroke={Colors.primary}
                  strokeWidth={3}
                  strokeLinecap="round"
                />
              ))
            : null}
          {points
            ? JOINTS.filter((i) => points[i].v >= MIN_VISIBILITY).map((i) => (
                <Circle key={i} cx={points[i].x * w} cy={points[i].y * h} r={4} fill="#FFFFFF" stroke={Colors.heroDark} strokeWidth={1.5} />
              ))
            : null}
        </Svg>
        {!isPlaying ? (
          <View style={styles.play} pointerEvents="none">
            <Icon name="play" size={34} color={Colors.text} strokeWidth={2.4} />
          </View>
        ) : null}
        <Pressable
          onPress={() => (player.playing ? player.pause() : player.play())}
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? "Pausar vídeo" : "Reproduzir vídeo"}
        />
      </View>
      {status === "error" ? <Text style={styles.error}>Não foi possível reproduzir este vídeo.</Text> : null}
      <Pressable
        onPress={() => {
          player.playbackRate = slow ? 1 : 0.5;
          setSlow(!slow);
        }}
        style={[styles.speed, slow && styles.speedOn]}
        accessibilityRole="switch"
        accessibilityState={{ checked: slow }}
      >
        <Text style={[styles.speedText, slow && { color: Colors.text }]}>Câmera lenta</Text>
      </Pressable>
    </View>
  );
});

export default PosePlayer;

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: 10 },
  frame: { borderRadius: 24, overflow: "hidden", backgroundColor: Colors.heroDark },
  play: {
    position: "absolute",
    alignSelf: "center",
    top: "50%",
    marginTop: -34,
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  error: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.error },
  speed: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  speedOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  speedText: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.textSecondary },
});
