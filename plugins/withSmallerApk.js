// APK menor para baixar direto no celular:
// - só processadores de celular (x86 e x86_64 servem para emulador de computador)
// - bibliotecas nativas compactadas dentro do APK (o Android extrai na instalação)
const { withGradleProperties } = require("expo/config-plugins");

const PROPS = {
  reactNativeArchitectures: "armeabi-v7a,arm64-v8a",
  "expo.useLegacyPackaging": "true",
};

module.exports = (config) =>
  withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((p) => !(p.type === "property" && p.key in PROPS));
    for (const [key, value] of Object.entries(PROPS)) c.modResults.push({ type: "property", key, value });
    return c;
  });
