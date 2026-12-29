import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const webRoot = path.resolve(import.meta.dirname, '../..');
const require = createRequire(path.join(webRoot, 'package.json'));
const runtimeModules = process.argv[2];
const { chromium } = await import(runtimeModules
  ? pathToFileURL(path.join(runtimeModules, 'playwright/index.mjs')).href
  : 'playwright');
const output = path.join(webRoot, '.tmp/frontend-standard-qa');
await mkdir(output, { recursive: true });
const bundle = await build({
  stdin: {
    contents: `
      import { useState } from 'react';
      import { createRoot } from 'react-dom/client';
      import { Mail, Save, Eye } from 'lucide-react';
      import { EngineIcon } from './src/components/ui/EngineIcon';
      import { TextField, Input, TextArea } from './src/components/ui/TextField';
      import { Button, IconButton } from './src/shared/components/Button';
      import { EngineSelect } from './src/components/ui/EngineSelect';
      import { VideoDurationPolicyFields, createDefaultVideoDurationPolicy } from './src/domains/artifacts/components/VideoDurationPolicyFields';
      import LoginForm from './src/app/login/LoginForm';
      import RegisterPage from './src/app/register/page';
      function Fixture() {
        const [value,setValue] = useState('');
        const [selection,setSelection] = useState('uno');
        const [pending,setPending] = useState(false);
        const [clicks,setClicks] = useState(0);
        const [number,setNumber] = useState(4);
        const [policy,setPolicy] = useState(createDefaultVideoDurationPolicy);
        return <main className="qa-content soflia-engine-shell">
          <h1>Diseña lo que sigue.</h1>
          <p className="qa-intro">Estándar SofLIA · claro y oscuro · formularios y edición</p>
          <div className="qa-grid">
            <section className="qa-panel">
              <h2>Formulario estándar</h2>
              <form onSubmit={event => {event.preventDefault();setClicks(n=>n+1);setPending(true);}}>
                <TextField label="Nombre del curso" value={value} onChange={event=>setValue(event.target.value)} required
                  placeholder="Introducción a la inteligencia artificial" help="Un título claro para tu curso." icon={<EngineIcon icon={Mail} />} />
                <TextField label="Correo de contacto" type="email" help="Utiliza tu correo de trabajo." error="Revisa el formato del correo." />
                <TextField label="Contraseña" type="password" endAdornment={<IconButton aria-label="Mostrar contraseña" size="compact" icon={<EngineIcon icon={Eye} />} />} />
                <label className="engine-label" htmlFor="summary">Descripción</label>
                <TextArea id="summary" placeholder="Explica qué aprenderán las personas..." maxLength={1000} />
                <div className="qa-actions">
                  <Button type="submit" loading={pending} icon={<EngineIcon icon={Save} />}>Guardar curso</Button>
                  <Button variant="secondary">Vista previa</Button>
                  <Button variant="ghost">Cancelar</Button>
                </div>
                <output aria-label="Envíos">{clicks}</output>
              </form>
            </section>
            <section className="qa-panel">
              <h2>Inspector compacto</h2>
              <TextField density="compact" label="Nombre de la capa" defaultValue="Título de apertura" />
              <label className="engine-label" htmlFor="seconds">Duración en segundos</label>
              <Input id="seconds" density="compact" type="number" value={number} min={1} max={30} step={0.5} onChange={event=>setNumber(event.target.valueAsNumber)} />
              <EngineSelect label="Formato" size="compact" value={selection} onValueChange={setSelection}
                help="Selecciona un perfil." error="Confirma el formato antes de continuar."
                options={[{value:'no',label:'No disponible',disabled:true},{value:'uno',label:'Horizontal'},{value:'dos',label:'Vertical'}]} />
              <TextArea density="compact" aria-label="Nota de edición" defaultValue="Primera escena del curso." />
              <div className="qa-actions">
                <Button size="compact" variant="secondary">Aplicar</Button>
                <Button size="compact" variant="danger">Eliminar</Button>
                <IconButton size="compact" aria-label="Guardar capa" icon={<EngineIcon icon={Save} size="compact" />} />
              </div>
              <fieldset disabled className="qa-disabled"><legend>Controles no disponibles</legend>
                <TextField label="Campo bloqueado" density="compact" defaultValue="Sólo lectura temporal" />
                <Button size="compact">Acción bloqueada</Button>
              </fieldset>
              <p className="engine-field-error">Los errores conservan contraste en ambos temas.</p>
              <output aria-label="Valor escrito">{value}</output>
              <output aria-label="Duración elegida">{number}</output>
            </section>
          </div>
          <section className="qa-panel"><h2>Formulario existente: duración por vídeo</h2>
            <VideoDurationPolicyFields value={policy} onChange={setPolicy} />
          </section>
        </main>;
      }
      createRoot(document.getElementById('root')).render(location.pathname === '/login' ? <LoginForm /> : location.pathname === '/register' ? <RegisterPage /> : <Fixture />);
    `,
    resolveDir: webRoot, loader: 'tsx',
  },
  tsconfig: path.join(webRoot, 'tsconfig.json'),
  bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
  outfile: path.join(output, 'fixture.js'),
  plugins: [{name:'navegacion-local-qa',setup(build) {
    build.onResolve({filter:/^next\/(navigation|image|link)$/},args=>({path:args.path,namespace:'qa-next'}));
    build.onLoad({filter:/.*/,namespace:'qa-next'},args=>({loader:'jsx',resolveDir:webRoot,contents:args.path==='next/navigation'
      ? `export const useRouter=()=>({push:path=>{window.__qaNavigation=path;},refresh:()=>{}});export const useSearchParams=()=>new URLSearchParams(location.search);`
      : args.path==='next/image'
        ? `export default function Image({fill,priority,...props}){return <img {...props}/>}`
        : `export default function Link(props){return <a {...props}/>}`}));
  }}],
});
const globalsPath = path.join(webRoot, 'src/app/globals.css');
const globals = await readFile(globalsPath, 'utf8');
const tailwind = await require('postcss')([require('@tailwindcss/postcss')()]).process(
  globals.replace('@import "tailwindcss";', '@import "tailwindcss" source(none);') +
  '\n@source "../components/ui";\n@source "../shared/components/Button";' +
  '\n@source "../domains/artifacts/components/VideoDurationPolicyFields.tsx";' +
  '\n@source "../app/login/LoginForm.tsx";\n@source "../app/register/page.tsx";',
  { from: globalsPath },
);
let fonts = '';
for (const [file,family,weight] of [['newsreader-roman.ttf','QA Display','300 400'],['inter-tight.ttf','QA UI','400 700'],['ibm-plex-sans.ttf','QA Label','400 600']]) {
  const data = await readFile(path.join(webRoot,'src/app/fonts',file));
  fonts += `@font-face{font-family:'${family}';src:url(data:font/ttf;base64,${data.toString('base64')});font-weight:${weight};font-display:swap;}`;
}
const extraCss = `
 :root,body{--font-newsreader:'QA Display';--font-inter-tight:'QA UI';--font-ibm-plex:'QA Label'}
 *{box-sizing:border-box} .qa-content{max-width:1080px;margin:auto;padding:32px 20px;display:grid;gap:24px}
 .qa-content h1{font-size:48px;margin:0}.qa-content h2{font-size:28px;margin:0 0 16px}
 .qa-intro{color:var(--engine-text-muted);margin:0}.qa-grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;min-width:0}
 .qa-panel{min-width:0;padding:24px;border:1px solid var(--engine-border);border-radius:20px;background:var(--engine-surface-solid)}
 .qa-panel form,.qa-panel{display:flex;flex-direction:column;gap:16px}.qa-actions{display:flex;gap:8px;flex-wrap:wrap}
 .qa-disabled{display:grid;gap:8px;border:1px solid var(--engine-border);padding:12px;border-radius:8px}
 @media(max-width:640px){.qa-grid{grid-template-columns:1fr}.qa-content{padding:20px 12px}.qa-panel{padding:16px}.qa-content h1{font-size:36px}}
`;
const stylesheet = fonts + tailwind.css + bundle.outputFiles.find(f=>f.path.endsWith('.css')).text + extraCss;
const javascript = bundle.outputFiles.find(f=>f.path.endsWith('.js')).text;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results=[];
try {
  for (const theme of ['light','dark']) for (const width of [1280,320]) {
    const page = await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',colorScheme:theme});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*', route=>route.request().url()==='http://courseforge.test/'
      ? route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="es" class="${theme}"><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><style>${stylesheet}</style><body><div id="root"></div></body></html>`})
      : route.abort());
    await page.goto('http://courseforge.test/');
    await page.addScriptTag({content:javascript});
    await page.getByLabel('Nombre del curso',{exact:true}).waitFor();
    await page.evaluate(()=>document.fonts.ready);
    const primary=page.getByRole('button',{name:'Guardar curso',exact:true});
    const compact=page.getByRole('button',{name:'Aplicar',exact:true});
    const standardStyle=await primary.evaluate(el=>({height:el.getBoundingClientRect().height,bg:getComputedStyle(el).backgroundColor,fg:getComputedStyle(el).color,font:getComputedStyle(el).fontFamily}));
    assert.ok(standardStyle.height>=44);
    assert.equal(standardStyle.bg,theme==='light'?'rgb(10, 37, 64)':'rgb(0, 212, 179)');
    assert.equal(standardStyle.fg,theme==='light'?'rgb(255, 255, 255)':'rgb(10, 37, 64)');
    assert.ok(contrast(standardStyle.fg,standardStyle.bg)>=4.5);
    assert.match(standardStyle.font,/QA UI/);
    const compactHeight=await compact.evaluate(el=>el.getBoundingClientRect().height);
    assert.ok(compactHeight>=32&&compactHeight<=36);
    assert.match(await page.locator('h1').evaluate(el=>getComputedStyle(el).fontFamily),/QA Display/);
    assert.match(await page.locator('.engine-label').first().evaluate(el=>getComputedStyle(el).fontFamily),/QA Label/);
    const title=page.getByRole('textbox',{name:'Nombre del curso',exact:true});
    await title.fill('Curso de prueba');
    assert.equal(await page.getByLabel('Valor escrito').textContent(),'Curso de prueba');
    await title.focus();
    const focus=await title.evaluate(el=>({style:getComputedStyle(el).outlineStyle,width:getComputedStyle(el).outlineWidth,color:getComputedStyle(el).outlineColor,bg:getComputedStyle(el).backgroundColor}));
    assert.equal(focus.style,'solid');assert.equal(focus.width,'2px');assert.ok(contrast(focus.color,focus.bg)>=3);
    assert.equal(await title.evaluate(el=>getComputedStyle(el).fontSize),width===320?'16px':'14px');
    const placeholderStyle=await title.evaluate(el=>({fg:getComputedStyle(el,'::placeholder').color,bg:getComputedStyle(el).backgroundColor,border:getComputedStyle(el).borderTopColor}));
    assert.ok(contrast(placeholderStyle.fg,placeholderStyle.bg)>=4.5);
    assert.ok(contrast(placeholderStyle.border,placeholderStyle.bg)>=3);
    const email=page.getByLabel('Correo de contacto',{exact:true});
    assert.equal(await email.getAttribute('aria-invalid'),'true');
    const associations=await email.evaluate(el=>el.getAttribute('aria-describedby').split(' ').map(id=>document.getElementById(id)?.textContent));
    assert.deepEqual(associations,['Utiliza tu correo de trabajo.','Revisa el formato del correo.']);
    assert.equal(await page.getByLabel('Campo bloqueado').isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:'Acción bloqueada'}).isDisabled(),true);
    const ids=await page.locator('input').evaluateAll(els=>els.map(el=>el.id).filter(Boolean));
    assert.equal(new Set(ids).size,ids.length);
    const seconds=page.getByLabel('Duración en segundos');await seconds.fill('5.5');
    assert.equal(await page.getByLabel('Duración elegida').textContent(),'5.5');
    assert.equal(await seconds.getAttribute('step'),'0.5');
    const select=page.getByRole('combobox',{name:'Formato',exact:true});
    assert.equal(await select.getAttribute('aria-invalid'),'true');
    await select.press('Enter');await page.keyboard.press('Home');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
    assert.match(await select.innerText(),/Vertical/);
    assert.equal(await select.evaluate(el=>el===document.activeElement),true);
    const targetDuration=page.getByRole('spinbutton',{name:'Objetivo min',exact:true});
    assert.ok(await targetDuration.evaluate(el=>el.getBoundingClientRect().width)>=90);
    await page.getByRole('button',{name:'Vista previa',exact:true}).click();
    assert.equal(await page.getByLabel('Envíos').textContent(),'0');
    await email.fill('curso@example.test');
    await primary.click();
    assert.equal(await primary.getAttribute('aria-busy'),'true');assert.equal(await primary.isDisabled(),true);
    await primary.evaluate(el=>el.click());assert.equal(await page.getByLabel('Envíos').textContent(),'1');
    await page.getByRole('button',{name:'Mostrar contraseña',exact:true}).focus();
    const svg=page.getByRole('button',{name:'Guardar capa',exact:true}).locator('svg');
    assert.equal(await svg.getAttribute('aria-hidden'),'true');assert.equal(await svg.getAttribute('stroke-width'),'1.75');
    const errorStyle=await page.locator('.engine-field-error').first().evaluate(el=>({fg:getComputedStyle(el).color,bg:getComputedStyle(el.closest('.qa-panel')).backgroundColor}));
    assert.ok(contrast(errorStyle.fg,errorStyle.bg)>=4.5);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(await page.locator('.engine-spinner').evaluate(el=>getComputedStyle(el).animationName),'none');
    assert.deepEqual(errors,[]);
    const screenshot=path.join(output,`${theme}-${width}.png`);
    await page.screenshot({path:screenshot,fullPage:true});
    results.push({theme,width,standardHeight:standardStyle.height,compactHeight,screenshot});
    await page.close();
  }
  for (const theme of ['light','dark']) {
    for (const kind of ['login','register']) {
      const page=await browser.newPage({viewport:{width:390,height:900},reducedMotion:'reduce'});
      const requests=[];
      const errors=[];page.on('pageerror',error=>errors.push(error.message));
      let release;
      const responseReady=new Promise(resolve=>{release=resolve;});
      await page.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.pathname.startsWith('/api/auth/')) {
          requests.push(route.request().postDataJSON());
          await responseReady;
          return route.fulfill({contentType:'application/json',body:JSON.stringify({redirectTo:'/dashboard'})});
        }
        if(url.pathname===`/${kind}`) return route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="es" class="${theme}"><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><style>${stylesheet}</style><body><div id="root"></div></body></html>`});
        return route.abort();
      });
      await page.goto(`http://courseforge.test/${kind}`);
      await page.addScriptTag({content:javascript});
      if(kind==='login') {
        await page.getByLabel('Usuario o correo',{exact:true}).fill('usuario@example.test');
        await page.getByLabel('Recordarme',{exact:true}).check();
      } else {
        for (const [label,value] of [['Nombre','Ana'],['Usuario','ana'],['Apellido paterno','Prueba'],['Apellido materno','Local'],['Correo electrónico','ana@example.test']]) await page.getByLabel(label,{exact:true}).fill(value);
      }
      const password=page.getByLabel('Contraseña',{exact:true});
      await password.fill('ClaveSoloParaQA123');
      assert.equal(await password.getAttribute('type'),'password');
      await page.getByRole('button',{name:'Mostrar contraseña',exact:true}).click();
      assert.equal(await password.getAttribute('type'),'text');
      await page.getByRole('button',{name:'Ocultar contraseña',exact:true}).click();
      assert.equal(await password.getAttribute('type'),'password');
      const submit=page.locator('button[type="submit"]');
      assert.equal(await submit.textContent(),kind==='login'?'Iniciar sesión':'Registrarse');
      const request=page.waitForRequest(req=>req.url().includes('/api/auth/'));
      await submit.click();await request;
      assert.equal(await submit.isDisabled(),true);assert.equal(await submit.getAttribute('aria-busy'),'true');
      await submit.evaluate(el=>el.click());
      assert.equal(requests.length,1);
      assert.equal(requests[0].password,'ClaveSoloParaQA123');
      if(kind==='login') assert.equal(requests[0].rememberMe,true);
      else assert.equal(requests[0].lastNameFather,'Prueba');
      release();
      await page.waitForFunction(()=>Boolean(window.__qaNavigation));
      assert.equal(await page.evaluate(()=>window.__qaNavigation),kind==='login'?'/dashboard':'/login?registered=true');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.deepEqual(errors,[]);
      await page.close();
    }
  }
  await writeFile(path.join(output,'results.json'),JSON.stringify(results,null,2));
  console.log('QA frontend: 4 combinaciones de tema/viewport y 4 formularios de acceso/registro verificados; fuentes, contraste, teclado, estados, eventos, payloads locales y screenshots.');
} finally { await browser.close(); }

function contrast(a,b) {
  const luminance=value=>{const c=value.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2];};
  const l1=luminance(a),l2=luminance(b);return(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);
}
