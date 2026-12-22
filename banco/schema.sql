-- =====================================================================
-- Sistema de Gestão Administrativa · CGB
-- Estrutura do banco (PostgreSQL / Neon)
--
-- Pode rodar quantas vezes quiser: só cria o que ainda não existe.
-- Rodar com:  npm run db:schema
-- =====================================================================

-- ---------- Bases operacionais (BCB, STI, PDT, PDS, ITM, BDC)
create table if not exists bases (
  sigla text primary key,
  nome  text not null
);

-- ---------- Gestores (coordenadores e gestores de indiretos): chave curta → nome completo
create table if not exists gestores (
  chave text primary key,
  nome  text not null
);

-- ---------- Colaboradores (cadastro do RM / TOTVS)
-- Só o necessário: sem CPF, RG, endereço ou telefone.
create table if not exists colaboradores (
  chapa         text primary key,
  nome          text not null,
  funcao        text,
  base          text references bases (sigla),
  centro_custo  text,
  sexo          char(1) check (sexo in ('M', 'F')),
  sexo_origem   text check (sexo_origem in ('cadastro', 'dp', 'deduzido')),
  ativo         boolean not null default true,
  atualizado_em timestamptz not null default now()
);

-- ---------- Equipes (base-resumo do Gerenciador de Equipes)
-- Define quem vê quem: supervisor e coordenador de cada colaborador.
create table if not exists equipes (
  chapa         text primary key references colaboradores (chapa) on delete cascade,
  setor         text,
  equipe        text,
  tipo_equipe   text,
  supervisor    text,          -- chave do supervisor (ex.: LUIS FILIPE)
  coordenador   text,          -- chave do coordenador/gestor (ex.: AFONSO)
  atualizado_em timestamptz not null default now()
);
create index if not exists equipes_supervisor_idx  on equipes (supervisor);
create index if not exists equipes_coordenador_idx on equipes (coordenador);

-- ---------- Usuários do sistema (login por usuário e senha; não usa e-mail)
create table if not exists usuarios (
  id                uuid primary key default gen_random_uuid(),
  usuario           text,          -- nome de login (minúsculo, ex.: joao.silva)
  email             text unique,   -- opcional, não é usado no login
  nome              text not null,
  perfil            text check (perfil in ('supervisor', 'coordenador', 'dp')),   -- papel no módulo Gestão Administrativa (vazio = sem acesso a ele)
  chave_pessoa      text,          -- chave em equipes.supervisor ou equipes.coordenador
  senha_hash        text,          -- scrypt, nunca a senha em texto
  trocar_senha      boolean not null default true,   -- obriga trocar a senha no próximo acesso
  tentativas_falhas integer not null default 0,
  bloqueado_ate     timestamptz,   -- bloqueio temporário após várias senhas erradas
  ultimo_acesso     timestamptz,
  ativo             boolean not null default true,
  criado_em         timestamptz not null default now()
);
-- (para bancos criados antes do login: acrescenta o que falta)
alter table usuarios alter column email drop not null;
alter table usuarios add column if not exists usuario text;
alter table usuarios add column if not exists senha_hash text;
alter table usuarios add column if not exists trocar_senha boolean not null default true;
alter table usuarios add column if not exists tentativas_falhas integer not null default 0;
alter table usuarios add column if not exists bloqueado_ate timestamptz;
alter table usuarios add column if not exists ultimo_acesso timestamptz;
-- usuário excluído que já participou de alguma medida: some da lista e o login fica livre; o histórico continua apontando para ele
alter table usuarios add column if not exists excluido_em timestamptz;
-- Acessos por módulo (nov/2026): administrador tem controle total; cada módulo tem o seu nível
--   Gestão Administrativa: usuarios.perfil (supervisor/coordenador = usuário; dp = gestor)
--   Contratações:          usuarios.contratacoes (usuario = solicitante; gestor = Recrutamento)
alter table usuarios add column if not exists admin boolean not null default false;
alter table usuarios add column if not exists contratacoes text;
alter table usuarios alter column perfil drop not null;
alter table usuarios drop constraint if exists usuarios_perfil_check;
alter table usuarios add constraint usuarios_perfil_check check (perfil is null or perfil in ('supervisor', 'coordenador', 'dp'));
alter table usuarios drop constraint if exists usuarios_contratacoes_check;
alter table usuarios add constraint usuarios_contratacoes_check check (contratacoes is null or contratacoes in ('usuario', 'gestor'));
create unique index if not exists usuarios_usuario_idx on usuarios (usuario);

-- ---------- Sessões de login (o navegador guarda só um código; aqui fica o hash dele)
create table if not exists sessoes (
  token_hash text primary key,
  usuario_id uuid not null references usuarios (id) on delete cascade,
  criada_em  timestamptz not null default now(),
  expira_em  timestamptz not null,
  ip         text,
  agente     text
);
create index if not exists sessoes_usuario_idx on sessoes (usuario_id);

