import { accessSync, constants } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

// El empaquetado CommonJS de Netlify elimina import.meta.url del renderer ESM.
// Los workers incluyen los binarios del compositor como archivos independientes.
export function resolveHeygenFfmpeg() {
  const resolver = createRequire(join(process.cwd(), "package.json"));
  const target = process.platform + "-" + process.arch;
  const packages = process.platform === "linux"
    ? [target + "-gnu", target + "-musl"]
    : [process.platform === "win32" ? target + "-msvc" : target];
  for (const name of packages) {
    try {
      const entry = resolver.resolve("@remotion/compositor-" + name);
      const executable = join(dirname(entry), process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
      accessSync(executable, constants.X_OK);
      return executable;
    } catch {
      // La instalación puede incluir solo una variante de Linux.
    }
  }
  throw new Error("No se encontró un ejecutable de FFmpeg disponible. Revisa el despliegue del servidor.");
}
