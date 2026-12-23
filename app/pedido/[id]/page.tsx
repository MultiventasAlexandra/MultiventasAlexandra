import type { Metadata } from "next";
import Seguimiento from "@/components/Seguimiento";

export const metadata: Metadata = { title: "Tu pedido", robots: { index: false } };

export default async function PedidoPage({ params }: { params: Promise<{ id: string }> }) {
  return <Seguimiento id={(await params).id} />;
}
