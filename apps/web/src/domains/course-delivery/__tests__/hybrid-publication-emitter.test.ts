import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { buildHybridPublicationPackage } from "../../publication/lib/hybrid-publication-payload";
import { HYBRID_ASSET_MAX_BYTES, HYBRID_VIDEO_MAX_BYTES } from "../../publication/contracts/hybrid-publication-preparation";
import { HybridPublicationHttpError, negotiateHybridPublication, queryHybridPublicationStatus, transferHybridPublication } from "../../publication/lib/hybrid-publication-transport.server";
import { deliveryHash } from "../lib/delivery-hash";
import { documentFixture } from "./delivery-documents.fixture";

const key = "clave-sintética";
const id = (value: number) => `10000000-0000-4000-8000-${String(value).padStart(12, "0")}`;

function input() {
  const { workspace, context, session } = documentFixture();
  workspace.document.config.mode = "HYBRID";
  context.modules = [{ id: "modulo-autoria", title: "Taller", lessons: [
    { id: "lesson", title: "Solo Hub" }, { id: "estudio", title: "Estudio" },
  ] }];
  workspace.document.syllabusHash = deliveryHash(context.modules);
  workspace.document.hybridRoute = [
    { kind: "ASYNCHRONOUS", id: id(2), title: "Estudio", minutes: 15, lessonIds: ["estudio"] },
    { kind: "SYNCHRONOUS", sessionId: session.id },
  ];
  return {
    workspace, context, organizationSlug: "empresa-prueba", instructorId: id(3),
    publicationId: id(4), publicationRevision: 7,
    publication: {
      artifact: { id: workspace.artifact_id, title: "Taller", description: "Descripción" },
      lessons: [{ id: "estudio-G4", title: "Estudio", module_title: "Taller", components: [],
        auto_video_url: "https://youtu.be/AbCdEfGhIj0", auto_duration: 870 }],
      materialsPackage: null,
      request: { id: id(5), slug: "taller", category: "desarrollo", level: "beginner", price: 0,
        instructor_email: "instructor@example.test", selected_lessons: ["estudio-G4"], lesson_videos: {}, status: "READY" },
    },
    resolveFile: async () => { throw new Error("Archivo sin custodia"); },
  };
}

test("arma el paquete desde currículo, tramo de Academy y preparación aprobada", async () => {
  const source = input();
  const payload = await buildHybridPublicationPackage(source);
  assert.equal(payload.source.revision, 7);
  assert.deepEqual(payload.delivery.curriculum[0].lessons.map(item => item.lesson_id), ["lesson", "estudio"]);
  assert.deepEqual(payload.lessons.map(item => item.lesson_id), ["estudio"]);
  assert.deepEqual(payload.lessons[0].video, { provider: "youtube", video_id: "AbCdEfGhIj0" });
  assert.equal(payload.session_preparations[0].template.preparation.documents?.length, 14);
  assert.equal(payload.session_preparations[0].revision, source.workspace.document.materialsApproval?.revision);
  assert.deepEqual(await buildHybridPublicationPackage(source), payload);
});

test("bloquea omisiones del recorrido, IDs posicionales y videos sin referencia aprobada", async () => {
  const omitted = input();
  omitted.publication.request.selected_lessons = [];
  await assert.rejects(buildHybridPublicationPackage(omitted), /selección/);
  const anonymous = input();
  anonymous.context.modules[0].id = "";
  await assert.rejects(buildHybridPublicationPackage(anonymous), /id/);
  const missing = input();
  missing.publication.lessons[0].auto_video_url = "";
  await assert.rejects(buildHybridPublicationPackage(missing), /video aprobado/);
  missing.publication.lessons[0].auto_video_url = "https://untrusted.example.test/video.mp4";
  await assert.rejects(buildHybridPublicationPackage(missing), /sin custodia/);
});

test("admite el video principal grande y conserva el límite de adjuntos", async () => {
  const source = input();
  const path = "https://storage.example.test/final.mp4";
  source.publication.lessons[0].auto_video_url = path;
  const asset = { id: id(8), mime: "video/mp4" as const, bytes: HYBRID_VIDEO_MAX_BYTES, sha256: "a".repeat(64) };
  const request = { ...source, resolveFile: async () => asset };
  const payload = await buildHybridPublicationPackage(request);
  assert.deepEqual(payload.assets, [asset]);
  assert.deepEqual(payload.lessons[0].video, { provider: "file", asset_id: asset.id });
  await assert.rejects(buildHybridPublicationPackage({
    ...request, resolveFile: async () => ({ ...asset, bytes: HYBRID_VIDEO_MAX_BYTES + 1 }),
  }));
  await assert.rejects(buildHybridPublicationPackage({
    ...request,
    resolveFile: async ({ purpose }) => purpose === "video" ? asset :
      { ...asset, id: id(9), mime: "application/pdf", bytes: HYBRID_ASSET_MAX_BYTES + 1 },
    publication: {
      ...request.publication,
      materialsPackage: { naming_convention_version: "1", files: [
        { path: "lectura.pdf", hash: asset.sha256, component: "READING" as const, lesson_id: "estudio-G4" },
      ] },
    },
  }));
});

