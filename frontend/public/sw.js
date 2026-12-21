/* eslint-disable */
/**
 * Service worker notifikasi PINTAS.
 *
 * Tugasnya satu: menampilkan notifikasi native browser saat backend mengirim
 * pesan Web Push. Service worker ini juga menerima klik notifikasi dan
 * membuka halaman yang terkait.
 */

self.addEventListener("install", () => {
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch (error) {
    data = { title: "Notifikasi", body: event.data ? event.data.text() : "" }
  }

  const title = data.title || "Notifikasi"
  const options = {
    body: data.body || "",
    icon: "/logo-baru.svg",
    badge: "/logo-baru.svg",
    tag: data.tag || "pintas-notifikasi",
    data: { link: data.link || "/" },
  }

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      const visible = clientList.filter((client) => client.visibilityState === "visible")

      // Tab yang sedang terbuka ditangani aplikasi sendiri (toast + nada
      // dering), jadi notifikasi native tidak perlu muncul lagi di sini.
      if (visible.length > 0) {
        return Promise.all(
          visible.map((client) =>
            client.postMessage({
              type: "pintas-notification",
              notification_id: data.notification_id || null,
              title: title,
              body: data.body || "",
              link: data.link || "/",
            }),
          ),
        )
      }

      return self.registration.showNotification(title, options)
    }),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const link = (event.notification.data && event.notification.data.link) || "/"

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      // Fokus tab yang sudah terbuka di origin yang sama bila ada.
      for (const client of clientList) {
        if (client.url === link && "focus" in client) {
          return client.focus()
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(link)
      }
      return undefined
    }),
  )
})
