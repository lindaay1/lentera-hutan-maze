// Boot: gather the page elements, read seed / shot / selftest parameters,
// and start the lantern maze. Normal play is a fresh random maze each visit.

import { LenteraGame } from "./game.js";

function element(id) {
  return document.getElementById(id);
}

const elements = {
  stage: element("stage"),
  view: element("view"),
  minimap: element("minimap"),
  hudLevel: element("hud-level"),
  hudScore: element("hud-score"),
  hudTime: element("hud-time"),
  hudCoins: element("hud-coins"),
  hudKey: element("hud-key"),
  oilFill: element("oil-fill"),
  objective: element("objective"),
  toast: element("toast"),
  overlay: element("overlay"),
  panelMenu: element("panel-menu"),
  panelEnd: element("panel-end"),
  panelPause: element("panel-pause"),
  endKicker: element("end-kicker"),
  endTitle: element("end-title"),
  endText: element("end-text"),
  endStats: element("end-stats"),
  btnStart: element("btn-start"),
  btnNext: element("btn-next"),
  btnRetry: element("btn-retry"),
  btnResume: element("btn-resume"),
  btnRestartPause: element("btn-restart-pause"),
  btnRestart: element("btn-restart"),
  btnPause: element("btn-pause"),
  btnSound: element("btn-sound"),
  panelGoal: element("panel-goal"),
  stickBase: element("stick-base"),
  stickKnob: element("stick-knob"),
  runButton: element("btn-run"),
  turnButton: element("btn-turn"),
};

const params = new URLSearchParams(window.location.search);
const seedParam = params.get("seed");
const shotParam = params.get("shot");
const options = {
  seed: seedParam !== null ? Number(seedParam) : (shotParam ? 20261212 : undefined),
  shot: shotParam ? Number(shotParam) : null,
  autostart: params.has("autostart"),
};

const game = new LenteraGame(elements, options);
game.start();

// A small handle for automated playtests; harmless in normal play.
window.__lentera = game;

if (params.has("selftest")) {
  import("./selftest.js").then(({ runSelfTest }) => runSelfTest(game, element("selftest")));
}
