import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hybridThumbnailPath } from "../../publication/contracts/hybrid-publication-package";
import { buildHybridPublicationPackage } from "../../publication/lib/hybrid-publication-payload";
import { createHybridPublicationFileResolver, openHybridPublicationAsset } from "../../publication/lib/hybrid-publication-asset.server";
import { HYBRID_ASSET_MAX_BYTES, HYBRID_VIDEO_MAX_BYTES } from "../../publication/contracts/hybrid-publication-preparation";
import { HybridPublicationHttpError, negotiateHybridPublication, queryHybridPublicationStatus, transferHybridPublication } from "../../publication/lib/hybrid-publication-transport.server";
import type { PublicationComponent } from "../../publication/types/publication.types";
import { deliveryHash } from "../lib/delivery-hash";
import { hybridDocumentFixture } from "./delivery-documents.fixture";

const key = "clave-sintética";
const id = (value: number) => `10000000-0000-4000-8000-${String(value).padStart(12, "0")}`;

test("la negociación distingue el vínculo o revisor de un instructor no habilitado", async () => {
  const request = {
    actor_id: id(1), organization_id: id(2), organization_slug: "empresa-prueba",
    instructor_email: "instructor@example.test",
  };
  const negotiateWith = (status: number, error: string) => negotiateHybridPublication(request, {
    base: "https://academy.example.test", key,
    fetch: async () => Response.json({ error }, { status }),
  });

  await assert.rejects(
    negotiateWith(403, "HYBRID_PUBLICATION_FORBIDDEN"),
    /vínculo entre organizaciones.*membresía activa de administrador o propietario/,
  );
  await assert.rejects(
    negotiateWith(409, "HYBRID_PUBLICATION_INSTRUCTOR_FORBIDDEN"),
    /instructor seleccionado no está habilitado/,
  );
});