-- ---------- Anexo I da Política de Consequências (PG.001.SGI 019)
create table if not exists desvios (
  item                integer primary key,
  descricao           text not null,
  nivel               text not null check (nivel in ('Leve', 'Média', 'Grave', 'Gravíssima')),
  medida_padrao       text not null,
  medida_reincidencia text not null,
  alinea_sugerida     char(1) not null
);

-- ---------- Modelos de texto do fato
create table if not exists modelos_texto_fato (
  categoria       text primary key,
  rotulo          text not null,
  item            integer references desvios (item),
  alinea          char(1),
  texto_modelo    text not null,
  documentos_base integer
);

-- ---------- Municípios do Maranhão (lista da cidade da ocorrência)
create table if not exists municipios (
  nome text primary key
);

-- ---------- Frota ativa
create table if not exists frota (
  placa         text primary key,
  modelo        text,
  tipo          text,
  base          text,
  prefixo       text,
  ativo         boolean not null default true,
  atualizado_em timestamptz not null default now()
);

-- ---------- Medidas disciplinares
-- origem = 'sistema' → criada no site (conta para sugestão e reincidência)
-- origem = 'planilha' ou 'ponto' → histórico antigo importado (só consulta)
create table if not exists medidas (
  id                    bigint generated always as identity primary key,
  codigo                text generated always as ('MD-' || lpad(id::text, 4, '0')) stored,
  colaborador_chapa     text not null references colaboradores (chapa),
  data_ocorrido         date not null,
  desvios               integer[] not null default '{}',   -- itens do Anexo I marcados
  desvio_principal      integer references desvios (item),  -- o mais grave (5.2)
  item_texto            text,                               -- histórico antigo: item escrito à mão (ex.: "10 ou 26")
  cidade                text,
  ponto_referencia      text,
  placa                 text,
  relato                text,
  texto_fato            text,
  origem_texto          text check (origem_texto in ('ia', 'modelo', 'relato')),
  medida_sugerida       text,
  medida                text not null,
  medida_aprovada       text,
  alinea                char(1),
  dias                  integer check (dias between 1 and 30),
  inicio_suspensao      date,
  modelo_doc            text not null default 'padrao' check (modelo_doc in ('padrao', 'pm')),
  datas_ponto_manual    date[],
  tratamento_sexo       char(1) check (tratamento_sexo in ('M', 'F')),
  status                text not null check (status in
                          ('coord', 'dp', 'aplicacao', 'conferencia', 'concluida', 'recusada', 'cancelada')),
  status_antes          text,                               -- status de quando foi cancelada
  solicitante_perfil    text not null default 'supervisor' check (solicitante_perfil in ('supervisor', 'coordenador', 'dp')),
  solicitante_id        uuid references usuarios (id),
  motivo_recusa         text,
  motivo_cancelamento   text,
  cancelado_em          timestamptz,
  cancelado_por         text,
  recusa_assinatura     boolean not null default false,     -- colaborador recusou, 2 testemunhas (5.4)
  doc_assinado_pendente boolean not null default false,
  conta_reincidencia    boolean not null default true,      -- false para reorientação
  origem                text not null default 'sistema' check (origem in ('sistema', 'planilha', 'ponto')),
  exemplo               boolean not null default false,     -- dados de teste
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now()
);
create index if not exists medidas_colab_data_idx on medidas (colaborador_chapa, data_ocorrido desc);
create index if not exists medidas_status_idx     on medidas (status);
create index if not exists medidas_desvios_idx    on medidas using gin (desvios);
create index if not exists medidas_origem_idx     on medidas (origem);

-- atualizado_em automático
create or replace function tocar_atualizado_em() returns trigger language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists medidas_atualizado_em on medidas;
create trigger medidas_atualizado_em before update on medidas
  for each row execute function tocar_atualizado_em();

-- ---------- Histórico de cada medida (só inserção: nunca editar nem apagar)
-- Solicitações do sistema: o registro completo que a tela usa (relato, texto, histórico, fotos, imagens do documento).
-- As colunas acima são preenchidas a partir dele, para consultas e indicadores.
alter table medidas add column if not exists dados jsonb;
create index if not exists medidas_sistema_idx on medidas (status) where origem = 'sistema';

create table if not exists medidas_historico (
  id           bigint generated always as identity primary key,
  medida_id    bigint not null references medidas (id),
  quando       timestamptz not null default now(),
  usuario_id   uuid references usuarios (id),
  usuario_nome text,
  perfil       text,
  acao         text not null
);
create index if not exists medidas_historico_medida_idx on medidas_historico (medida_id, quando);

create or replace function bloquear_alteracao_historico() returns trigger language plpgsql as $$
begin
  raise exception 'O histórico das medidas não pode ser alterado nem apagado.';
end $$;
drop trigger if exists medidas_historico_somente_insercao on medidas_historico;
create trigger medidas_historico_somente_insercao before update or delete on medidas_historico
  for each row execute function bloquear_alteracao_historico();

