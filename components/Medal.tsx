import React from "react";
import { View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import { BADGE_TIER_COLORS, type BadgeTier } from "@/shared/badges";

// Medalha desenhada em SVG: fita, aro na cor da faixa (bronze, prata, ouro ou conquista única)
// e o ícone da medalha no centro. Bloqueada fica em cinza.
const LOCKED = { rim: "#C9CBD1", rimDark: "#AEB1B8", face: "#EEECE4", ribbonA: "#D9D8D1", ribbonB: "#CFCEC6", icon: Colors.textMuted };

function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v + 255 * amount)));
  const r = ch(n >> 16), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

export default function Medal({
  tier,
  icon,
  size = 72,
}: {
  tier: BadgeTier | null;
  icon: string;
  size?: number;
}) {
  const locked = !tier;
  const rim = locked ? LOCKED.rim : BADGE_TIER_COLORS[tier];
  const rimDark = locked ? LOCKED.rimDark : shade(rim, -0.18);
  const face = locked ? LOCKED.face : shade(rim, 0.38);
  const ribbonA = locked ? LOCKED.ribbonA : Colors.secondary;
  const ribbonB = locked ? LOCKED.ribbonB : shade(Colors.secondary, -0.15);
  const iconColor = locked ? LOCKED.icon : tier === "unica" ? Colors.onPrimary : shade(rim, -0.45);
  const h = size * 1.2;
  const gid = `m${tier ?? "x"}`;
  return (
    <View style={{ width: size, height: h }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={h} viewBox="0 0 100 120">
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={rim} />
            <Stop offset="1" stopColor={rimDark} />
          </LinearGradient>
        </Defs>
        {/* fita */}
        <Path d="M26 0h18l12 46H38z" fill={ribbonA} />
        <Path d="M74 0H56L44 46h18z" fill={ribbonB} />
        {/* medalha */}
        <Circle cx={50} cy={78} r={40} fill={`url(#${gid})`} />
        <Circle cx={50} cy={78} r={31} fill={face} />
        <Circle cx={50} cy={78} r={35.5} fill="none" stroke="#FFFFFF" strokeOpacity={locked ? 0.4 : 0.55} strokeWidth={1.5} strokeDasharray="2 3" />
      </Svg>
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: (78 / 120) * h - size * 0.17,
          alignItems: "center",
        }}
      >
        <Icon name={icon as IconName} size={size * 0.34} color={iconColor} strokeWidth={2.2} />
      </View>
    </View>
  );
}