function input() {
  const { workspace, context, session } = hybridDocumentFixture();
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

test("envía la portada opcional y rechaza URL externas o de otro artefacto", async () => {
  const source = input();
  const legacy = await buildHybridPublicationPackage(source);
  assert.equal(legacy.course.thumbnail_url, undefined);
  const { organization_id: orgId, artifact_id: artifactId } = legacy.source;
  const host = "https://example.supabase.co";
  const path = "organizations/" + orgId + "/artifacts/" + artifactId + "/" + id(123) + ".png";
  const thumbnailUrl = host + "/storage/v1/object/public/thumbnails/" + path;
  const withCover = (url: string) => ({ ...source, publication: {
    ...source.publication, request: { ...source.publication.request, thumbnail_url: url },
  } });
  assert.equal(hybridThumbnailPath(thumbnailUrl, orgId, artifactId), path);
  assert.equal((await buildHybridPublicationPackage(withCover(thumbnailUrl))).course.thumbnail_url, thumbnailUrl);
  for (const url of [thumbnailUrl.replace(artifactId, id(442)), thumbnailUrl.replace(host, "https://other.example"),
    thumbnailUrl + "?token=x", thumbnailUrl + "\n"]) {
    await assert.rejects(buildHybridPublicationPackage(withCover(url)), /La portada no pertenece al taller/);
  }
});

test("negocia portadas antes de aceptar la capacidad del receptor", async () => {
  const request = { actor_id: id(1), organization_id: id(2), organization_slug: "empresa-prueba",
    instructor_email: "instructor@example.test", course_thumbnail: true as const };
  const response = { version: "2.0", instructor_id: id(3) };
  const options = { base: "https://academy.example.test", key };
  await assert.rejects(negotiateHybridPublication(request, {
    ...options, fetch: async () => Response.json(response),
  }), /no puede recibir la portada/);
  assert.equal((await negotiateHybridPublication(request, {
    ...options, fetch: async () => Response.json({ ...response, course_thumbnail: true }),
  })).course_thumbnail, true);
});

test("arma el paquete desde currículo, tramo de Academy y preparación aprobada", async () => {
  const source = input();
  const payload = await buildHybridPublicationPackage(source);
  assert.equal(payload.source.revision, 7);
  assert.deepEqual(payload.delivery.curriculum[0].lessons.map(item => item.lesson_id), ["lesson", "estudio"]);
  assert.deepEqual(payload.lessons.map(item => item.lesson_id), ["estudio"]);
  assert.deepEqual(payload.lessons[0].video, { provider: "youtube", video_id: "AbCdEfGhIj0" });
  assert.equal(payload.session_preparations[0].template.preparation.documents?.length, 14);
  assert.equal(payload.session_preparations[0].template.quizzes.length, 1);
  assert.equal(payload.session_preparations[0].template.quizzes[0].correct, 0);
  assert.equal(payload.session_preparations[0].template.quizzes[0].question, source.workspace.document.materials[source.workspace.document.agenda[0].id].quizzes![0].question);
  assert.doesNotMatch(JSON.stringify(payload.session_preparations[0].template.quizzes), /RESERVADA|sourceRefs|blockId/);
  assert.equal(payload.session_preparations[0].revision, source.workspace.document.materialsApproval?.revision);
  assert.deepEqual(await buildHybridPublicationPackage(source), payload);
});

test("convierte referencias de YouTube y Vimeo al ID admitido sin consultar Storage", async () => {
  const cases = [
    ["youtube", "https://www.youtube.com/watch?v=AbCdEfGhIj0", "youtube", "AbCdEfGhIj0"],
    ["direct", "https://www.youtube.com/shorts/AbCdEfGhIj0", "youtube", "AbCdEfGhIj0"],
    ["direct", "https://youtu.be/AbCdEfGhIj0?si=sintetico", "youtube", "AbCdEfGhIj0"],
    ["vimeo", "https://player.vimeo.com/video/123456789", "vimeo", "123456789"],
    ["direct", "https://vimeo.com/123456789", "vimeo", "123456789"],
    ["vimeo", "https://vimeo.com/channels/taller-qa/123456789", "vimeo", "123456789"],
    ["vimeo", "123456789", "vimeo", "123456789"],
  ] as const;
  for (const [provider, reference, expectedProvider, expectedId] of cases) {
    const source = input();
    const lesson = source.publication.lessons[0];
    const payload = await buildHybridPublicationPackage({
      ...source,
      publication: { ...source.publication, request: { ...source.publication.request, lesson_videos: {
        [lesson.id]: { lesson_id: lesson.id, lesson_title: lesson.title, module_title: lesson.module_title,
          video_provider: provider, video_id: reference, duration: 90 },
      } } },
    });
    assert.deepEqual(payload.lessons[0].video, { provider: expectedProvider, video_id: expectedId });
    assert.deepEqual(payload.assets, []);
  }
});

test("rechaza enlaces con dominio ajeno, proveedor distinto y Vimeo con hash de privacidad", async () => {
  const invalid = [
    ["youtube", "https://youtube.com.example.test/watch?v=AbCdEfGhIj0", "YouTube"],
    ["youtube", "https://vimeo.com/123456789", "YouTube"],
    ["vimeo", "https://player.vimeo.com/video/123456789?h=privado", "Vimeo"],
  ] as const;
  for (const [provider, reference, label] of invalid) {
    const source = input();
    const lesson = source.publication.lessons[0];
    await assert.rejects(buildHybridPublicationPackage({
      ...source,
      publication: { ...source.publication, request: { ...source.publication.request, lesson_videos: {
        [lesson.id]: { lesson_id: lesson.id, lesson_title: lesson.title, module_title: lesson.module_title,
          video_provider: provider, video_id: reference, duration: 90 },
      } } },
    }), new RegExp(`«Estudio».*${label}`));
  }
});

function inputWithQuiz(content: PublicationComponent["content"]) {
  const source = input();
  return { ...source, publication: { ...source.publication, lessons: source.publication.lessons.map(lesson => ({
    ...lesson, components: [{ type: "QUIZ" as const, content }],
  })) } };
}

test("publica evaluaciones de Architect desde items y conserva las de formato questions", async () => {
  const questions = [
    { id: "eleccion-estable", question: "¿Qué tarea debes priorizar?", type: "MULTIPLE_CHOICE",
      options: ["A) La urgente e importante", "B) La de menor impacto"], correct_answer: 0, explanation: "Revisa el impacto." },
    { id: "falso-estable", question: "¿Toda tarea urgente es importante?", type: "TRUE_FALSE",
      correct_answer: false, explanation: "Son criterios distintos." },
  ];
  const stored = { title: "Evaluación", passing_score: 0 };
  const fromItems = await buildHybridPublicationPackage(inputWithQuiz({ ...stored, items: questions }));
  const fromQuestions = await buildHybridPublicationPackage(inputWithQuiz({ ...stored, questions }));
  assert.deepEqual(fromItems, fromQuestions);
  const [quiz] = fromItems.lessons[0].activities;
  assert.ok(quiz.type === "quiz");
  assert.equal(quiz.passing_score, 0);
  assert.deepEqual(quiz.questions.map(question => [question.id, question.correct_answer]), [
    ["eleccion-estable", "La urgente e importante"], ["falso-estable", "Falso"],
  ]);
  assert.deepEqual(quiz.questions[1].options, ["Verdadero", "Falso"]);
});

test("el envío identifica la lección si la evaluación carece de IDs o usa un tipo no admitido", async () => {
  await assert.rejects(buildHybridPublicationPackage(inputWithQuiz({ title: "Evaluación", items: [{ question: "¿Qué priorizas?" }] })), /«Estudio».*identificadores/);
  await assert.rejects(buildHybridPublicationPackage(inputWithQuiz({ title: "Evaluación", items: [
    { id: "texto", question: "Completa la frase", type: "FILL_BLANK", correct_answer: "tiempo" },
  ] })), /«Estudio».*fill_blank/);
});

test("el primer envío de un temario histórico conserva los IDs del recorrido y las lecciones exclusivas de Hub", async () => {
  const source = input();
  const modules = Array.from({ length: 5 }, (_, module) => ({
    title: `Módulo ${module + 1}`,
    lessons: Array.from({ length: 4 }, (_, lesson) => ({ title: `Lección ${module + 1}.${lesson + 1}` })),
  }));
  const curriculumLessons = modules.flatMap((module, mi) => module.lessons.map((lesson, li) => ({
    id: `lesson-${mi + 1}-${li + 1}`, title: lesson.title, module_title: module.title,
  })));
  const [hubLesson, ...academyLessons] = curriculumLessons;
  const document = source.workspace.document;
  document.syllabusHash = deliveryHash(modules);
  document.agenda[0].coverage[0].lessonId = hubLesson.id;
  source.context.sources[0].lessonId = hubLesson.id;
  const segment = document.hybridRoute?.[0];
  assert.ok(segment?.kind === "ASYNCHRONOUS");
  segment.lessonIds = academyLessons.map(lesson => lesson.id);
  const request = {
    ...source,
    publicationRevision: 1,
    context: { ...source.context, modules },
    publication: {
      ...source.publication,
      lessons: academyLessons.map(lesson => ({
        ...lesson, id: `${lesson.id}-G4`, components: [], auto_video_url: "https://youtu.be/AbCdEfGhIj0", auto_duration: 243,
      })),
      request: { ...source.publication.request, selected_lessons: academyLessons.map(lesson => `${lesson.id}-G4`) },
    },
  };

  const payload = await buildHybridPublicationPackage(request);
  assert.deepEqual(payload.delivery.curriculum.map(module => module.module_id), ["mod-0", "mod-1", "mod-2", "mod-3", "mod-4"]);
  assert.deepEqual(payload.delivery.curriculum.flatMap(module => module.lessons.map(lesson => lesson.lesson_id)), curriculumLessons.map(lesson => lesson.id));
  assert.deepEqual(payload.lessons.map(lesson => lesson.lesson_id), academyLessons.map(lesson => lesson.id));
  assert.equal(payload.delivery.sessions[0].coverage[0].lesson_id, hubLesson.id);
  await assert.rejects(buildHybridPublicationPackage({ ...request, publicationRevision: 2 }), /identificadores guardados/);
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
  await assert.rejects(buildHybridPublicationPackage(missing), /Video de «Estudio».*sin custodia/);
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

function sharedVideoDb(row: Record<string, unknown>, content: Uint8Array) {
  return {
    from(table: string) {
      assert.equal(table, "production_assets");
      let eligible = true;
      const query = {
        select: () => query,
        eq: (field: string, value: unknown) => { eligible &&= row[field] === value; return query; },
        in: (field: string, values: unknown[]) => { eligible &&= values.includes(row[field]); return query; },
        not: (field: string) => { eligible &&= row[field] != null; return query; },
        limit: async () => ({ data: eligible ? [row] : [], error: null }),
        maybeSingle: async () => ({ data: eligible ? row : null, error: null }),
      };
      return query;
    },
    storage: {
      from(bucket: string) {
        assert.equal(bucket, row.storage_bucket);
        return {
          download(path: string) {
            assert.equal(path, row.storage_path);
            return { asStream: async () => ({ data: new Blob([Buffer.from(content)]).stream(), error: null }) };
          },
        };
      },
    },
  } as unknown as SupabaseClient;
}

test("envía a revisión el MP4 final de HyperFrames con integridad verificada y del componente vigente", async () => {
  const source = input();
  const { artifact_id, organization_id } = source.workspace;
  const scope = { artifact_id, organization_id };
  const component = id(91), renderId = id(92);
  const content = new Uint8Array([1, 2, 3]);
  const checksum = createHash("sha256").update(content).digest("hex");
  const path = `organizations/${organization_id}/artifacts/${artifact_id}/components/${component}/renders/${renderId}/final.mp4`;
  const publicUrl = `https://storage.example.test/${path}`;
  const row = {
    ...scope, id: id(93), provider: "hyperframes", asset_type: "FINAL_VIDEO", material_component_id: component,
    mime_type: "video/mp4", file_size_bytes: content.length, checksum, qa_status: "READY_FOR_QA",
    storage_bucket: "production-videos", storage_path: path, public_url: publicUrl,
    metadata: { integrity_method: "storage-stream-sha256-v1", render_request_id: renderId },
  };
  const db = sharedVideoDb(row, content);
  const lesson = source.publication.lessons[0];
  lesson.auto_video_url = publicUrl;
  const components = new Map([[lesson.id, [component]]]);
  const resolveFile = createHybridPublicationFileResolver(db, scope, components);
  const publication = await buildHybridPublicationPackage({ ...source, resolveFile });
  assert.deepEqual(publication.lessons[0].video, { provider: "file", asset_id: row.id });
  const [asset] = publication.assets;
  const signal = AbortSignal.timeout(1_000);
  await assert.rejects(openHybridPublicationAsset(db, publication.source, asset, signal), /no está disponible/);
  const stream = await openHybridPublicationAsset(db, publication.source, asset, signal, true);
  const transferred: number[] = [];
  for await (const part of stream) transferred.push(...part);
  assert.deepEqual(transferred, Array.from(content));

  const reference = { path: publicUrl, lessonId: lesson.id, purpose: "video" } as const;
  await assert.rejects(resolveFile({ ...reference, purpose: "attachment" }), /aprobada/);
  await assert.rejects(createHybridPublicationFileResolver(db, scope, new Map([[lesson.id, [id(94)]]]))(reference), /aprobada/);
  for (const change of [
    { metadata: { render_request_id: renderId } }, { qa_status: "REJECTED" },
    { checksum: null },
    { provider: "manual" }, { asset_type: "SOURCE_VIDEO" }, { organization_id: id(95) },
    { storage_path: path.replace(component, id(94)) },
  ]) {
    const changedDb = sharedVideoDb({ ...row, ...change }, content);
    await assert.rejects(createHybridPublicationFileResolver(changedDb, scope, components)(reference), /aprobada/);
    await assert.rejects(openHybridPublicationAsset(changedDb, publication.source, asset, signal, true), /no está disponible/);
  }

  const changedBytes = sharedVideoDb(row, new Uint8Array([1, 2, 4]));
  const corrupted = await openHybridPublicationAsset(changedBytes, publication.source, asset, signal, true);
  await assert.rejects(corrupted.next(), /cambió/);
});

test("el MP4 cloud importado espera integridad y se publica después del worker sin cambiar su aprobación", async () => {
  const source = input();
  const scope = { artifact_id: source.workspace.artifact_id, organization_id: source.workspace.organization_id };
  const component = id(91), renderId = id(92);
  const content = new Uint8Array([1, 2, 3]);
  const path = `organizations/${scope.organization_id}/artifacts/${scope.artifact_id}/components/${component}/renders/${renderId}/final.mp4`;
  const row = {
    ...scope, id: id(93), provider: "hyperframes", asset_type: "FINAL_VIDEO", material_component_id: component,
    mime_type: "video/mp4", file_size_bytes: content.length, checksum: null as string | null, qa_status: "READY_FOR_QA",
    storage_bucket: "production-videos", storage_path: path, public_url: `https://storage.example.test/${path}`,
    metadata: { render_request_id: renderId } as Record<string, unknown>,
  };
  const db = sharedVideoDb(row, content);
  const lesson = source.publication.lessons[0];
  lesson.auto_video_url = row.public_url;
  const resolveFile = createHybridPublicationFileResolver(db, scope, new Map([[lesson.id, [component]]]));
  await assert.rejects(buildHybridPublicationPackage({ ...source, resolveFile }), /integridad verificada/);
  // Representa las dos evidencias persistidas por el RPC del worker, sin aprobar QA.
  row.checksum = createHash("sha256").update(content).digest("hex");
  row.metadata.integrity_method = "storage-stream-sha256-v1";
  const payload = await buildHybridPublicationPackage({ ...source, resolveFile });
  assert.equal(row.qa_status, "READY_FOR_QA");
  assert.deepEqual(payload.lessons[0].video, { provider: "file", asset_id: row.id });
  const stream = await openHybridPublicationAsset(db, payload.source, payload.assets[0], AbortSignal.timeout(1_000), true);
  const bytes: number[] = [];
  for await (const part of stream) bytes.push(...part);
  assert.deepEqual(bytes, Array.from(content));
});

test("veinte lecciones comparten un MP4 aprobado una sola vez, con permiso vigente en el outbox", async t => {
  const source = input();
  const scope = { organization_id: source.workspace.organization_id, artifact_id: source.workspace.artifact_id };
  const content = new Uint8Array([1, 2, 3]);
  const sha256 = createHash("sha256").update(content).digest("hex");
  const sourceArtifactId = id(90);
  const path = `organizations/${scope.organization_id}/artifacts/${sourceArtifactId}/video.mp4`;
  const url = `https://storage.example.test/${path}`;
  const row = {
    id: id(91), artifact_id: sourceArtifactId, organization_id: scope.organization_id,
    storage_bucket: "production-videos", storage_path: path, public_url: url,
    mime_type: "video/mp4", qa_status: "APPROVED", file_size_bytes: content.length, checksum: sha256,
  };
  const previous = process.env.HYBRID_PUBLICATION_SHARED_VIDEO;
  t.after(() => {
    if (previous === undefined) delete process.env.HYBRID_PUBLICATION_SHARED_VIDEO;
    else process.env.HYBRID_PUBLICATION_SHARED_VIDEO = previous;
  });
  process.env.HYBRID_PUBLICATION_SHARED_VIDEO = JSON.stringify({
    organization_id: scope.organization_id, target_artifact_id: scope.artifact_id,
    source_artifact_id: sourceArtifactId, asset_id: row.id, sha256,
  });
  const lessons = Array.from({ length: 20 }, (_, index) => ({ id: `estudio-${index + 1}`, title: `Lección ${index + 1}` }));
  source.context.modules[0].lessons = [source.context.modules[0].lessons[0], ...lessons];
  source.workspace.document.syllabusHash = deliveryHash(source.context.modules);
  const segment = source.workspace.document.hybridRoute?.[0];
  assert.ok(segment?.kind === "ASYNCHRONOUS");
  segment.lessonIds = lessons.map(lesson => lesson.id);
  source.publication.lessons = lessons.map(lesson => ({
    ...lesson, module_title: "Taller", components: [], auto_video_url: url, auto_duration: 243,
  }));
  source.publication.request.selected_lessons = lessons.map(lesson => lesson.id);
  const components = new Map(lessons.map(lesson => [lesson.id, [id(92)]]));
  const db = sharedVideoDb(row, content);
  const resolveFile = createHybridPublicationFileResolver(db, scope, components);
  const payload = await buildHybridPublicationPackage({ ...source, resolveFile });
  assert.equal(payload.lessons.length, 20);
  assert.equal(payload.assets.length, 1);
  const [asset] = payload.assets;
  assert.equal(asset.id, row.id);
  assert.ok(payload.lessons.every(lesson => lesson.video.provider === "file" && lesson.video.asset_id === asset.id));
  const opened = await openHybridPublicationAsset(db, payload.source, asset, AbortSignal.timeout(1000));
  const downloaded: number[] = [];
  for await (const part of opened) downloaded.push(...part);
  assert.deepEqual(downloaded, Array.from(content));

  const reference = { path: url, lessonId: lessons[0].id, purpose: "video" } as const;
  await assert.rejects(resolveFile({ ...reference, purpose: "attachment" }), /referencia de Storage aprobada/);
  await assert.rejects(resolveFile({ ...reference, path: `${url}?otro=1` }), /referencia de Storage aprobada/);
  await assert.rejects(createHybridPublicationFileResolver(db, { ...scope, artifact_id: id(93) }, components)(reference));
  await assert.rejects(createHybridPublicationFileResolver(db, { ...scope, organization_id: id(94) }, components)(reference));
  for (const changed of [{ qa_status: "READY_FOR_QA" }, { checksum: "b".repeat(64) }, { storage_path: "otro/video.mp4" }]) {
    const changedDb = sharedVideoDb({ ...row, ...changed }, content);
    await assert.rejects(createHybridPublicationFileResolver(changedDb, scope, components)(reference));
    await assert.rejects(openHybridPublicationAsset(changedDb, payload.source, asset, AbortSignal.timeout(1000)));
  }
  delete process.env.HYBRID_PUBLICATION_SHARED_VIDEO;
  await assert.rejects(openHybridPublicationAsset(db, payload.source, asset, AbortSignal.timeout(1000)), /ya no está disponible/);
  const localDb = sharedVideoDb({ ...row, artifact_id: scope.artifact_id, material_component_id: id(92) }, content);
  assert.deepEqual(await createHybridPublicationFileResolver(localDb, scope, components)(reference), asset);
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
    ...request, resolveFile: async () => { throw new Error("Archivo sin custodia"); },
  }), /Adjunto de «Estudio».*sin custodia/);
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

test("el quiz asíncrono solo se entrega en la lección aprobada y no se duplica en Hub", async () => {
  const source = input();
  const doc = source.workspace.document;
  doc.config.quizMode = "ASYNC";
  const session = doc.agenda[0];
  const plan = doc.plans[session.id];
  plan.nexusLinks = [{ lessonId: "estudio", timing: "BEFORE", purpose: "Preparación" }];
  plan.quizLessonId = "estudio";
  plan.blocks.forEach(block => { block.quizMinutes = 0; });
  const result = await buildHybridPublicationPackage(source);
  assert.deepEqual(result.session_preparations[0].template.quizzes, []);
  assert.doesNotMatch(JSON.stringify(result.session_preparations), /EXPLICACION_RESERVADA/);
  const quiz = result.lessons[0].activities[0];
  assert.ok(quiz.type === "quiz");
  assert.equal(quiz.questions[0].correct_answer, quiz.questions[0].options[0]);
  assert.equal(quiz.questions[0].options.length, 4);
  plan.quizLessonId = "lesson-5-4";
  await assert.rejects(buildHybridPublicationPackage(source), /destino/);
});
