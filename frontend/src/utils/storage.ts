import { Platform } from 'quasar';

export function requireBrowserStorage(): void {
    // Quasar uses no-op storage methods in browsers with storage disabled.
    if (typeof window !== 'undefined' && !Platform.has.webStorage) {
        throw new Error('Browser storage is unavailable');
    }
}
