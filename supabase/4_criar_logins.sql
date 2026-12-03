-- =====================================================================
-- IST Ambiental — 4/4: logins dos profissionais (Supabase Auth)
-- Troque a senha abaixo antes de executar (mínimo de 8 caracteres).
-- Cria um login para cada profissional ativo que ainda não tem; o login é o e-mail dele.
-- Cada profissional pode trocar a própria senha depois, pelo botão "Alterar senha".
-- Alternativa manual: Authentication → Users → Add user → Create new user,
-- com o e-mail do profissional e "Auto Confirm User" marcado.
-- Gerado por scripts/gerar-supabase.js (npm run supabase:sql). Não edite à mão.
-- =====================================================================

SELECT * FROM ist.criar_logins('TROQUE-ESTA-SENHA');