-- ---------- Arquivos de cada medida (o arquivo em si fica no Vercel Blob)
create table if not exists medidas_arquivos (
  id            bigint generated always as identity primary key,
  medida_id     bigint not null references medidas (id),
  tipo          text not null check (tipo in ('foto', 'evidencia', 'documento', 'assinado')),
  url           text not null,
  nome_arquivo  text,
  posicao       text check (posicao in ('apos_fato', 'antes_assinatura', 'anexo')),
  legenda       text,
  ordem         integer not null default 0,
  enviado_por   uuid references usuarios (id),
  criado_em     timestamptz not null default now()
);
create index if not exists medidas_arquivos_medida_idx on medidas_arquivos (medida_id);

-- ---------- Módulo Contratações (recrutamento e seleção) ----------
-- Os documentos têm o mesmo formato do site de Contratações original (candidatos, vagas, rm, config, talentos, talentosEd),
-- guardados como JSON. As regras de quem lê e escreve cada coisa ficam na API (api/ct-docs.js), por nível de acesso.
create sequence if not exists ct_versao_seq;
create table if not exists ct_docs (
  colecao          text not null check (colecao in ('candidatos', 'vagas', 'rm', 'config', 'talentos', 'talentosEd')),
  id               text not null,
  dados            jsonb not null,
  solicitante_norm text,                                   -- candidatos e vagas: nome do solicitante sem acento, em maiúsculas (filtro do usuário fim)
  criado_por       uuid references usuarios (id),
  atualizado_por   uuid references usuarios (id),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  removido         boolean not null default false,          -- nada é apagado: "remover" só esconde
  versao           bigint not null default nextval('ct_versao_seq'),   -- cresce a cada gravação: a tela busca só o que mudou
  primary key (colecao, id)
);
create index if not exists ct_docs_versao_idx on ct_docs (colecao, versao);

-- Arquivos do módulo: currículos, certificados, documentos e RPs assinadas
create table if not exists ct_arquivos (
  id          uuid primary key default gen_random_uuid(),
  nome        text,
  tipo        text not null,
  tamanho     integer not null,
  conteudo    bytea not null,
  enviado_por uuid references usuarios (id),
  criado_em   timestamptz not null default now()
);
-- id que o arquivo tinha no site antigo (importação): evita guardar o mesmo arquivo duas vezes
alter table ct_arquivos add column if not exists origem_id text;
create unique index if not exists ct_arquivos_origem_idx on ct_arquivos (origem_id) where origem_id is not null;

-- Registro de quem gravou o quê (sem o conteúdo, só o rastro). Só aceita inserção.
create table if not exists ct_log (
  id           bigint generated always as identity primary key,
  quando       timestamptz not null default now(),
  usuario_id   uuid references usuarios (id),
  usuario_nome text,
  colecao      text not null,
  doc_id       text not null,
  acao         text not null
);
create index if not exists ct_log_doc_idx on ct_log (colecao, doc_id);
create or replace function bloquear_alteracao_ct_log() returns trigger language plpgsql as $$
begin raise exception 'O registro do módulo Contratações não pode ser alterado nem apagado.'; end $$;
drop trigger if exists ct_log_somente_insercao on ct_log;
create trigger ct_log_somente_insercao before update or delete on ct_log
  for each row execute function bloquear_alteracao_ct_log();

-- ---------- Módulo Horas Extras (nov/2026, ambiente de testes)
-- Acesso: usuarios.horas_extras (usuario = só analisa; gestor = também carrega a base). O administrador NÃO ganha acesso sozinho.
alter table usuarios add column if not exists horas_extras text;
alter table usuarios drop constraint if exists usuarios_horas_extras_check;
alter table usuarios add constraint usuarios_horas_extras_check check (horas_extras is null or horas_extras in ('usuario', 'gestor'));

-- Controle de Folgas com liberação própria (dez/2026). Quem tem Medidas Disciplinares continua entrando pelo papel de lá.
-- usuario = lança e programa folgas; gestor = também muda a escala e cadastra na regra (como o DP)
alter table usuarios add column if not exists folgas text;
alter table usuarios drop constraint if exists usuarios_folgas_check;
alter table usuarios add constraint usuarios_folgas_check check (folgas is null or folgas in ('usuario', 'gestor'));

-- Cada arquivo enviado: quem enviou, quando e o que mudou no banco
create table if not exists he_cargas (
  id           bigserial primary key,
  tipo         text not null check (tipo in ('batidas', 'cadastro')),
  arquivo      text,
  usuario_id   uuid references usuarios (id),
  usuario_nome text,
  iniciada_em  timestamptz not null default now(),
  concluida_em timestamptz,
  linhas       integer not null default 0,
  novas        integer not null default 0,
  alteradas    integer not null default 0,
  iguais       integer not null default 0,
  periodo_ini  date,
  periodo_fim  date
);

