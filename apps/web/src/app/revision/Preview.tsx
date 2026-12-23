"use client";

import { useEffect, useState } from "react";
import { Eye, Clock3 } from "lucide-react";
import { readReview } from "@/domains/course-review/review.actions";

type Review = Awaited<ReturnType<typeof readReview>>;

export function Preview() {
  const [review, setReview] = useState<Review>();
  useEffect(() => {
    let sequence = 0;
    let timer: number;
    const refresh = async () => {
      const request = ++sequence;
      window.clearTimeout(timer);
      const token = window.location.hash.slice(1);
      const data = await readReview(token).catch(() => null);
      if (request !== sequence) return;
      const remaining = data ? Date.parse(data.expires) - Date.now() : 0;
      setReview(remaining > 0 ? data : null);
      if (remaining > 0) timer = window.setTimeout(() => setReview(null), remaining);
    };
    const reset = () => { setReview(undefined); void refresh(); };
    reset();
    window.addEventListener("hashchange", reset);
    window.addEventListener("focus", refresh);
    return () => {
      sequence++;
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", reset);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  if (!review) return <main className="grid min-h-screen place-items-center bg-slate-50 p-8 text-center text-slate-900">
    <p role="status">{review === undefined ? "Cargando vista previa…" : "Enlace no disponible. Solicita una copia vigente a quien te lo compartió."}</p>
  </main>;
  const { modules, agenda, title } = review.content;
  return <main className="min-h-screen bg-[#f4f7f7] pb-20 text-[#172d39] [overflow-wrap:anywhere]">
    <header className="bg-[#102f39] text-white">
      <div className="mx-auto max-w-4xl space-y-5 px-6 py-12">
        <p className="flex items-center gap-2 text-sm font-semibold text-teal-200"><Eye size={18}/> Vista previa · Solo lectura</p>
        <h1 className="text-3xl font-semibold tracking-tight md:text-5xl">{title}</h1>
        <p className="text-sm text-slate-200">Versión del {new Date(review.created).toLocaleDateString("es-MX", { dateStyle: "long" })}</p>
      </div>
    </header>
    <div className="mx-auto max-w-4xl space-y-6 px-6">
      {modules && <h2 className="pt-10 text-2xl font-semibold">Temario</h2>}
      {modules?.map((module, i) => <section key={i} className="rounded-2xl border border-slate-200 bg-white px-6 py-5">
        <p className="text-sm font-semibold text-teal-700">Módulo {module.position ?? i + 1}</p>
        <h3 className="mb-4 text-xl font-semibold">{module.title}</h3>
        {module.lessons.map((lesson, j) => <article key={j} className="space-y-2 border-t border-slate-200 py-4">
          <h4 className="font-semibold">{module.position ?? i + 1}.{lesson.position ?? j + 1} · {lesson.title}</h4>
          {lesson.estimated_minutes && <p className="text-sm text-teal-700">{lesson.estimated_minutes} min</p>}
          <p>{lesson.objective_specific}</p>
          <ul className="list-disc space-y-1 pl-6 text-slate-600">{lesson.topics?.map((topic, k) => <li key={k}>{topic}</li>)}</ul>
        </article>)}
      </section>)}
      {agenda && <h2 className="pt-10 text-2xl font-semibold">Agendas de sesiones</h2>}
      {agenda?.map((session, i) => <section key={i} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6">
        <p className="flex items-center gap-2 text-sm font-semibold text-teal-700">Sesión {session.position ?? i + 1} · <Clock3 size={15}/> {session.minutes} min</p>
        <h3 className="text-xl font-semibold">{session.title}</h3>
        <h4 className="font-semibold">Objetivos</h4>
        <ul className="list-disc pl-6">{session.objectives.map((goal, j) => <li key={j}>{goal}</li>)}</ul>
        <h4 className="font-semibold">Temas</h4>
        <ul className="list-disc pl-6">{session.coverage.map((item, j) => <li key={j}>{item.review && "Repaso · "}{item.scope}</li>)}</ul>
        <h4 className="font-semibold">Evidencia esperada</h4>
        <p>{session.evidence}</p>
      </section>)}
    </div>
  </main>;
}