test("encadena adjuntos con la huella aprobada sin incluir rutas privadas", async () => {
  const source = input();
  const asset = { id: id(8), mime: "application/pdf" as const, bytes: 512, sha256: "a".repeat(64) };
  const path = "materiales/reservado.pdf";
  const request = {
    ...source,
    publication: {
      ...source.publication,
      materialsPackage: { naming_convention_version: "1", files: [
        { path, hash: asset.sha256, component: "READING" as const, lesson_id: "estudio-G4" },
      ] },
    },
    resolveFile: async () => asset,
  };
  const packageV2 = await buildHybridPublicationPackage(request);
  assert.deepEqual(packageV2.assets, [asset]);
  assert.equal(packageV2.lessons[0].attachments[0].asset_id, asset.id);
  assert.ok(!JSON.stringify(packageV2).includes(path));
  await assert.rejects(buildHybridPublicationPackage({
    ...request, resolveFile: async () => ({ ...asset, sha256: "b".repeat(64) }),
  }), /huella/);
});

test("solicita capacidad firmada y rechaza versiones o destinos inválidos", async () => {
  const args = { actor_id: id(1), organization_id: id(2), organization_slug: "empresa-prueba", instructor_email: "Docente@example.test" };
  const check: typeof fetch = async (url, init) => {
    assert.equal(String(url), "https://academy.example.test/api/internal/jobs/hybrid-publication");
    assert.equal(init?.redirect, "error");
    const body = String(init?.body);
    assert.equal(JSON.parse(body).instructor_email, "docente@example.test");
    const headers = new Headers(init?.headers);
    const digest = createHmac("sha256", key).update(`hybrid-publication:v2:${headers.get("X-Soflia-Timestamp")}:${body}`).digest("hex");
    assert.equal(headers.get("X-Soflia-Signature"), `v2=${digest}`);
    return Response.json({ version: "2.0", instructor_id: id(3) });
  };
  const options = { base: "https://academy.example.test", key, fetch: check };
  assert.equal((await negotiateHybridPublication(args, options)).instructor_id, id(3));
  await assert.rejects(negotiateHybridPublication(args, { ...options, base: "http://academy.example.test" }), /HTTPS/);
  await assert.rejects(negotiateHybridPublication(args, { ...options, fetch: async () => Response.json({ version: "1.0", instructor_id: id(3) }) }));
  await assert.rejects(negotiateHybridPublication(args, { ...options, fetch: async () => new Response(null, { status: 503 }) }), /no confirmó/);
});

test("recupera la carga perdida verificando custodia y recibe con la misma identidad", async () => {
  const source = input();
  const asset = { id: id(8), mime: "application/pdf" as const, bytes: 2, sha256: "a".repeat(64) };
  const publication = await buildHybridPublicationPackage({
    ...source,
    publication: { ...source.publication, materialsPackage: { naming_convention_version: "1", files: [
      { path: "almacen/archivo.pdf", hash: asset.sha256, component: "READING", lesson_id: "estudio-G4" },
    ] }},
    resolveFile: async () => asset,
  });
  let leases = 0;
  const actions: string[] = [];
  const { organization_id, artifact_id, publication_id, revision } = publication.source;
  const destination = `https://storage.example.test/storage/v1/object/upload/sign/hybrid-publication-assets/incoming/${organization_id}/${artifact_id}/${publication_id}/${asset.id}/${asset.sha256}?token=sintetico`;
  const options = {
    base: "https://academy.example.test", key, storageBase: "https://storage.example.test",
    fetch: (async (url, request) => {
      if (request?.method === "PUT") {
        actions.push("PUT");
        assert.equal(String(url), destination);
        assert.equal(new Headers(request.headers).get("x-upsert"), "false");
        assert.equal(new Headers(request.headers).has("X-Soflia-Signature"), false);
        throw new Error("Respuesta perdida");
      }
      const body = JSON.parse(String(request?.body));
      actions.push(body.type);
      if (body.type === "reserve_asset") return Response.json({ status: "RESERVED", asset_id: asset.id, upload_url: destination });
      if (body.type === "confirm_asset") return Response.json({ status: "VERIFIED", asset_id: asset.id });
      assert.deepEqual(body.publication, publication);
      return Response.json({ status: "RECEIVED", publication_id, revision });
    }) as typeof fetch,
  };
  const job = { publication, actorId: id(3), readAsset: async () => new Uint8Array([1, 2]),
    renewLease: async () => { leases++; } };
  assert.equal((await transferHybridPublication(job, options)).status, "RECEIVED");
  assert.deepEqual(actions, ["reserve_asset", "PUT", "confirm_asset", "receive"]);
  assert.equal(leases, 3);
  await assert.rejects(transferHybridPublication(job, {
    ...options, fetch: async () => Response.json({ status: "RESERVED", asset_id: asset.id, upload_url: destination.replace("storage.example.test", "other.example.test") }),
  }), /URL de carga/);
});

test("reconcilia una decisión exacta y distingue ausencia confirmada de un endpoint faltante", async () => {
  const { source } = await buildHybridPublicationPackage(input());
  const options = { base: "https://academy.example.test", key };
  const response = { status: "APPROVED", publication_id: source.publication_id, revision: source.revision };
  assert.deepEqual(await queryHybridPublicationStatus(source, id(3), {
    ...options, fetch: async () => Response.json(response),
  }), response);
  await assert.rejects(queryHybridPublicationStatus(source, id(3), {
    ...options, fetch: async () => Response.json({ ...response, revision: 2 }),
  }), /otra publicación/);
  await assert.rejects(queryHybridPublicationStatus(source, id(3), {
    ...options, fetch: async () => Response.json({ error: "HYBRID_PUBLICATION_NOT_FOUND" }, { status: 404 }),
  }), (error: unknown) => error instanceof HybridPublicationHttpError && error.publicationMissing);
  await assert.rejects(queryHybridPublicationStatus(source, id(3), {
    ...options, fetch: async () => new Response("No disponible", { status: 404 }),
  }), (error: unknown) => error instanceof HybridPublicationHttpError && !error.publicationMissing);
});