-- Uma linha por colaborador e dia. Minutos desde 00:00 (batidas, previsto, HTRAB, HBASE e as colunas EXTRA).
-- Linha que não vem num arquivo novo é mantida; linha que vem diferente é atualizada e o antes/depois vai para he_ajustes.
create table if not exists he_batidas (
  chapa         text not null,
  data          date not null,
  nome          text,
  funcao        text,
  batidas       jsonb not null default '[]',
  previsto      jsonb not null default '[0,0,0,0]',
  htrab         integer,
  hbase         integer,
  x_ent         integer not null default 0,   -- EXTRA ENTRADA   (4 batidas)
  x_alm         integer not null default 0,   -- EXTRA ALMOÇO    (4 batidas)
  x_sai         integer not null default 0,   -- EXTRA SAIDA     (4 batidas)
  x_ent2        integer not null default 0,   -- EXTRA ENTRADA2  (2 batidas)
  x_sai2        integer not null default 0,   -- EXTRA SAIDA2    (2 batidas)
  hash          text not null,
  carga_id      bigint references he_cargas (id),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (chapa, data)
);
create index if not exists he_batidas_data_idx on he_batidas (data);

-- Histórico dos ajustes: o que era e o que passou a ser, por carga
create table if not exists he_ajustes (
  id       bigserial primary key,
  carga_id bigint references he_cargas (id),
  chapa    text not null,
  data     date not null,
  campos   text[] not null default '{}',
  antes    jsonb not null,
  depois   jsonb not null,
  em       timestamptz not null default now()
);
create index if not exists he_ajustes_chave_idx on he_ajustes (chapa, data);
create index if not exists he_ajustes_carga_idx on he_ajustes (carga_id);
create or replace function bloquear_alteracao_he_ajustes() returns trigger language plpgsql as $$
begin raise exception 'O histórico de ajustes de Horas Extras não pode ser alterado nem apagado.'; end $$;
drop trigger if exists he_ajustes_somente_insercao on he_ajustes;
create trigger he_ajustes_somente_insercao before update or delete on he_ajustes
  for each row execute function bloquear_alteracao_he_ajustes();

-- Filiação (supervisor, coordenador, base...) vinda da planilha de cadastro; chapa ausente numa carga nova é mantida
create table if not exists he_cadastro (
  chapa         text primary key,
  grupo         text,
  base          text,
  setor         text,
  coord         text,
  sup           text,
  eq            text,
  teq           text,
  tf            text,
  carga_id      bigint references he_cargas (id),
  atualizado_em timestamptz not null default now()
);

-- ============================================================
-- Módulo Horas Extras: banco de horas (um fechamento por período) e premissas
-- ============================================================
-- A carga passa a aceitar também o banco de horas e as premissas
alter table he_cargas drop constraint if exists he_cargas_tipo_check;
alter table he_cargas add constraint he_cargas_tipo_check check (tipo in ('batidas', 'cadastro', 'banco', 'premissas', 'bancodin'));

-- Fechamento do banco de horas por chapa e centro de custo. periodo = data de fechamento. Tempos em minutos (o saldo pode ser negativo).
create table if not exists he_banco (
  periodo       date   not null,
  chapa         text   not null,
  codccusto     text   not null default '',
  ccusto        text,
  nome          text,
  secao         text,
  funcao        text,
  perc_rat      numeric(6,2),
  extra_ant     integer, falta_ant integer, atraso_ant integer, saldo_ant integer,
  extra_atu     integer, falta_atu integer, atraso_atu integer, saldo integer,
  hash          text   not null,
  carga_id      bigint references he_cargas (id),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (periodo, chapa, codccusto)
);
create index if not exists he_banco_chapa_idx on he_banco (chapa);

-- Premissas: centro de custo → processo, seção → base (mesmas da planilha de controle)
create table if not exists he_premissas (
  tipo          text not null check (tipo in ('processo', 'base')),
  chave         text not null,
  valor         text not null,
  carga_id      bigint references he_cargas (id),
  atualizado_em timestamptz not null default now(),
  primary key (tipo, chave)
);

-- Parâmetros do módulo: horas extras aceitas por dia e dias úteis do período
create table if not exists he_config (
  chave text primary key,
  valor text not null
);
insert into he_config (chave, valor) values ('he_dia_horas', '2'), ('dias_periodo', '5.5') on conflict (chave) do nothing;

-- Histórico das correções do banco de horas: o que era e o que passou a ser (não aceita alteração nem exclusão)
create table if not exists he_banco_ajustes (
  id        bigserial primary key,
  carga_id  bigint references he_cargas (id),
  periodo   date not null,
  chapa     text not null,
  codccusto text not null default '',
  campos    text[] not null default '{}',
  antes     jsonb not null,
  depois    jsonb not null,
  em        timestamptz not null default now()
);
create index if not exists he_banco_ajustes_chapa_idx on he_banco_ajustes (chapa, periodo);
drop trigger if exists he_banco_ajustes_somente_insercao on he_banco_ajustes;
create trigger he_banco_ajustes_somente_insercao before update or delete on he_banco_ajustes
  for each row execute function bloquear_alteracao_he_ajustes();

