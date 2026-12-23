import assert from "node:assert/strict";
import { test } from "node:test";
import * as zod from "zod";
import { load } from "../../../app/login/__tests__/source-test-loader";
import * as apiContract from "../../../lib/server/api-contract";
import { authorizationUnavailableResponse } from "../../../lib/server/authorization-unavailable-response";

const ARTIFACT = "10000000-0000-4000-8000-000000000001";
const SESSION = "20000000-0000-4000-8000-000000000002";
class SessionDeckError extends Error { constructor(message: string, public status = 409) { super(message); } }
class DeliveryAccessError extends Error { constructor(message: string, public status = 403) { super(message); } }

function deckRoute(produced: unknown[] = []) {
  return load<{ GET: (request: Request, context: object) => Promise<Response>; POST: (request: Request, context: object) => Promise<Response> }>("src/app/api/artifacts/[artifactId]/delivery/sessions/[sessionId]/deck/route.ts", {
    "zod": zod,
    "@/domains/course-delivery/services/delivery-access": { DeliveryAccessError },
    "@/domains/course-delivery/services/delivery-deck.server": {
      SessionDeckError, sessionDeckAccess: async () => ({}), previousSessionDeckOptions: async () => null,
      produceSessionDeck: async (_access: unknown, revision: number, options: unknown) => { produced.push({ revision, options }); return { id: "deck" }; },
      readSessionDeck: async () => ({ result: { id: "deck", status: "READY" }, html: "<!doctype html><script>window.parent</script>" }),
    },
    "@/lib/server/authorization-unavailable-response": { authorizationUnavailableResponse },
    "@/lib/server/operational-logger": { resolveCorrelationId: () => "30000000-0000-4000-8000-000000000003", createOperationalLogger: () => ({ warn() {}, error() {}, info() {} }) },
    "@/lib/server/api-contract": apiContract,
    "@/lib/server/env": { getSupabaseUrl: () => "https://proyecto.supabase.test" },
  });
}
const context = { params: Promise.resolve({ artifactId: ARTIFACT, sessionId: SESSION }) };

test("la presentación se sirve en un origen opaco también fuera del iframe", async () => {
  for (const query of ["preview=1", "download=1"]) {
    const response = await deckRoute().GET(new Request(`https://engine.test/api/artifacts/${ARTIFACT}/delivery/sessions/${SESSION}/deck?${query}`), context);
    assert.equal(response.status, 200);
    const policy = response.headers.get("Content-Security-Policy") || "";
    const directives = policy.split(";").map(directive => directive.trim());
    assert.ok(directives.includes("sandbox allow-scripts"), policy);
    // Sin allow-same-origin el script no comparte cookies, almacenamiento ni API con la aplicación.
    assert.doesNotMatch(policy, /allow-same-origin|allow-top-navigation|allow-forms|allow-popups/);
    assert.ok(directives.includes("default-src 'none'"));
    assert.ok(directives.includes("frame-ancestors 'self'"));
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  }
});

test("la CSP admite imágenes solo del storage del proyecto, fuentes incrustadas, y el POST acepta plantilla e imágenes", async () => {
  const response = await deckRoute().GET(new Request(`https://engine.test/api/artifacts/${ARTIFACT}/delivery/sessions/${SESSION}/deck?preview=1`), context);
  const directives = (response.headers.get("Content-Security-Policy") || "").split(";").map(directive => directive.trim());
  assert.ok(directives.includes("img-src data: https://proyecto.supabase.test"), directives.join(" | "));
  // Las plantillas importadas incrustan sus fuentes como data:; ningún origen externo.
  assert.ok(directives.includes("font-src data:"), directives.join(" | "));
  assert.ok(!directives.some(directive => directive.startsWith("style-src") && directive.includes("https:")));

  const produced: unknown[] = [];
  const post = (body: unknown) => deckRoute(produced).POST(new Request(`https://engine.test/api/artifacts/${ARTIFACT}/delivery/sessions/${SESSION}/deck`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), context);
  const template = "40000000-0000-4000-8000-000000000004";
  assert.equal((await post({ revision: 3, slideTemplateRunId: template, generateVisuals: false })).status, 200);
  assert.equal(JSON.stringify(produced[0]), JSON.stringify({ revision: 3, options: { slideTemplateRunId: template, generateVisuals: false } }));
  assert.equal((await post({ revision: 3, slideTemplateRunId: "no-uuid" })).status, 400);
  assert.equal((await post({ revision: 3, html: "<p>contenido</p>" })).status, 400);
  assert.equal(produced.length, 1);
});
