import Link from "next/link";

export default function NotFound() {
  return <main className="centro"><div className="t pila"><h1>Esta página no existe</h1><p className="m">Puede que el enlace haya cambiado.</p><Link href="/" className="b p">Ir a la tienda</Link></div></main>;
}
