'use client';

import { APP_CONFIG } from "../../config/app";
import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Mail, Lock, Eye, EyeOff, ArrowRight } from 'lucide-react';
import { getErrorMessage } from '@/lib/errors';
import { Button, IconButton } from '@/shared/components/Button';
import { TextField } from '@/components/ui/TextField';
import { EngineIcon } from '@/components/ui/EngineIcon';

export default function RegisterPage() {
  const router = useRouter();
  
  // Form State
  const [formData, setFormData] = useState({
    firstName: '',
    lastNameFather: '',
    lastNameMother: '',
    username: '',
    email: '',
    password: ''
  });
  
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/sign-up', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Error al registrarse');
      }

      // Success! Redirect
      router.push('/login?registered=true');

    } catch (error: unknown) {
      setError(getErrorMessage(error, 'Error al registrarse'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--engine-canvas)] flex items-center justify-center p-4 lg:p-10 font-sans selection:bg-[var(--engine-accent)] selection:text-[var(--engine-canvas)] overflow-hidden">
      {/* Ambient Glows */}
      <div className="fixed inset-0 pointer-events-none">
         <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-[var(--engine-primary)]/20 rounded-full blur-[120px]" />
         <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-[var(--engine-accent)]/5 rounded-full blur-[120px]" />
      </div>

      <div className="w-full max-w-7xl px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-20 items-center justify-items-center relative z-10">
        
        {/* Left Column: Visual 3D Logo */}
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

        {/* Right Column: Register Form */}
        <div className="w-full flex justify-center lg:justify-start order-2 lg:order-2">
          <div className="w-full max-w-lg bg-[var(--engine-surface-hover)] border border-[var(--engine-muted)]/20 rounded-2xl p-6 sm:p-8 lg:p-10 shadow-2xl mx-auto lg:mx-0">
            
            <div className="mb-6 text-center">
              <h1 className="text-3xl text-[var(--engine-text)] mb-2">Crear Cuenta</h1>
              <p className="text-[var(--engine-text-muted)]">
                Únete para <span className="text-[var(--engine-accent)]">comenzar a construir</span>
              </p>
            </div>

            {error && (
              <div role="alert" className="engine-alert engine-alert--danger mb-4">
                {error}
              </div>
            )}

            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <TextField label="Nombre" name="firstName" autoComplete="given-name" value={formData.firstName} onChange={handleChange} placeholder="Tu nombre" required />
                <TextField label="Usuario" name="username" autoComplete="username" value={formData.username} onChange={handleChange} placeholder="@usuario" required />
                <TextField label="Apellido paterno" name="lastNameFather" autoComplete="family-name" value={formData.lastNameFather} onChange={handleChange} required />
                <TextField label="Apellido materno" name="lastNameMother" value={formData.lastNameMother} onChange={handleChange} required />
              </div>
              <TextField label="Correo electrónico" name="email" type="email" autoComplete="email" value={formData.email} onChange={handleChange}
                placeholder="tu@correo.com" required icon={<EngineIcon icon={Mail} />} />
              <TextField label="Contraseña" name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password"
                value={formData.password} onChange={handleChange} minLength={10} maxLength={128} required
                help="Utiliza entre 10 y 128 caracteres." icon={<EngineIcon icon={Lock} />}
                endAdornment={<IconButton size="compact" aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={showPassword}
                  onClick={() => setShowPassword(!showPassword)} icon={<EngineIcon icon={showPassword ? EyeOff : Eye} />} />} />
              <Button type="submit" loading={isLoading} className="w-full" icon={<EngineIcon icon={ArrowRight} />}>
                {isLoading ? 'Registrando...' : 'Registrarse'}
              </Button>
              <p className="text-center text-sm text-[var(--engine-text-muted)]">
                ¿Ya tienes cuenta? <Link href="/login" className="engine-link">Iniciar sesión</Link>
              </p>
            </form>

          </div>
        </div>

      </div>
    </div>
  );
}
