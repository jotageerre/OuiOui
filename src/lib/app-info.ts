// Versión, build y email de soporte (lógica pura, se prueba con node --test). Nada escrito a mano:
// la versión sale de app.json (expo.version), el build del binario nativo y el email de app.json → extra.supportEmail.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function appVersionInfo(src: { version: string | null; nativeBuild: string | null; expoGo: boolean; supportEmail: unknown }) {
  const email = typeof src.supportEmail === 'string' && EMAIL.test(src.supportEmail.trim()) ? src.supportEmail.trim() : null;
  return {
    version: src.version || '—',
    build: src.nativeBuild || '—',
    expoGo: src.expoGo,
    /** null = pendiente (no se inventa un contacto) */
    supportEmail: email,
  };
}