-- Cadastro: vínculos editados à mão na tela ficam protegidos (a carga do base-resumo não os sobrescreve) e cada edição é registrada
alter table he_cadastro add column if not exists manual boolean not null default false;
alter table he_cadastro add column if not exists editado_em timestamptz;
alter table he_cadastro add column if not exists editado_por text;
create table if not exists he_cadastro_log (
  id       bigserial primary key,
  chapa    text not null,
  usuario  text,
  campos   text[] not null default '{}',
  antes    jsonb not null,
  depois   jsonb not null,
  em       timestamptz not null default now()
);
drop trigger if exists he_cadastro_log_somente_insercao on he_cadastro_log;
create trigger he_cadastro_log_somente_insercao before update or delete on he_cadastro_log
  for each row execute function bloquear_alteracao_he_ajustes();

-- Banco dinâmica: a posição do banco de horas por colaborador (estrutura da aba "Banco Dinâmica" da planilha de controle), uma por data de referência.
-- Tempos em minutos. Reenviar a mesma data atualiza onde mudou (a correção fica em he_banco_ajustes, com codccusto 'DIN').
alter table he_cargas drop constraint if exists he_cargas_tipo_check;
alter table he_cargas add constraint he_cargas_tipo_check check (tipo in ('batidas', 'cadastro', 'banco', 'premissas', 'bancodin'));
create table if not exists he_banco_din (
  referencia    date not null,
  chapa         text not null,
  nome          text,
  funcao        text,
  ant_real      integer not null default 0,   -- período anterior: horas realizadas (extras)
  ant_atr       integer not null default 0,   -- período anterior: atrasos (faltas + atrasos)
  ant_saldo     integer not null default 0,
  atu_real      integer not null default 0,   -- período atual
  atu_atr       integer not null default 0,
  atu_saldo     integer not null default 0,
  positivas     integer not null default 0,   -- horas positivas (dois períodos)
  negativas     integer not null default 0,   -- horas negativas (dois períodos)
  hash          text not null,
  carga_id      bigint references he_cargas (id),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (referencia, chapa)
);

-- ---------- Pedidos de acesso (auto-cadastro, dez/2026)
-- A própria pessoa pede o acesso (tela de login); fica pendente (ativo = false) até o administrador aprovar e definir o nível em cada ambiente.
alter table usuarios add column if not exists matricula text;
alter table usuarios add column if not exists setor text;
alter table usuarios add column if not exists pendente boolean not null default false;
alter table usuarios add column if not exists solicitado_em timestamptz;
-- Só para limitar quantos pedidos saem do mesmo computador por hora (guarda o IP e a hora, nada mais)
create table if not exists pedidos_acesso (
  id        bigserial primary key,
  ip        text not null,
  criado_em timestamptz not null default now()
);
create index if not exists pedidos_acesso_ip_idx on pedidos_acesso (ip, criado_em);

-- ---------- Central Administrativa (nov/2026): 4 ambientes ----------
-- Financeiro (hospedagem, alimentação, locação, produtividade), Patrimônio, Atendimento (Fale Conosco) e Tecnologia (TI).
-- Acesso por área: usuario = consulta; gestor = lança e atualiza. O administrador é gestor nas quatro.
alter table usuarios add column if not exists ca_financeiro text;
alter table usuarios add column if not exists ca_patrimonio text;
alter table usuarios add column if not exists ca_atendimento text;
alter table usuarios add column if not exists ca_ti text;
-- ver só o Custos, sem o restante do Financeiro
alter table usuarios add column if not exists ca_custos text check (ca_custos is null or ca_custos = 'usuario');
alter table usuarios drop constraint if exists usuarios_ca_check;
alter table usuarios add constraint usuarios_ca_check check (
  (ca_financeiro is null or ca_financeiro in ('usuario', 'gestor')) and (ca_patrimonio is null or ca_patrimonio in ('usuario', 'gestor')) and
  (ca_atendimento is null or ca_atendimento in ('usuario', 'gestor')) and (ca_ti is null or ca_ti in ('usuario', 'gestor')));
-- Produtividade da equipe (dentro do Financeiro): só o administrador e quem tiver esta chave ligada em Usuários
alter table usuarios add column if not exists ca_eqp boolean not null default false;
-- Banco de atualizações (hospedagem, alimentação e contas a pagar): só o administrador e quem tem esta chave
alter table usuarios add column if not exists ca_upd boolean not null default false;

