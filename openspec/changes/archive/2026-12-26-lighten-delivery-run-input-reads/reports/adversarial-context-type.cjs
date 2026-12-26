// Sonda del contrato inferido: salida 0 confirma igualdad; salida 1 detecta RA-01.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const ts = require('typescript');
const raiz = resolve(__dirname, '../../../../..');
const base = resolve(raiz, 'apps/web');
const config = ts.readConfigFile(resolve(base, 'tsconfig.course-delivery-test.json'), ts.sys.readFile);
assert.equal(config.error, undefined);
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, base);
assert.equal(parsed.errors.length, 0);
const program = ts.createProgram(parsed.fileNames, { ...parsed.options, noEmit: true });
const checker = program.getTypeChecker();
function contrato(archivo, nombre) {
  const source = program.getSourceFile(resolve(base, 'src/domains/course-delivery', archivo));
  const declaration = source.statements.find(s => s.name?.text === nombre);
  const result = checker.getAwaitedType(checker.getReturnTypeOfSignature(checker.getSignatureFromDeclaration(declaration)));
  const propiedades = Object.fromEntries(checker.getPropertiesOfType(result).map(p => [p.name, checker.getTypeOfSymbolAtLocation(p, declaration)]));
  return { campos: Object.fromEntries(Object.entries(propiedades).map(([k, v]) => [k, checker.typeToString(v)])),
    estadoAsignableAString: checker.isTypeAssignableTo(propiedades.nexusState, propiedades.syllabusHash) };
}
const actual = contrato('services/delivery-repository.ts', 'readDeliveryContext');
const referencia = contrato('__tests__/delivery-context-reference.fixture.ts', 'readDeliveryContextReference');
console.log(JSON.stringify({ actual, referencia }, null, 2));
assert.deepEqual(actual, referencia, 'DeliveryContext debe conservar también su contrato inferido');
