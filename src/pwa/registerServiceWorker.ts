export type PwaUpdateCallback = (registration: ServiceWorkerRegistration) => void;

export async function registerServiceWorker(onUpdate: PwaUpdateCallback): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return null;
  try {
    const baseUrl = import.meta.env.BASE_URL;
    const registration = await navigator.serviceWorker.register(`${baseUrl}sw.js`, { scope: baseUrl });
    if (registration.waiting && navigator.serviceWorker.controller) onUpdate(registration);
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) onUpdate(registration);
      });
    });
    return registration;
  } catch (error) {
    console.error('Service Worker registration failed', error);
    return null;
  }
}

export function applyWaitingUpdate(registration: ServiceWorkerRegistration): void {
  registration.waiting?.postMessage({ type: 'SKIP_WAITING' });
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
}
