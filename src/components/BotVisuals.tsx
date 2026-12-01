// A bot's picture file and the short age shown beside names; the pictures are TermWeave's own beasts of myth, cute baby creatures of myth, little robots, animal explorers and friendly monsters (src/assets/bot-beasts).

import haetae from "../assets/bot-beasts/haetae.webp";
import dragon from "../assets/bot-beasts/dragon.webp";
import phoenix from "../assets/bot-beasts/phoenix.webp";
import kumiho from "../assets/bot-beasts/kumiho.webp";
import bulgasari from "../assets/bot-beasts/bulgasari.webp";
import qilin from "../assets/bot-beasts/qilin.webp";
import kraken from "../assets/bot-beasts/kraken.webp";
import griffin from "../assets/bot-beasts/griffin.webp";
import hydra from "../assets/bot-beasts/hydra.webp";
import cerberus from "../assets/bot-beasts/cerberus.webp";
import minotaur from "../assets/bot-beasts/minotaur.webp";
import chimera from "../assets/bot-beasts/chimera.webp";
import pegasus from "../assets/bot-beasts/pegasus.webp";
import basilisk from "../assets/bot-beasts/basilisk.webp";
import sphinx from "../assets/bot-beasts/sphinx.webp";
import fenrir from "../assets/bot-beasts/fenrir.webp";
import jormungandr from "../assets/bot-beasts/jormungandr.webp";
import thunderbird from "../assets/bot-beasts/thunderbird.webp";
import manticore from "../assets/bot-beasts/manticore.webp";
import cyclops from "../assets/bot-beasts/cyclops.webp";
import dokkaebi from "../assets/bot-beasts/dokkaebi.webp";
import unicorn from "../assets/bot-beasts/unicorn.webp";
import yeti from "../assets/bot-beasts/yeti.webp";
import merling from "../assets/bot-beasts/merling.webp";
import tanuki from "../assets/bot-beasts/tanuki.webp";
import kappa from "../assets/bot-beasts/kappa.webp";
import jackalope from "../assets/bot-beasts/jackalope.webp";
import selkie from "../assets/bot-beasts/selkie.webp";
import cockatrice from "../assets/bot-beasts/cockatrice.webp";
import baku from "../assets/bot-beasts/baku.webp";
import rivet from "../assets/bot-beasts/rivet.webp";
import gear from "../assets/bot-beasts/gear.webp";
import dynamo from "../assets/bot-beasts/dynamo.webp";
import piston from "../assets/bot-beasts/piston.webp";
import gauge from "../assets/bot-beasts/gauge.webp";
import bulb from "../assets/bot-beasts/bulb.webp";
import screen from "../assets/bot-beasts/screen.webp";
import magnet from "../assets/bot-beasts/magnet.webp";
import astrocat from "../assets/bot-beasts/astrocat.webp";
import diverotter from "../assets/bot-beasts/diverotter.webp";
import pilotowl from "../assets/bot-beasts/pilotowl.webp";
import climbergoat from "../assets/bot-beasts/climbergoat.webp";
import captainwalrus from "../assets/bot-beasts/captainwalrus.webp";
import rangerhippo from "../assets/bot-beasts/rangerhippo.webp";
import arcticpenguin from "../assets/bot-beasts/arcticpenguin.webp";
import cavemole from "../assets/bot-beasts/cavemole.webp";
import slime from "../assets/bot-beasts/slime.webp";
import fuzzy from "../assets/bot-beasts/fuzzy.webp";
import bigmouth from "../assets/bot-beasts/bigmouth.webp";
import trieye from "../assets/bot-beasts/trieye.webp";
import potato from "../assets/bot-beasts/potato.webp";
import moss from "../assets/bot-beasts/moss.webp";
import cloud from "../assets/bot-beasts/cloud.webp";
import rock from "../assets/bot-beasts/rock.webp";
import type { BotMascotId } from "../../shared/bots/avatar.ts";

const MASCOT_URLS: Record<BotMascotId, string> = {
  haetae, dragon, phoenix, kumiho, bulgasari, qilin, kraken, griffin, hydra, cerberus, minotaur, chimera, pegasus, basilisk, sphinx, fenrir, jormungandr, thunderbird, manticore, cyclops,
  dokkaebi, unicorn, yeti, merling, tanuki, kappa, jackalope, selkie, cockatrice, baku,
  rivet, gear, dynamo, piston, gauge, bulb, screen, magnet,
  astrocat, diverotter, pilotowl, climbergoat, captainwalrus, rangerhippo, arcticpenguin, cavemole,
  slime, fuzzy, bigmouth, trieye, potato, moss, cloud, rock,
};

export function mascotSrc(id: BotMascotId): string {
  return MASCOT_URLS[id];
}

/** A short age beside a name: now, 3m, 2h, 5d. */
export function botAge(iso: string | null | undefined, now = Date.now()): string | null {
  const at = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(at)) return null;
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / (60 * 24))}d`;
}
