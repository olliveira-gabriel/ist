-- =====================================================================
-- 06_seguranca.sql — credenciais de acesso e proteção das tabelas.
-- Idempotente: o servidor executa este script a cada inicialização,
-- o que também atualiza bancos criados antes desta versão.
-- =====================================================================

-- E8. Credenciais de acesso (tela de login). O modelo lógico não previa senha;
-- o e-mail do profissional passa a ser o login e deve ser único.
-- A senha nunca é gravada: só o hash scrypt com sal aleatório.
ALTER TABLE profissional ADD COLUMN IF NOT EXISTS senha_hash VARCHAR(255);
CREATE UNIQUE INDEX IF NOT EXISTS uq_profissional_email ON profissional (lower(email));

-- Row Level Security em todas as tabelas, sem políticas.
-- No Supabase, isso bloqueia o acesso direto pela API REST pública (papéis anon e
-- authenticated). O servidor da aplicação conecta como dono das tabelas e não é afetado.
-- No PostgreSQL comum e no PGlite não muda nada para o servidor.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tableowner = current_user LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;
