// Conexão com o Supabase. Os dois valores são públicos por natureza (ficam no navegador);
// a proteção dos dados está no login (Supabase Auth) e nas permissões da função ist_api.
// Vazio = servidor local (npm start), que imita o Supabase no mesmo endereço da página.
// No GitHub Pages, o workflow .github/workflows/pages.yml grava aqui os valores do projeto.
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = 'local';