-- Dados de cada área (o que antes ficava dentro do arquivo da Central), em JSON comprimido (gzip).
-- Gravado por "npm run central:banco". O site busca por /api/ca-carga, só a área liberada para a pessoa.
create table if not exists ca_carga (
  area          text primary key check (area in ('financeiro', 'patrimonio', 'atendimento', 'ti', 'admin')),
  conteudo      bytea not null,
  gerado        text,
  atualizado_em timestamptz not null default now()
);

-- Lançamentos feitos no site (mesmo formato do Artifact: coleção + id + JSON). Regras de acesso em api/_lib/ca.js.
create table if not exists ca_docs (
  colecao        text not null,
  id             text not null,
  dados          jsonb not null,
  atualizado_por uuid references usuarios (id),
  atualizado_em  timestamptz not null default now(),
  primary key (colecao, id)
);

-- Arquivos anexados (PDF/XML das notas do Setor de TI)
create table if not exists ca_arquivos (
  id          uuid primary key default gen_random_uuid(),
  nome        text,
  tipo        text not null,
  tamanho     integer not null,
  conteudo    bytea not null,
  enviado_por uuid references usuarios (id),
  criado_em   timestamptz not null default now()
);

-- ---------- Gestão de usuários: administrador principal, suspensão, perfis de acesso, permissões por pessoa e auditoria
-- Tudo aqui é acréscimo: nenhuma coluna ou regra anterior muda. Pode rodar de novo sem problema.
-- Perfis personalizados (conjuntos de permissões "modulo.acao" que somam ao nível que a pessoa já tem em cada módulo)
create table if not exists perfis_acesso (
  chave         text primary key,
  nome          text not null,
  descricao     text,
  permissoes    jsonb not null default '[]'::jsonb,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table usuarios add column if not exists principal boolean not null default false;   -- administrador principal (no máximo um)
create unique index if not exists usuarios_principal_idx on usuarios (principal) where principal;
alter table usuarios add column if not exists suspenso boolean not null default false;
alter table usuarios add column if not exists suspenso_em timestamptz;
alter table usuarios add column if not exists suspenso_ate timestamptz;   -- vazio = até o administrador reativar
alter table usuarios add column if not exists suspenso_motivo text;
alter table usuarios add column if not exists perfil_acesso text references perfis_acesso (chave) on update cascade;
-- Exceções por pessoa: "permitir" soma ao que ela já tem; "negar" tira. Valem por cima do nível e do perfil.
create table if not exists usuario_permissoes (
  usuario_id uuid not null references usuarios (id) on delete cascade,
  permissao  text not null,
  efeito     text not null check (efeito in ('permitir', 'negar')),
  por        uuid references usuarios (id),
  em         timestamptz not null default now(),
  primary key (usuario_id, permissao)
);
-- Auditoria da administração: quem fez, quando, o quê e o que mudou. Não aceita alteração nem exclusão.
create table if not exists auditoria (
  id          bigint generated always as identity primary key,
  em          timestamptz not null default now(),
  ator_id     uuid,
  ator_nome   text,
  ator_usuario text,
  acao        text not null,
  alvo_tipo   text,
  alvo_id     text,
  alvo_nome   text,
  antes       jsonb,
  depois      jsonb,
  detalhe     text,
  ip          text,
  agente      text
);
create index if not exists auditoria_em_idx on auditoria (em desc);
create index if not exists auditoria_alvo_idx on auditoria (alvo_id, em desc);
-- Histórico de acessos: entradas, saídas, senhas erradas e bloqueios
create table if not exists acessos_log (
  id         bigint generated always as identity primary key,
  em         timestamptz not null default now(),
  usuario_id uuid,
  usuario    text,
  evento     text not null,
  ip         text,
  agente     text
);
create index if not exists acessos_log_em_idx on acessos_log (em desc);
create index if not exists acessos_log_usuario_idx on acessos_log (usuario_id, em desc);
create or replace function bloquear_alteracao_auditoria() returns trigger language plpgsql as $$
begin
  raise exception 'O registro de auditoria não pode ser alterado nem apagado.';
end $$;
drop trigger if exists auditoria_somente_insercao on auditoria;
create trigger auditoria_somente_insercao before update or delete on auditoria
  for each row execute function bloquear_alteracao_auditoria();
drop trigger if exists acessos_log_somente_insercao on acessos_log;
create trigger acessos_log_somente_insercao before update or delete on acessos_log
  for each row execute function bloquear_alteracao_auditoria();

-- ---------- Auditoria e Testes: registro dos testes do site (só o administrador). Nada é apagado; o histórico não aceita alteração.
create table if not exists testes_itens (
  id            bigint generated always as identity primary key,
  codigo        text unique,                       -- só os que vieram prontos da auditoria (evita importar duas vezes)
  modulo        text not null,
  indicador     text not null default '',
  item          text not null,
  esperado      text not null default '',
  obtido        text not null default '',
  status        text not null default 'pendente' check (status in ('aprovado', 'reprovado', 'pendente', 'na')),
  problema      text not null default '',
  correcao      text not null default '',
  evidencia     text not null default '',
  responsavel   text not null default '',
  data_teste    date,
  versao        int not null default 1,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  atualizado_por_nome text
);
create table if not exists testes_log (
  id           bigint generated always as identity primary key,
  item_id      bigint not null references testes_itens (id),
  em           timestamptz not null default now(),
  usuario_id   uuid,
  usuario_nome text,
  acao         text not null,
  antes        jsonb,
  depois       jsonb
);
create index if not exists testes_log_item_idx on testes_log (item_id, id desc);
drop trigger if exists testes_log_somente_insercao on testes_log;
create trigger testes_log_somente_insercao before update or delete on testes_log
  for each row execute function bloquear_alteracao_auditoria();

-- ---------- Controle de Baixada (dez/2026)
-- Baixada = folga depois de um ciclo de dias corridos (padrão 60 trabalhados → 7 de folga; pode haver escala individual).
-- Colaborador, função, base, supervisor e coordenador vêm do cadastro que já existe (colaboradores + equipes): aqui fica só o que falta.
-- Status, vencimento, dias e ação NÃO são gravados: são calculados a cada leitura (api/_lib/baixada.js).
-- Tudo aqui é acréscimo; pode rodar de novo sem problema. Só este bloco: npm run db:baixada
create table if not exists bx_parametros (
  id              int primary key default 1 check (id = 1),
  ciclo_padrao    int not null default 60 check (ciclo_padrao between 1 and 365),
  folga_padrao    int not null default 7  check (folga_padrao between 1 and 365),
  limite_critico  int not null default 15 check (limite_critico between 0 and 365),
  limite_atencao  int not null default 30 check (limite_atencao between 0 and 365),
  limite_planejar int not null default 45 check (limite_planejar between 0 and 365),
  atualizado_por  text,
  atualizado_em   timestamptz not null default now()
);
insert into bx_parametros (id) values (1) on conflict (id) do nothing;

-- Escala individual e início do 1º ciclo (só de quem tem; os demais usam o padrão)
create table if not exists bx_colaborador (
  chapa             text primary key references colaboradores (chapa) on delete cascade,
  data_inicio_ciclo date,
  ciclo_dias        int check (ciclo_dias between 1 and 365),
  folga_dias        int check (folga_dias between 1 and 365),
  obs               text,
  atualizado_por    text,
  atualizado_em     timestamptz not null default now()
);

-- Uma linha por baixada realizada. Retorno vazio = está de folga e a volta ainda não foi confirmada.
create table if not exists bx_historico (
  id             bigint generated always as identity primary key,
  chapa          text not null references colaboradores (chapa) on delete cascade,
  data_saida     date not null,
  data_retorno   date,
  obs            text,
  criado_por     text,
  criado_em      timestamptz not null default now(),
  atualizado_por text,
  atualizado_em  timestamptz,
  check (data_retorno is null or data_retorno >= data_saida)
);
create index if not exists bx_historico_chapa_idx on bx_historico (chapa, data_saida);

-- Programação da próxima saída: no máximo uma ativa por colaborador
create table if not exists bx_programacao (
  id             bigint generated always as identity primary key,
  chapa          text not null references colaboradores (chapa) on delete cascade,
  data_saida     date not null,
  status         text not null default 'ativa' check (status in ('ativa', 'realizada', 'cancelada')),
  obs            text,
  historico_id   bigint references bx_historico (id) on delete set null,
  criado_por     text,
  criado_em      timestamptz not null default now(),
  atualizado_por text,
  atualizado_em  timestamptz
);
create unique index if not exists bx_programacao_ativa_idx on bx_programacao (chapa) where status = 'ativa';

-- Quem criou, alterou ou excluiu histórico, programação, escala e parâmetros. Não aceita alteração nem exclusão.
create table if not exists bx_log (
  id         bigint generated always as identity primary key,
  em         timestamptz not null default now(),
  usuario_id uuid,
  usuario    text,
  acao       text not null,
  chapa      text,
  alvo_id    text,
  antes      jsonb,
  depois     jsonb
);
create index if not exists bx_log_chapa_idx on bx_log (chapa, em desc);
drop trigger if exists bx_log_somente_insercao on bx_log;
create trigger bx_log_somente_insercao before update or delete on bx_log
  for each row execute function bloquear_alteracao_auditoria();

-- Ligação de cada supervisor/coordenador à equipe dele. Sem uso desde 04/12/2026 (o usuário decidiu: sem restrição por equipe); fica vazia.
create table if not exists bx_vinculo (
  usuario_id uuid primary key references usuarios (id) on delete cascade,
  chave      text not null,
  por        text,
  em         timestamptz not null default now()
);

-- ---------- Painel gerencial (dez/2026)
-- Quem vê o painel gerencial e de quem (escolhido pelo administrador em Usuários):
--   ger_papel  supervisor | coordenador | gerente (gerente vê tudo; vazio = sem painel). Quem tem o Financeiro e o administrador veem tudo.
--   ger_nomes  como o nome da pessoa aparece nos lançamentos de hospedagem (solicitante/autorizador)
--   ger_equipe chave da pessoa na tabela equipes (coluna supervisor ou coordenador), para os moradores dos alojamentos
alter table usuarios add column if not exists ger_papel text;
alter table usuarios add column if not exists ger_nomes text[];
alter table usuarios add column if not exists ger_equipe text;
alter table usuarios drop constraint if exists usuarios_ger_check;
alter table usuarios add constraint usuarios_ger_check check (ger_papel is null or ger_papel in ('supervisor', 'coordenador', 'gerente'));

-- ---------- Controle de Jornada (dez/2026)
-- Escalas de 42h do Termo Aditivo à CCT 2026: a tela site/jornada.html guarda empregados, ciclos, feriados, ajustes, batidas e banco de horas
-- como documentos JSON por coleção (emps, cic, fer, aj, bh, pt). Tudo é acréscimo; pode rodar de novo. Só este bloco: npm run db:jornada
create table if not exists jornada_docs (
  col            text not null,
  id             text not null,
  ym             text,
  data           jsonb not null default '{}',
  atualizado_por text,
  atualizado_em  timestamptz not null default now(),
  primary key (col, id)
);
alter table jornada_docs drop constraint if exists jornada_docs_col_check;
alter table jornada_docs add constraint jornada_docs_col_check check (col in ('emps', 'cic', 'fer', 'aj', 'bh', 'pt', 'tp'));
create index if not exists jornada_docs_ym_idx on jornada_docs (col, ym);
create index if not exists jornada_docs_atual_idx on jornada_docs (col, atualizado_em desc);   -- consulta de versão (max(atualizado_em)) da leitura periódica

-- Mescla b em a: objetos se fundem, o resto é substituído, chave com null é removida
create or replace function jornada_merge(a jsonb, b jsonb) returns jsonb language plpgsql immutable as $$
declare r jsonb := a; k text; v jsonb;
begin
  if jsonb_typeof(b) is distinct from 'object' then return b; end if;
  if jsonb_typeof(r) is distinct from 'object' then r := '{}'::jsonb; end if;
  for k, v in select * from jsonb_each(b) loop
    if jsonb_typeof(v) = 'null' then r := r - k;
    elsif jsonb_typeof(v) = 'object' and jsonb_typeof(r -> k) = 'object' then r := jsonb_set(r, array[k], jornada_merge(r -> k, v));
    else r := jsonb_set(r, array[k], jsonb_strip_nulls(v), true);
    end if;
  end loop;
  return r;
end $$;

-- ---------- Colaboradores: dados do cadastro (dez/2026)
-- Colunas da aba "Colaboradores" do base-resumo, mostradas na lista da aba Carga da base (Horas Extras). Só acréscimo; pode rodar de novo. Só este bloco: npm run db:colabdados
alter table colaboradores add column if not exists tipo_funcao text;
alter table colaboradores add column if not exists secao       text;
alter table colaboradores add column if not exists situacao    text;
alter table colaboradores add column if not exists admissao    date;
alter table colaboradores add column if not exists rateio      text;

-- ---------- Base-resumo completa (Horas Extras, dez/2026)
-- Uma linha por chapa com TODAS as colunas das quatro abas do base-resumo (Pessoas alocadas, Pessoas não alocadas, Indiretos e Colaboradores).
-- grupo: Alocado, Indireto, Não alocado ou Sem vínculo. "bruto" guarda cada coluna original de cada aba. manual: vínculo editado na tela, protegido da próxima carga.
-- Só acréscimo; pode rodar de novo. Só este bloco: npm run db:basehe
create table if not exists he_base (
  chapa             text primary key,
  grupo             text not null default 'Sem vínculo',
  nome              text,
  funcao            text,
  tipo_funcao       text,
  secao             text,
  situacao          text,
  admissao          date,
  rateio            text,
  grpccusto         text,
  tipo_ccusto       text,
  observacao        text,
  afastado          text,
  desligamento      text,
  base              text,
  equipe            text,
  tipo_equipe       text,
  funcao_vaga       text,
  vaga              text,
  setor             text,
  supervisor        text,
  coordenador       text,
  subsetor          text,
  funcao_setor      text,
  chapa_responsavel text,
  responsavel       text,
  chapa_chefe       text,
  chefe_imediato    text,
  alocado_por       text,
  alocado_em        text,
  fora_operacao     text,
  justificativa     text,
  justificado_por   text,
  data_justificativa text,
  bruto             jsonb not null default '{}',
  manual            boolean not null default false,
  editado_por       text,
  editado_em        timestamptz,
  carga_id          bigint references he_cargas (id),
  atualizado_em     timestamptz not null default now()
);
create index if not exists he_base_grupo_idx on he_base (grupo);
