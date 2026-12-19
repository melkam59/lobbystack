import type { AgentVoice } from "@callcenter/shared";

/**
 * The Gemini prebuilt voice that stands in for each voice a business can
 * pick. Each is of the same gender as the original, since the instructions
 * tell the agent which grammar to use for itself.
 */
export const GEMINI_VOICES: Record<AgentVoice, string> = {
  alloy: "Schedar",
  ash: "Iapetus",
  ballad: "Puck",
  beacon: "Charon",
  bossa: "Aoede",
  brise: "Callirrhoe",
  calandria: "Despina",
  cedar: "Achird",
  cinder: "Algenib",
  compas: "Orus",
  coral: "Laomedeia",
  delta: "Sulafat",
  destello: "Fenrir",
  echo: "Enceladus",
  flitz: "Sadachbia",
  gleam: "Vindemiatrix",
  halo: "Erinome",
  hornero: "Alnilam",
  juni: "Leda",
  luciernaga: "Autonoe",
  marin: "Kore",
  meridian: "Rasalgethi",
  nuri: "Achernar",
  pearl: "Pulcherrima",
  quartz: "Gacrux",
  ripple: "Umbriel",
  sage: "Zephyr",
  shimmer: "Sulafat",
  sillage: "Algieba",
  stone: "Sadaltager",
  tempo: "Zubenelgenubi",
  verse: "Umbriel",
  vesper: "Charon",
  willow: "Aoede",
};
