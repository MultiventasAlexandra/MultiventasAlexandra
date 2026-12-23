// Lo que se guarda en este equipo para trabajar sin internet: la última copia de los datos y las ventas por enviar.

type Almacen = "datos" | "ventas";
let base: Promise<IDBDatabase> | undefined;

function abrir() {
  base ??= new Promise<IDBDatabase>((si, no) => {
    const r = indexedDB.open("alexandra", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("datos"); r.result.createObjectStore("ventas", { keyPath: "id" }); };
    r.onsuccess = () => si(r.result);
    r.onerror = () => no(r.error);
  });
  // Si falló, la próxima vez se vuelve a intentar.
  base.catch(() => { base = undefined; });
  return base;
}

async function pedir<T>(almacen: Almacen, modo: IDBTransactionMode, que: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await abrir();
  return new Promise((si, no) => {
    const tx = db.transaction(almacen, modo, { durability: "strict" }), r = que(tx.objectStore(almacen));
    // Recién con la transacción cerrada el dato está en el disco.
    tx.oncomplete = () => si(r.result as T);
    tx.onerror = tx.onabort = () => no(tx.error ?? r.error);
  });
}

export const leer = <T>(a: Almacen, llave: string) => pedir<T | undefined>(a, "readonly", (s) => s.get(llave));
export const leerTodo = <T>(a: Almacen) => pedir<T[]>(a, "readonly", (s) => s.getAll());
export const guardarEn = (a: Almacen, valor: unknown, llave?: string) => pedir<IDBValidKey>(a, "readwrite", (s) => s.put(valor, llave));
export const borrar = (a: Almacen, llave: string) => pedir<undefined>(a, "readwrite", (s) => s.delete(llave));
