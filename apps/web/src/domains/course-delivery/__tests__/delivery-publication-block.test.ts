import assert from "node:assert/strict";
import { test } from "node:test";
import { deliveryPublicationBlock, publicationModeBlock } from "../lib/delivery-publication-block";

test("el flujo de publicación v1 queda disponible solo para modalidad asíncrona confirmada", () => {
  assert.equal(deliveryPublicationBlock("NEXUS"), null);
  assert.match(deliveryPublicationBlock("HYBRID") ?? "", /aprobación v2.*emisor compatible/);
  assert.match(deliveryPublicationBlock("SYNCHRONOUS") ?? "", /sesión programada/);
  assert.match(deliveryPublicationBlock(undefined) ?? "", /Confirma la modalidad/);
});

test("el envío explícito debe coincidir con la modalidad guardada y con la capacidad híbrida", () => {
  assert.equal(publicationModeBlock("NEXUS", "NEXUS", false), null);
  assert.equal(publicationModeBlock("HYBRID", "HYBRID", true), null);
  assert.match(publicationModeBlock("HYBRID", "HYBRID", false) ?? "", /emisor compatible/);
  assert.match(publicationModeBlock("HYBRID", "NEXUS", true) ?? "", /no coincide/);
  assert.match(publicationModeBlock("NEXUS", "HYBRID", true) ?? "", /no coincide/);
  assert.match(publicationModeBlock("SYNCHRONOUS", "HYBRID", true) ?? "", /sesión programada/);
});
