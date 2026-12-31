import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Polyline } from "react-native-svg";
import Colors from "@/constants/colors";

export interface ChartPoint {
  day: string; // AAAA-MM-DD
  value: number;
}

const H = 170;
const TOP = 14;
const BOTTOM = 14;
const LEFT = 46;
const RIGHT = 14;

const dayText = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;

/** Passo "redondo" para no máximo 4 faixas no eixo. */
function niceStep(range: number) {
  const raw = Math.max(range, 1) / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((m) => m * pow >= raw) ?? 10) * pow;
}

// Uma série só, com a data no eixo em escala de tempo. Tocar mostra o valor do dia.
export default function ProgressChart({ points, format }: { points: ChartPoint[]; format: (v: number) => string }) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState(points.length - 1);
  useEffect(() => setPicked(points.length - 1), [points]);
  if (!points.length) return null;

  const time = (d: string) => new Date(`${d}T12:00:00Z`).getTime();
  const t0 = time(points[0].day);
  const span = time(points[points.length - 1].day) - t0;
  const values = points.map((p) => p.value);
  const lo = Math.min(...values);
  const step = niceStep(Math.max(...values) - lo);
  const min = Math.max(0, Math.floor(lo / step) * step - (lo > 0 && lo % step === 0 ? step : 0));
  const max = Math.max(min + step, Math.ceil(Math.max(...values) / step) * step);
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);

  const plotW = Math.max(0, width - LEFT - RIGHT);
  const x = (d: string) => LEFT + (span ? ((time(d) - t0) / span) * plotW : plotW / 2);
  const y = (v: number) => TOP + (1 - (v - min) / (max - min)) * (H - TOP - BOTTOM);
  const active = points[Math.min(picked, points.length - 1)];

  const pick = (px: number) => {
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.day) - px) < Math.abs(x(points[best].day) - px)) best = i;
    });
    setPicked(best);
  };

  return (
    <View>
      <Text style={styles.value}>
        {format(active.value)} <Text style={styles.valueDay}>em {dayText(active.day)}</Text>
      </Text>
      <Pressable
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onPress={(e) => pick(e.nativeEvent.locationX)}
        style={{ height: H }}
        accessibilityRole="image"
        accessibilityLabel={`Gráfico: de ${format(points[0].value)} em ${dayText(points[0].day)} a ${format(points[points.length - 1].value)} em ${dayText(points[points.length - 1].day)}`}
      >
        {width > 0 ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={width} height={H}>
              {ticks.map((t) => (
                <Line key={t} x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} stroke={Colors.progressTrack} strokeWidth={1} />
              ))}
              <Line x1={x(active.day)} x2={x(active.day)} y1={TOP} y2={H - BOTTOM} stroke={Colors.border} strokeWidth={1} />
              {points.length > 1 ? (
                <Polyline
                  points={points.map((p) => `${x(p.day)},${y(p.value)}`).join(" ")}
                  fill="none"
                  stroke={Colors.secondary}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null}
              {points.map((p) =>
                p === active || points.length <= 12 ? (
                  <Circle key={p.day} cx={x(p.day)} cy={y(p.value)} r={p === active ? 6 : 4} fill={Colors.secondary} stroke={Colors.card} strokeWidth={2} />
                ) : null,
              )}
            </Svg>
            {ticks.map((t) => (
              <Text key={t} style={[styles.tick, { top: y(t) - 8 }]} numberOfLines={1}>
                {t.toLocaleString("pt-BR")}
              </Text>
            ))}
          </View>
        ) : null}
      </Pressable>
      <View style={styles.days}>
        <Text style={styles.day}>{dayText(points[0].day)}</Text>
        {points.length > 1 ? <Text style={styles.day}>{dayText(points[points.length - 1].day)}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  value: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  valueDay: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary },
  tick: { position: "absolute", left: 0, width: LEFT - 8, textAlign: "right", fontFamily: "Rubik_400Regular", fontSize: 11, lineHeight: 16, color: Colors.textSecondary },
  days: { flexDirection: "row", justifyContent: "space-between", paddingLeft: LEFT, paddingRight: RIGHT },
  day: { fontFamily: "Rubik_400Regular", fontSize: 12, color: Colors.textSecondary },
});
