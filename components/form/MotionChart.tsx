import React, { forwardRef, useImperativeHandle, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Line, Polyline, Rect } from "react-native-svg";
import Colors from "@/constants/colors";
import type { Rep } from "@/shared/form/analyze";

export interface MotionChartHandle {
  setTime: (ms: number) => void;
}

const H = 130;
const PAD = 10;
const LEFT = 40;
const MAX_POINTS = 240;

interface Props {
  times: number[];
  values: (number | null)[];
  unit: "graus" | "%";
  reps: Rep[];
  selected: number;
  onSeek: (ms: number) => void;
}

// Movimento ao longo da série, com um marcador que acompanha o vídeo.
// O tempo fica aqui dentro: só o gráfico redesenha enquanto o vídeo toca.
const MotionChart = forwardRef<MotionChartHandle, Props>(function MotionChart({ times, values, unit, reps, selected, onSeek }, ref) {
  const [width, setWidth] = useState(0);
  const [time, setTime] = useState(0);
  useImperativeHandle(ref, () => ({ setTime }), []);

  const from = Math.max(times[0], reps[0].start - 700);
  const to = Math.max(from + 1, Math.min(times[times.length - 1], reps[reps.length - 1].end + 700));
  const plotW = Math.max(1, width - LEFT - PAD);
  const x = (t: number) => LEFT + ((t - from) / (to - from)) * plotW;

  const { lines, min, max } = useMemo(() => {
    const inside = times.map((t, i) => ({ t, v: values[i] })).filter((p) => p.t >= from && p.t <= to);
    const seen = inside.flatMap((p) => (p.v === null ? [] : [p.v]));
    const lo = Math.min(...seen);
    const hi = Math.max(...seen);
    const step = Math.max(1, Math.ceil(inside.length / MAX_POINTS));
    const out: { t: number; v: number }[][] = [[]];
    inside.forEach((p, i) => {
      // Trecho sem medida interrompe a linha
      if (p.v === null) {
        if (out[out.length - 1].length) out.push([]);
      } else if (i % step === 0) out[out.length - 1].push({ t: p.t, v: p.v });
    });
    return { lines: out.filter((l) => l.length > 1), min: lo, max: Math.max(hi, lo + 1) };
  }, [times, values, from, to]);

  const y = (v: number) => PAD + (1 - (v - min) / (max - min)) * (H - 2 * PAD);
  const suffix = unit === "graus" ? "°" : "%";
  const rep = reps[selected];

  return (
    <Pressable
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onPress={(e) => onSeek(Math.min(to, Math.max(from, from + ((e.nativeEvent.locationX - LEFT) / plotW) * (to - from))))}
      style={{ height: H }}
      accessibilityRole="image"
      accessibilityLabel={`Gráfico do movimento, de ${Math.round(min)}${suffix} a ${Math.round(max)}${suffix}`}
    >
      {width > 0 ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width={width} height={H}>
            {rep ? <Rect x={x(rep.start)} y={0} width={Math.max(2, x(rep.end) - x(rep.start))} height={H} rx={6} fill={Colors.cobaltSoft} /> : null}
            <Line x1={LEFT} x2={width - PAD} y1={y(min)} y2={y(min)} stroke={Colors.progressTrack} strokeWidth={1} />
            <Line x1={LEFT} x2={width - PAD} y1={y(max)} y2={y(max)} stroke={Colors.progressTrack} strokeWidth={1} />
            {lines.map((l) => (
              <Polyline key={l[0].t} points={l.map((p) => `${x(p.t)},${y(p.v)}`).join(" ")} fill="none" stroke={Colors.secondary} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {time >= from && time <= to ? <Line x1={x(time)} x2={x(time)} y1={0} y2={H} stroke={Colors.text} strokeWidth={2} /> : null}
          </Svg>
          <Text style={[styles.tick, { top: y(max) - 8 }]}>{Math.round(max)}{suffix}</Text>
          <Text style={[styles.tick, { top: y(min) - 8 }]}>{Math.round(min)}{suffix}</Text>
        </View>
      ) : null}
    </Pressable>
  );
});

export default MotionChart;

const styles = StyleSheet.create({
  tick: { position: "absolute", left: 0, width: LEFT - 6, textAlign: "right", fontFamily: "Rubik_400Regular", fontSize: 11, lineHeight: 16, color: Colors.textSecondary },
});
