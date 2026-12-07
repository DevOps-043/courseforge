import type { LessonVideoData } from "../types/publication.types";

type HostedProvider = Exclude<LessonVideoData["video_provider"], "direct">;
type HostedVideo = { provider: HostedProvider; video_id: string };

const videoIds = {
  youtube: /^[\w-]{11}$/,
  vimeo: /^\d{1,20}$/,
};
const vimeoVideoPath = /^\/(?:(?:video|channels\/[\w-]+|groups\/[\w-]+\/videos|album\/\d+\/video)\/)?(\d{1,20})\/?$/;

function hostedVideo(provider: HostedProvider, id: string): HostedVideo | undefined {
  if (videoIds[provider].test(id)) return { provider, video_id: id };
}

/** Academy recibe únicamente el proveedor y su ID. El enlace nunca se usa para descargar el video. */
export function resolveHybridHostedVideo(
  value: string, provider?: LessonVideoData["video_provider"],
): HostedVideo | undefined {
  const reference = value.trim();
  if (provider && provider !== "direct") {
    const identified = hostedVideo(provider, reference);
    if (identified) return identified;
  }

  let url: URL;
  try {
    url = new URL(reference);
  } catch {
    return;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return;

  let resolved: HostedVideo | undefined;
  if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
    const id = url.pathname === "/watch" ? url.searchParams.get("v")
      : /^\/(?:v|e|embed|shorts|live)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    if (id) resolved = hostedVideo("youtube", id);
  } else if (url.hostname === "youtu.be") {
    resolved = hostedVideo("youtube", url.pathname.slice(1).replace(/\/$/, ""));
  } else if (["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(url.hostname)) {
    // El contrato de Academy conserva solo el ID; no puede reproducir videos con hash de privacidad.
    const id = vimeoVideoPath.exec(url.pathname)?.[1];
    if (id && !url.searchParams.has("h")) resolved = hostedVideo("vimeo", id);
  }
  if (!provider || provider === "direct" || resolved?.provider === provider) return resolved;
}
