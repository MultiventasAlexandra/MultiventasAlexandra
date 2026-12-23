let audio: AudioContext | undefined;

/** Dos notas cortas. El navegador solo deja sonar si alguien ya tocó la página. */
export async function sonar() {
  try {
    audio ??= new AudioContext();
    await audio.resume();
    [880, 1175, 880, 1175].forEach((nota, i) => {
      const t = audio!.currentTime + i * 0.22, o = audio!.createOscillator(), v = audio!.createGain();
      o.frequency.value = nota;
      v.gain.setValueAtTime(0.35, t);
      v.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(v).connect(audio!.destination);
      o.start(t); o.stop(t + 0.2);
    });
  } catch { /* sin audio */ }
}

export const puedeAvisar = () => "Notification" in window && "serviceWorker" in navigator;

/** Pide permiso para avisar aunque la pestaña no esté a la vista. */
export async function activarAvisos() {
  await navigator.serviceWorker.register("/sw.js");
  return (await Notification.requestPermission()) === "granted";
}

// shortcut: avisa mientras el navegador siga abierto; con el celular bloqueado haría falta un servidor de notificaciones.
export async function avisarFuera(titulo: string) {
  if (!document.hidden || !puedeAvisar() || Notification.permission !== "granted") return;
  await (await navigator.serviceWorker.getRegistration())?.showNotification(titulo, { body: "Toca para verlo en el panel", icon: "/icono-192.png", tag: "pedido", renotify: true } as NotificationOptions);
}
