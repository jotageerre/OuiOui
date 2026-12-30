// «Exportar mis datos»: el servidor devuelve SOLO lo del alumno que llama (RPC export_my_data, sin secretos), se guarda
// un JSON en la caché del móvil y se abre el menú del sistema para guardarlo o compartirlo.
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { track } from './analytics';
import { supabase } from './supabase';

export async function exportMyData(): Promise<'shared' | 'unavailable'> {
  const { data, error } = await supabase.rpc('export_my_data');
  if (error) throw new Error(error.message);
  const day = new Date().toISOString().slice(0, 10);
  const file = new File(Paths.cache, `ouioui-mis-datos-${day}.json`);
  if (!file.exists) file.create();
  file.write(JSON.stringify(data, null, 2));   // sustituye el contenido de una exportación anterior del mismo día
  track('data_exported');
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'OuiOui', UTI: 'public.json' });
  return 'shared';
}
