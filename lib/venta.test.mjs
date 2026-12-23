// npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import * as v from "./venta.ts";

test("importes: iguales a round(precio × cantidad, 2) de la base", () => {
  assert.equal(v.importe(3.5, 1.25), 4.38); // 4.375 sube
  assert.equal(v.importe(4.8, 0.25), 1.2);
  assert.equal(v.importe(1.15, 3), 3.45);
  assert.equal(v.sumar([0.1, 0.2, 4.38]), 4.68);
});
test("cantidades y lectura de números", () => {
  assert.equal(v.leeN("1,5"), 1.5);
  assert.ok(Number.isNaN(v.leeN("")) && Number.isNaN(v.leeN("dos")));
  assert.ok(v.cantidadValida("kg", 0.25) && !v.cantidadValida("und", 1.5) && !v.cantidadValida("und", 0));
  assert.equal(v.cantidad("kg", 0.25), "250 g");
  assert.equal(v.textoStock({ modo: "kgbolsita" }, 1500), "1.5 kg");
});
test("empaques: 2 sacos de 50 kg a S/ 380", () => {
  const arroz = { modo: "kg" }, saco = { nombre: "saco", eq: 50000 };
  assert.equal(v.cuentaCompra(arroz, saco, 2, 380), "Son 100 kg, el kilo sale a S/ 3.80");
  assert.equal(v.cuentaCompra({ modo: "und" }, { nombre: "caja", eq: 24 }, 1, 120), "Son 24 unidades, cada unidad sale a S/ 5.00");
  assert.ok(!v.compraValida(arroz, saco, 1.5) && v.compraValida(arroz, v.empaqueSuelto(arroz), 1.5));
});
test("comparar lo que llegó", () => {
  const t = (n) => v.plural(n, "saco");
  assert.deepEqual(["", "0", "1", "2", "3"].map((x) => v.comparar(2, x, t).t), ["Por revisar", "No hay", "Falta 1 saco", "Completo", "De más: 1 saco"]);
});
test("códigos de barras", () => {
  assert.ok(v.codigoValido("4006381333931") && !v.codigoValido("4006381333932") && v.codigoValido("96385074") && v.codigoValido("036000291452"));
  assert.ok(v.codigoValido(v.generarCodigo(0.123)) && v.mismoCodigo("036000291452", "0036000291452"));
  assert.equal(v.barras("4006381333931").length, 95);
});

test("devolver parte de una venta", () => {
  // Los mismos casos que supabase/tests/operaciones.sql: 2 kg por 7.00 con 0.50 de descuento.
  const de = { items: [{ importe: 7, cantidad: 2 }], subtotal: 7, total: 6.5, devuelto: 0 };
  assert.deepEqual(v.porDevolver(de, [0.5], "efectivo", 3), { resta: 1.63, dinero: 0 });
  assert.deepEqual(v.porDevolver({ ...de, items: [{ importe: 7, cantidad: 2, devuelta: 0.5 }], devuelto: 1.63 }, [1.5], "efectivo", 1.37), { resta: 1.37, dinero: 3.5 });
  assert.deepEqual(v.porDevolver(de, [0.5], "efectivo", 0), { resta: 0, dinero: 1.7 });
  assert.deepEqual(v.porDevolver(de, [0.5], "yape", 0), { resta: 0, dinero: 1.63 });
  assert.deepEqual(v.porDevolver({ ...de, total: 5.07, subtotal: 7 }, [2], "efectivo", 0), { resta: 0, dinero: 5 });
});
test("lista entre varios: viajan diferencias y nadie pisa lo del otro", () => {
  const base = [{ id: "leche", unidad: "und", q: 2, por: ["Luis"] }, { id: "papa", unidad: "kg", q: 0.3, por: ["Luis"] }];
  const queda = [{ id: "pan", unidad: "und", q: 1 }, { id: "leche", unidad: "und", q: 3 }];
  const cambios = v.diferencias(base, queda);
  assert.deepEqual(v.aplicar(base, cambios, "Ana"), [{ id: "pan", unidad: "und", q: 1, por: ["Ana"] }, { id: "leche", unidad: "und", q: 3, por: ["Luis", "Ana"] }]);
  // Mientras tanto Luis sumó otra leche: quedan las dos.
  assert.equal(v.aplicar([{ ...base[0], q: 3 }], cambios, "Ana").find((l) => l.id === "leche").q, 4);
  assert.deepEqual(v.diferencias(base, base), []);
  assert.deepEqual(v.aplicar([], v.diferencias([], base), "Ana").map((l) => l.id), ["leche", "papa"]);
});
test("DNI o carné de extranjería", () => {
  for (const d of ["45678912", "001234567", "CE0012345678"]) assert.ok(v.documentoValido(d), d);
  for (const d of ["", "4567891", "4567891A", "ce1234567", "0012345678901"]) assert.ok(!v.documentoValido(d), d);
  assert.deepEqual(["45678912", "001234567"].map(v.tipoDocumento), ["DNI", "Carné ext."]);
});
