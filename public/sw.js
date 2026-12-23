// Solo muestra los avisos de pedidos nuevos y abre el panel al tocarlos. No guarda nada en caché.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((ventanas) => {
    const panel = ventanas.find((v) => new URL(v.url).pathname.startsWith("/dashboard"));
    return panel ? panel.focus() : self.clients.openWindow("/dashboard/pedidos");
  }));
});
