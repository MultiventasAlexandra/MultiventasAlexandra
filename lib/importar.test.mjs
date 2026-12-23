import assert from "node:assert/strict";
import { test } from "node:test";
import { leerExcel } from "./importar.ts";

const t = (...filas) => filas.map((f) => f.join("\t")).join("\r\n");
test("pegar desde Excel", () => {
  const titulos = ["CÓDIGO", "Producto", "Categoría", "Se vende por", "Precio de venta", "Costo", "Stock", "Stock mínimo", "Precio bolsita", "Gramos bolsita"];
  const f = leerExcel(t(titulos,
    ["4006381333931", '"Cuaderno ""A4"""', "Útiles", "Unidad", "S/ 4.50", "3,2", "12", "3"],
    ["", "Papa", "", "KG", "3,5", "", "20.5", ""], ["", "Cal", "Ferretería", "kilo", "3", "", "5", "", "1.8", "500"],
    ["4.00638E+12", "Lapicero", "", "", "1"], ["", "Arróz", "", "kg", "4"], ["", "papa", "", "kg", "4"], ["", "Pan", "", "docena", "4"], ["", "Tele", "", "", "1,250"], ["", "Vela", "", "", "1", "", "1.5"], [""], ["", "Refri", "", "", "1,250.00"],
  ), [{ nombre: "Arroz", codigo: null }]);
  assert.equal(f.length, 10);
  assert.deepEqual([f[0].producto.nombre, f[0].producto.precio, f[0].producto.costo, f[0].categoria], ['Cuaderno "A4"', 4.5, 3.2, "Útiles"]);
  assert.deepEqual([f[1].producto.modo, f[1].producto.stock, f[1].categoria], ["kg", 20500, "General"]);
  assert.deepEqual([f[2].producto.modo, f[2].producto.gramosBolsita], ["kgbolsita", 500]);
  assert.match(f[3].error, /Excel cortó/); assert.ok(f[4].ya && !f[4].producto); assert.match(f[5].error, /repetido/); assert.match(f[6].error, /docena/); assert.match(f[7].error, /miles/); assert.match(f[8].error, /entero/);
  assert.equal(f[9].producto.precio, 1250);
  assert.throws(() => leerExcel("Papa\t3.5", []), /títulos/);
});
