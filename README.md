# NexusHost

Aplicativo Android em Expo/React Native para gerenciar servidores da EnxadaHost por meio da Client API compatível com Pterodactyl.

## Recursos no código
- Armazenamento da Client API Key com Android SecureStore.
- Listagem de servidores por `GET /api/client/servers`.
- Ligar, parar e reiniciar servidores.
- Console em tempo real via WebSocket: autenticação, logs, status, renovação de token e comandos.
- Consulta periódica de recursos/status.
- Navegador de arquivos via Client API: listar pastas, ler e salvar texto, criar pastas e excluir itens.
- Editor de texto simples para configurações YAML, JSON, TXT e Properties.

## SFTP nativo: ainda não implementado
O gerenciador atual usa a API de arquivos do painel, não o protocolo SFTP. Isso já permite editar arquivos pequenos de configuração. O SFTP nativo exige um cliente SSH/SFTP compatível com React Native e uma implementação nativa Android, além dos dados SFTP do servidor. A biblioteca SSH React Native avaliada nesta etapa declara que SFTP ainda não é suportado; por isso não foi adicionada como se fosse uma solução funcional.

A EnxadaHost disponibiliza a opção de acesso SFTP nas configurações do servidor. Os dados de conexão devem ser obtidos no próprio painel; não compartilhe senhas ou chaves em issues ou no GitHub.

## Validação automática
O workflow **Validate NexusHost** roda em cada push e manualmente. Ele executa:
- instalação de dependências;
- verificação TypeScript;
- Expo Doctor.

Essas verificações não substituem um teste real com uma conta da EnxadaHost.

## Compilar APK
1. Configure o segredo `EXPO_TOKEN` em **Settings → Secrets and variables → Actions**.
2. Abra **Actions → Build Android APK → Run workflow**.
3. Baixe o artefato publicado na execução.

## Segurança
- Nunca coloque a Client API Key da EnxadaHost ou o token Expo no código.
- A chave da EnxadaHost é armazenada no SecureStore do dispositivo.
- O app comunica-se diretamente com o painel, sem backend intermediário próprio.
- Exclusões de arquivos são permanentes; faça backup antes de apagar ou editar configurações importantes.
