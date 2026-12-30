// =====================================================================
// OuiOui · Edge Function: generate-audio
//
// Genera UNA SOLA VEZ el MP3 de un audio con la voz de xAI (vía AI Gateway: tts_generation; la voz es el
// «modelo» de la allowlist, tts:ara) y lo guarda en el bucket
// público `audio`. Las siguientes peticiones reutilizan el archivo.
//
// kinds: 'exercise' (ejercicio de la ruta), 'legacy' (audio de lección clásica),
//        'card_word' / 'card_example' (palabra y ejemplo de una tarjeta).
//
// Seguridad / coste:
// - XAI_API_KEY es un secret del backend; nunca llega a la app (hoy no existe → «no configurado»).
// - La app solo envía { kind, id }: el TEXTO se lee de la base de datos.
// - Solo usuarios con sesión. Cada audio se genera como máximo una vez.
// - Cada llamada queda en ai_usage_events (solo metadata).
//
// Respuestas: 200 { url, cached } · 503 not_configured (la app usa la voz del dispositivo)
// =====================================================================
import { fail, preflight, reply } from '../_shared/http.ts';
import { adminClient, requestUser } from '../_shared/supabase.ts';
import { gatewayDeps, gatewayFail, requestId, runTts } from '../_shared/ai/index.ts';

const BUCKET = 'audio';
const MAX_CHARS = 2000;
const PUBLIC_PREFIX = `/storage/v1/object/public/${BUCKET}/`;

type Kind = 'exercise' | 'legacy' | 'card_word' | 'card_example';
const KINDS: Kind[] = ['exercise', 'legacy', 'card_word', 'card_example'];

interface Source {
  text: string;
  path: string;
  table: 'exercises' | 'audio_exercises' | 'vocabulary_cards';
  column: 'audio_url' | 'audio_word_url' | 'audio_example_url';
  level: string | null;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return fail('method_not_allowed');

  const admin = adminClient();
  const userId = await requestUser(req, admin);
  if (!userId) return fail('unauthorized');

  let kind: Kind;
  let id: number;
  try {
    const body = await req.json();
    kind = body?.kind;
    id = body?.id;
  } catch {
    return fail('invalid_params');
  }
  if (!KINDS.includes(kind) || !Number.isInteger(id) || id <= 0) return fail('invalid_params');

  const source = await loadSource(admin, kind, id);
  if (!source) return fail('not_found');
  if (source.text.length > MAX_CHARS) return fail('invalid_params', 'Texto demasiado largo');

  const publicUrl = admin.storage.from(BUCKET).getPublicUrl(source.path).data.publicUrl;

  // Caché: si el archivo ya existe, no se vuelve a generar
  const head = await fetch(publicUrl, { method: 'HEAD' });
  if (head.ok) {
    await admin.from(source.table).update({ [source.column]: publicUrl }).eq('id', id);
    return reply(200, { url: publicUrl, cached: true });
  }

  // AI Gateway (tts_generation): cupo, presupuesto e interruptor; sin XAI_API_KEY → no configurado
  let audio: Uint8Array;
  try {
    ({ audio } = await runTts(gatewayDeps(admin), { userId, feature: 'tts_generation', requestId: requestId('tts', kind, id) }, source.text));
  } catch (e) {
    return gatewayFail(e);
  }
  const { error: uploadError } = await admin.storage.from(BUCKET).upload(source.path, audio, { contentType: 'audio/mpeg', upsert: true });
  if (uploadError) return fail('ai_failed');
  await admin.from(source.table).update({ [source.column]: publicUrl }).eq('id', id);
  return reply(200, { url: publicUrl, cached: false });
});

// Lee el texto a sintetizar desde la base de datos. Si la fila ya apunta a un
// archivo del bucket (p. ej. a2-julie.mp3), se genera con ese mismo nombre.
async function loadSource(admin: ReturnType<typeof adminClient>, kind: Kind, id: number): Promise<Source | null> {
  if (kind === 'legacy') {
    const { data } = await admin.from('audio_exercises').select('audio_url, transcript, lessons(level)').eq('id', id).maybeSingle();
    if (!data?.transcript) return null;
    const lesson = (Array.isArray(data.lessons) ? data.lessons[0] : data.lessons) as { level?: string } | null;
    return {
      text: data.transcript, path: pathFromUrl(data.audio_url) ?? `tts/legacy-${id}.mp3`,
      table: 'audio_exercises', column: 'audio_url', level: lesson?.level ?? null,
    };
  }
  if (kind === 'card_word' || kind === 'card_example') {
    const { data } = await admin.from('vocabulary_cards').select('french, example_fr, level').eq('id', id).maybeSingle();
    if (!data) return null;
    const word = kind === 'card_word';
    return {
      text: word ? data.french : data.example_fr,
      path: `tts/card-${id}-${word ? 'word' : 'example'}.mp3`,
      table: 'vocabulary_cards', column: word ? 'audio_word_url' : 'audio_example_url', level: data.level,
    };
  }
  const { data } = await admin.from('exercises').select('audio_url, content, level').eq('id', id).maybeSingle();
  const text = (data?.content as { tts_text?: unknown } | null)?.tts_text;
  if (typeof text !== 'string' || !text.trim()) return null;
  return {
    text, path: pathFromUrl(data?.audio_url ?? null) ?? `tts/exercise-${id}.mp3`,
    table: 'exercises', column: 'audio_url', level: data?.level ?? null,
  };
}

function pathFromUrl(url: string | null): string | null {
  if (!url) return null;
  const i = url.indexOf(PUBLIC_PREFIX);
  return i >= 0 ? decodeURIComponent(url.slice(i + PUBLIC_PREFIX.length)) : null;
}
