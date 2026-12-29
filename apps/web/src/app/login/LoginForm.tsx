"use client";

import { APP_CONFIG } from "../../config/app";
import { Suspense, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { TextField } from '@/components/ui/TextField';
import { EngineIcon } from '@/components/ui/EngineIcon';
import { Button, IconButton } from '@/shared/components/Button';
import { getErrorMessage } from "@/lib/errors";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const registered = searchParams.get("registered");
  const routeErrorCode = searchParams.get("error");
  const routeError = routeErrorCode
    ? {
        unknown_role:
          "Tu sesión es válida, pero el rol recibido no tiene acceso a esta área. Vuelve a iniciar sesión o contacta a un administrador.",
        unauthorized:
          "Tu cuenta no tiene permisos para acceder a esta sección.",
      }[routeErrorCode] || "No fue posible validar los permisos de tu cuenta."
    : null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          identifier,
          password,
          rememberMe,
        }),
      });

      const result = await response.json();

      if (result?.error) {
        throw new Error(result.error);
      }

      router.push(result.redirectTo || "/dashboard");
      router.refresh();
    } catch (caughtError) {
      console.error("Login failed", caughtError);
      setError(getErrorMessage(caughtError, "Error al iniciar sesion"));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
          Bienvenido de nuevo
        </h1>
        <p className="text-gray-600 dark:text-[var(--engine-text-muted)]">
          Inicia sesion para{" "}
          <span className="text-[var(--engine-link)]">continuar innovando y creando</span>
        </p>
      </div>

      {registered === "true" && (
        <div role="status" className="engine-alert engine-alert--success mb-6">
          Registro completado. Ya puedes iniciar sesion.
        </div>
      )}

      {(error || routeError) && (
        <div role="alert" className="engine-alert engine-alert--danger mb-6">
          {error || routeError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <TextField
          label="Usuario o correo" name="username" autoComplete="username" required
          value={identifier} onChange={event => setIdentifier(event.target.value)}
          placeholder="tu@correo.com o usuario" icon={<EngineIcon icon={Mail} />}
        />
        <TextField
          label="Contraseña" name="password" autoComplete="current-password" required
          type={showPassword ? 'text' : 'password'} value={password}
          onChange={event => setPassword(event.target.value)} placeholder="********"
          icon={<EngineIcon icon={Lock} />}
          endAdornment={<IconButton size="compact" aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}
            icon={<EngineIcon icon={showPassword ? EyeOff : Eye} />} />}
        />

        <div className="flex items-center justify-between text-sm">
          <label className="flex items-center gap-2 cursor-pointer group">
            <input type="checkbox" className="h-5 w-5 accent-[var(--engine-action)]"
              checked={rememberMe} onChange={event => setRememberMe(event.target.checked)} />
            <span className="text-gray-600 dark:text-[var(--engine-text-muted)] group-hover:text-gray-800 dark:group-hover:text-gray-300 transition-colors">
              Recordarme
            </span>
          </label>

          <Button variant="ghost" size="compact"
            type="button"
            className="engine-link"
          >
            Olvidaste tu contrasena?
          </Button>
        </div>

        <Button type="submit" loading={isLoading} className="w-full" icon={<EngineIcon icon={ArrowRight} />}>
          {isLoading ? 'Iniciando sesión...' : 'Iniciar sesión'}
        </Button>

        <div className="text-center mt-4 pt-2 border-t border-gray-100 dark:border-white/5">
          <p className="text-xs text-gray-500 dark:text-[var(--engine-text-muted)]">
            No tienes cuenta?{" "}
            <Link
              href="/register"
              className="engine-link"
            >
              Registrate aqui
            </Link>
          </p>
        </div>
      </form>
    </>
  );
}

export default function LoginForm() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[var(--engine-canvas)] flex items-center justify-center p-4 lg:p-10 font-sans selection:bg-[var(--engine-accent)] selection:text-[var(--engine-canvas)] overflow-hidden transition-colors duration-300">
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-[var(--engine-accent)]/5 dark:bg-[var(--engine-primary)]/20 rounded-full blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-500/5 dark:bg-[var(--engine-accent)]/5 rounded-full blur-[120px]" />
      </div>

      <div className="w-full max-w-7xl px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-20 items-center justify-items-center relative z-10">
        <div className="w-full flex justify-center lg:justify-end order-1 lg:order-1 mb-8 lg:mb-0">
          <motion.div
            animate={{ y: [-15, 15, -15] }}
            transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
            className="relative w-[280px] h-[280px] sm:w-[350px] sm:h-[350px] lg:w-[500px] lg:h-[500px]"
          >
            <Image
              src={APP_CONFIG.logo.src}
              alt={APP_CONFIG.name}
              fill
              className="object-contain drop-shadow-2xl"
              priority
            />
          </motion.div>
        </div>

        <div className="w-full flex justify-center lg:justify-start order-2 lg:order-2">
          <div className="w-full max-w-md bg-white dark:bg-[var(--engine-surface-hover)] border border-gray-200 dark:border-[var(--engine-muted)]/20 rounded-2xl p-6 sm:p-8 lg:p-12 shadow-xl dark:shadow-2xl mx-auto lg:mx-0 transition-colors duration-300">
            <Suspense
              fallback={
                <div className="text-gray-600 dark:text-white text-center">
                  Cargando formulario...
                </div>
              }
            >
              <LoginContent />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}
