// Defensa en profundidad: enlaces profundos desmesurados (dependencia transitiva decode-uri-component < 0.3, GHSA-vcc3-ghjq-m6fr /
// GHSA-qr28-fpjm-wq7f: DoS al decodificar porcentajes mal formados) se descartan ANTES de que el router los analice.
// Los enlaces legítimos de la app son rutas cortas; el enlace de recuperación de contraseña (con tokens) se trata aparte y no pasa por aquí.
export const MAX_LINK_LENGTH = 2048;

export function isOversizedLink(path: string | null | undefined): boolean {
  return typeof path === 'string' && path.length > MAX_LINK_LENGTH;
}
