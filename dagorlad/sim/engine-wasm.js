// A WebAssembly engine: sim.c compiled (scalar or SIMD), wrapped to look like
// the JS engine. Its arrays are views straight into the module's memory, so
// the page and the actions read and write the same bytes the C code does, with
// no copying.

/** Is 128-bit SIMD available here? (Validates a tiny module that uses it.) */
export function simdSupported() {
  // (module (func (result v128) i32.const 0 i8x16.splat i8x16.popcnt))
  const bytes = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
  try { return WebAssembly.validate(bytes); } catch { return false; }
}

/** An engine holding an n x n world in a fresh instance of `module` (a compiled WebAssembly.Module). */
export function createWasmEngine(model, module, n, kind) {
  const { FIELDS, GLOBALS, arrayType, fieldLength } = model;
  const instance = new WebAssembly.Instance(module, {});
  const ex = instance.exports;
  if (!ex.init(n)) throw new Error(`could not allocate a ${n}x${n} world`);
  const buf = ex.memory.buffer; // grown once by init; views stay valid
  const f = {};
  FIELDS.forEach((fd, i) => { f[fd.name] = new (arrayType(fd.bytes))(buf, ex.field(i), fieldLength(fd, n)); });
  const g = new Int32Array(buf, ex.globals(), GLOBALS);
  const p = new Int32Array(buf, ex.params(), 8 * 16);
  g[0] = n;
  return { kind, n, f, g, p, step: ex.step, pack: ex.pack };
}
