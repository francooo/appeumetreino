import React from "react";
import Svg, { Circle, Ellipse, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import Colors from "@/constants/colors";

// Vista de cima: onde apoiar o celular em relação à pessoa
export default function CameraGuide({ view, width }: { view: "lado" | "costas"; width: number }) {
  return (
    <Svg width={width} height={width * 0.4} viewBox="0 0 300 120" accessibilityLabel={view === "lado" ? "Celular ao lado do corpo, a cerca de 2 a 3 metros" : "Celular atrás do corpo, a cerca de 2 a 3 metros"}>
      <Path d="M58 60 L232 22 L232 98 Z" fill={Colors.limeSoft} />
      <Rect x={40} y={44} width={12} height={32} rx={3} fill={Colors.heroDark} />
      <SvgText x={46} y={98} fontSize={12} fill={Colors.textSecondary} textAnchor="middle">Celular</SvgText>
      <Line x1={62} x2={196} y1={60} y2={60} stroke={Colors.textMuted} strokeWidth={1.5} strokeDasharray="5 5" />
      <SvgText x={124} y={52} fontSize={13} fill={Colors.text} textAnchor="middle">2 a 3 metros</SvgText>
      {view === "lado" ? (
        <>
          <Ellipse cx={222} cy={60} rx={24} ry={11} fill={Colors.secondary} />
          <Circle cx={222} cy={60} r={10} fill={Colors.heroDark} />
          <Path d="M216 40 L222 30 L228 40 Z" fill={Colors.heroDark} />
        </>
      ) : (
        <>
          <Ellipse cx={222} cy={60} rx={11} ry={24} fill={Colors.secondary} />
          <Circle cx={222} cy={60} r={10} fill={Colors.heroDark} />
          <Path d="M242 54 L252 60 L242 66 Z" fill={Colors.heroDark} />
        </>
      )}
      <SvgText x={222} y={114} fontSize={12} fill={Colors.textSecondary} textAnchor="middle">Você (a seta é a frente)</SvgText>
    </Svg>
  );
}
