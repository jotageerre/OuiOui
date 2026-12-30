// Tipos mínimos del runtime de Deno usados por las Edge Functions, para poder
// comprobarlas con `tsc -p supabase/functions` sin instalar Deno. En Supabase
// se ejecutan con el runtime real.
declare namespace Deno {
  export const env: { get(key: string): string | undefined };
  export function serve(handler: (req: Request) => Response | Promise<Response>): void;
}
